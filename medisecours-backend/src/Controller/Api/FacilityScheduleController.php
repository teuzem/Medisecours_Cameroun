<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Entity\CentreDeSante;
use App\Entity\EtablissementEquipe;
use App\Entity\HoraireServiceRegle;
use App\Entity\User;
use App\Repository\EtablissementEquipeRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Annotation\Route;

/**
 * Horaires effectifs d'un établissement : règles communes, par groupe, par
 * service et exceptions datées, avec statut "ouvert maintenant" calculé.
 */
final class FacilityScheduleController extends AbstractController
{
    private const TZ = 'Africa/Douala';

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly EtablissementEquipeRepository $equipeRepository
    ) {
    }

    #[Route('/api/public/etablissements/{id}/horaires-effectifs', name: 'api_public_horaires_effectifs', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function publicSchedule(int $id): JsonResponse
    {
        $centre = $this->em->getRepository(CentreDeSante::class)->find($id);
        if (!$centre instanceof CentreDeSante || !$centre->isEstActif()) {
            throw new NotFoundHttpException('Établissement introuvable.');
        }

        return $this->json($this->build($centre));
    }

    #[Route('/api/carte/etablissements/{id}/horaires-regles', name: 'api_carte_horaires_regles', methods: ['GET', 'PUT'], requirements: ['id' => '\d+'])]
    public function managerRules(int $id, Request $request): JsonResponse
    {
        $centre = $this->em->getRepository(CentreDeSante::class)->find($id);
        if (!$centre instanceof CentreDeSante) {
            throw new NotFoundHttpException('Établissement introuvable.');
        }

        $user = $this->getUser();
        if (!$user instanceof User || !$this->canManage($user, $centre)) {
            throw new AccessDeniedHttpException('Gestion des horaires réservée à l’équipe de l’établissement.');
        }

        if ($request->isMethod('PUT')) {
            $payload = json_decode($request->getContent(), true);
            $rows = is_array($payload['regles'] ?? null) ? $payload['regles'] : [];
            $existing = $this->em->getRepository(HoraireServiceRegle::class)->findBy(['centre' => $centre]);
            foreach ($existing as $row) {
                $this->em->remove($row);
            }
            $count = 0;
            foreach ($rows as $item) {
                if (!is_array($item) || $count >= 80) {
                    continue;
                }
                $cible = trim((string) ($item['cible'] ?? ''));
                if ($cible === '') {
                    continue;
                }
                $rule = new HoraireServiceRegle();
                $rule->setCentre($centre)
                    ->setPortee((string) ($item['portee'] ?? HoraireServiceRegle::PORTEE_SERVICE))
                    ->setCible($cible)
                    ->setGroupe(isset($item['groupe']) ? (string) $item['groupe'] : null)
                    ->setType((string) ($item['type'] ?? HoraireServiceRegle::TYPE_HORAIRE))
                    ->setCreneaux($item['creneaux'] ?? [])
                    ->setNote(isset($item['note']) ? (string) $item['note'] : null)
                    ->setDateDebut(self::parseDate($item['dateDebut'] ?? null))
                    ->setDateFin(self::parseDate($item['dateFin'] ?? null))
                    ->setUpdatedBy($user)
                    ->touch();
                $this->em->persist($rule);
                $count++;
            }
            $this->em->flush();

            return $this->json(['status' => 'saved', 'regles' => $count]);
        }

        return $this->json($this->build($centre));
    }

    /** @return array<string, mixed> */
    private function build(CentreDeSante $centre): array
    {
        $rules = $this->em->getRepository(HoraireServiceRegle::class)->findBy(
            ['centre' => $centre],
            ['portee' => 'ASC', 'cible' => 'ASC']
        );

        $today = new \DateTimeImmutable('now', new \DateTimeZone(self::TZ));
        $services = array_values(array_unique(array_filter(array_map(
            static fn ($value) => is_string($value) ? trim($value) : '',
            $centre->getServices() ?? []
        ))));
        foreach ($rules as $rule) {
            if ($rule->getPortee() === HoraireServiceRegle::PORTEE_SERVICE && !in_array($rule->getCible(), $services, true)) {
                $services[] = $rule->getCible();
            }
        }
        sort($services);

        $common = [];
        $groups = [];
        $serviceRules = [];
        $exceptions = [];
        foreach ($rules as $rule) {
            $serialized = $this->serialize($rule);
            if ($rule->getDateDebut() !== null || $rule->getDateFin() !== null || $rule->getType() !== HoraireServiceRegle::TYPE_HORAIRE) {
                $exceptions[] = $serialized;
                continue;
            }
            if ($rule->getPortee() === HoraireServiceRegle::PORTEE_TOUS) {
                $common[] = $serialized;
            } elseif ($rule->getPortee() === HoraireServiceRegle::PORTEE_GROUPE) {
                $groups[] = $serialized;
            } else {
                $serviceRules[$rule->getCible()][] = $serialized;
            }
        }

        $effective = [];
        foreach ($services as $service) {
            $slots = [];
            foreach ($common as $rule) {
                foreach ($rule['creneaux'] as $slot) {
                    $slots[$slot['jour']][] = $slot + ['source' => 'commun'];
                }
            }
            foreach ($groups as $rule) {
                $members = $this->groupMembers($rule['cible'], $rules);
                if (!in_array($service, $members, true)) {
                    continue;
                }
                foreach ($rule['creneaux'] as $slot) {
                    // Une règle de groupe remplace les horaires communs du même jour.
                    $slots[$slot['jour']] = [];
                    $slots[$slot['jour']][] = $slot + ['source' => 'groupe:' . $rule['cible']];
                }
            }
            foreach ($serviceRules[$service] ?? [] as $rule) {
                foreach ($rule['creneaux'] as $slot) {
                    // Le service précis l'emporte sur la règle commune et sur le groupe.
                    $slots[$slot['jour']] = [];
                    $slots[$slot['jour']][] = $slot + ['source' => 'service:' . $service];
                }
            }
            ksort($slots);
            $effective[$service] = $slots;
        }

        $todaySlots = $effective;
        foreach ($exceptions as $exception) {
            if (!$this->appliesOn($exception, $today)) {
                continue;
            }
            $targets = $exception['portee'] === HoraireServiceRegle::PORTEE_SERVICE
                ? [$exception['cible']]
                : ($exception['portee'] === HoraireServiceRegle::PORTEE_GROUPE
                    ? $this->groupMembersByName($exception['cible'], $rules)
                    : $services);
            foreach ($targets as $target) {
                if ($exception['type'] === HoraireServiceRegle::TYPE_FERMETURE) {
                    $todaySlots[$target] = [];
                    continue;
                }
                $day = (int) $today->format('w');
                $todaySlots[$target][$day] = array_map(
                    static fn ($slot) => $slot + ['source' => 'exception'],
                    $exception['creneaux']
                );
            }
        }

        return [
            'centre' => ['id' => $centre->getId(), 'nom' => $centre->getNom(), 'ville' => $centre->getVille()],
            'services' => $services,
            'groupes' => array_values(array_unique(array_map(
                static fn ($rule) => $rule['cible'],
                array_filter($groups, static fn ($rule) => $rule['cible'] !== '')
            ))),
            'layers' => [
                'common' => $common,
                'groups' => $groups,
                'services' => $serviceRules,
            ],
            'exceptions' => $exceptions,
            'effective' => $effective,
            'today' => $todaySlots,
            'status' => $this->status($todaySlots, $today),
            'updatedAt' => $this->lastUpdate($rules),
        ];
    }

    /** @return array<string, mixed> */
    private function serialize(HoraireServiceRegle $rule): array
    {
        return [
            'id' => $rule->getId(),
            'portee' => $rule->getPortee(),
            'cible' => $rule->getCible(),
            'groupe' => $rule->getGroupe(),
            'type' => $rule->getType(),
            'dateDebut' => $rule->getDateDebut()?->format('Y-m-d'),
            'dateFin' => $rule->getDateFin()?->format('Y-m-d'),
            'creneaux' => $rule->getCreneaux(),
            'note' => $rule->getNote(),
            'updatedAt' => $rule->getUpdatedAt()->format(\DATE_ATOM),
        ];
    }

    /** @param list<HoraireServiceRegle> $rules */
    private function groupMembers(string $group, array $rules): array
    {
        $members = [];
        foreach ($rules as $rule) {
            if ($rule->getPortee() === HoraireServiceRegle::PORTEE_SERVICE && $rule->getGroupe() === $group) {
                $members[] = $rule->getCible();
            }
        }

        return array_values(array_unique($members));
    }

    /** @param list<HoraireServiceRegle> $rules */
    private function groupMembersByName(string $group, array $rules): array
    {
        return $this->groupMembers($group, $rules);
    }

    /** @param array<string, mixed> $exception */
    private function appliesOn(array $exception, \DateTimeImmutable $day): bool
    {
        if ($exception['dateDebut'] !== null && $day < new \DateTimeImmutable($exception['dateDebut'], new \DateTimeZone(self::TZ))) {
            return false;
        }

        return $exception['dateFin'] === null
            || $day <= (new \DateTimeImmutable($exception['dateFin'], new \DateTimeZone(self::TZ)))->setTime(23, 59);
    }

    /** @param array<string, array<int, array<string, mixed>>> $slots */
    private function status(array $slots, \DateTimeImmutable $now): array
    {
        $minutes = ((int) $now->format('H')) * 60 + (int) $now->format('i');
        $day = (int) $now->format('w');
        $openServices = [];
        $upcoming = [];
        foreach ($slots as $service => $days) {
            foreach ($days[$day] ?? [] as $slot) {
                $start = ((int) substr($slot['debut'], 0, 2)) * 60 + (int) substr($slot['debut'], 3, 2);
                $end = ((int) substr($slot['fin'], 0, 2)) * 60 + (int) substr($slot['fin'], 3, 2);
                if ($minutes >= $start && $minutes < $end) {
                    $openServices[] = $service;
                } elseif ($start > $minutes) {
                    $upcoming[] = ['service' => $service, 'debut' => $slot['debut']];
                }
            }
        }
        usort($upcoming, static fn ($a, $b) => strcmp($a['debut'], $b['debut']));

        return [
            'open' => count($openServices) > 0,
            'services' => $openServices,
            'next' => $upcoming[0] ?? null,
            'timezone' => self::TZ,
        ];
    }

    /** @param list<HoraireServiceRegle> $rules */
    private function lastUpdate(array $rules): ?string
    {
        $latest = null;
        foreach ($rules as $rule) {
            if ($latest === null || $rule->getUpdatedAt() > $latest) {
                $latest = $rule->getUpdatedAt();
            }
        }

        return $latest?->format(\DATE_ATOM);
    }

    private function canManage(User $user, CentreDeSante $centre): bool
    {
        if (in_array('ROLE_ADMIN', $user->getRoles(), true)) {
            return true;
        }
        $membership = $this->equipeRepository->findOneBy([
            'etablissement' => $centre,
            'user' => $user,
            'statut' => 'ACTIF',
        ]);

        return $membership instanceof EtablissementEquipe && $membership->isManager();
    }

    private static function parseDate(mixed $value): ?\DateTimeImmutable
    {
        if (!is_string($value) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) {
            return null;
        }

        return \DateTimeImmutable::createFromFormat('!Y-m-d', $value) ?: null;
    }
}
