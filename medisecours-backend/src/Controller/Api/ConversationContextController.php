<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Entity\CentreDeSante;
use App\Entity\Consultation;
use App\Entity\Conversation;
use App\Entity\ConversationParticipant;
use App\Entity\DemandeSos;
use App\Entity\ExamenImagerie;
use App\Entity\ExamenLaboratoire;
use App\Entity\Hospitalisation;
use App\Entity\Medecin;
use App\Entity\Patient;
use App\Entity\PersonnelSante;
use App\Entity\User;
use App\Repository\ConversationRepository;
use App\Service\MessagingAuthorizationChecker;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Annotation\Route;

/**
 * Crée ou retrouve une conversation à partir d'un contexte de soin réel.
 * Le serveur détermine les participants : aucun client ne peut imposer une
 * liste de destinataires.
 */
class ConversationContextController extends AbstractController
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly ConversationRepository $conversations,
        private readonly MessagingAuthorizationChecker $authorization,
    ) {
    }

    /**
     * POST /api/conversations/for-context
     * Corps : { "type": "DIRECT_SOINS", "consultationId": 12 }
     * Ou :     { "type": "SOS", "sosId": 34 }
     */
    #[Route('/api/conversations/for-context', name: 'api_conversation_for_context', methods: ['POST'])]
    public function forContext(Request $request): JsonResponse
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            throw new AccessDeniedHttpException('Authentification requise.');
        }

        $data = $request->toArray();
        $type = strtoupper(trim((string) ($data['type'] ?? Conversation::TYPE_DIRECT_SOINS)));
        if (!in_array($type, Conversation::TYPES, true)) {
            throw new BadRequestHttpException('Type de conversation inconnu.');
        }

        [$users, $context, $ids] = $this->resolveContext($type, $data, $user);

        $decision = $this->authorization->canCreate($users, $type, $context);
        if (!$decision['ok']) {
            throw new AccessDeniedHttpException($decision['motif']);
        }

        $contextKey = $this->authorization->contextKey($type, $ids, $users);

        $this->conversations->acquirePairLock($contextKey);
        try {
            $existing = $this->conversations->findOneBy(['contexteKey' => $contextKey]);
            if ($existing instanceof Conversation) {
                return new JsonResponse([
                    'conversation' => $this->serialize($existing),
                    'created' => false,
                ]);
            }

            $conversation = new Conversation();
            $conversation->setType($type)->setContexteKey($contextKey);
            $this->applyContext($conversation, $type, $context);

            foreach ($users as $participant) {
                $conversation->addParticipant($participant);
                $row = (new ConversationParticipant())
                    ->setConversation($conversation)
                    ->setUser($participant)
                    ->setRole(ConversationParticipant::ROLE_MEMBRE);
                if ($participant instanceof Patient && $type === Conversation::TYPE_SUPPORT_ADMIN) {
                    $row->setPeutAppeler(false);
                }
                if ($this->isObserver($participant)) {
                    $row->setRole(ConversationParticipant::ROLE_OBSERVATEUR)
                        ->setEstObservateur(true)
                        ->setPeutEcrire(false)
                        ->setPeutJoindre(false)
                        ->setPeutAppeler(false);
                }
                $conversation->addParticipantRow($row);
                $this->em->persist($row);
            }

            $this->em->persist($conversation);
            $this->em->flush();

            return new JsonResponse([
                'conversation' => $this->serialize($conversation),
                'created' => true,
            ], 201);
        } finally {
            $this->conversations->releasePairLock($contextKey);
        }
    }

    /**
     * @return array{0: list<User>, 1: array<string, mixed>, 2: array<string, mixed>}
     */
    private function resolveContext(string $type, array $data, User $user): array
    {
        switch ($type) {
            case Conversation::TYPE_DIRECT_SOINS:
                $consultation = $this->findEntity(Consultation::class, $data['consultationId'] ?? null);
                if (!$consultation instanceof Consultation) {
                    throw new BadRequestHttpException('consultationId requis.');
                }
                $patient = $consultation->getPatient();
                $doctor = $consultation->getMedecin();
                if (!$patient instanceof Patient || !$doctor instanceof Medecin) {
                    throw new BadRequestHttpException('La consultation doit avoir un patient et un médecin.');
                }
                if ($user !== $patient && $user !== $doctor) {
                    throw new AccessDeniedHttpException('Vous ne participez pas à cette consultation.');
                }

                return [[$patient, $doctor], ['consultation' => $consultation], ['consultation' => (string) $consultation->getId()]];

            case Conversation::TYPE_SOS:
                $sos = $this->findEntity(DemandeSos::class, $data['sosId'] ?? null);
                if (!$sos instanceof DemandeSos) {
                    throw new BadRequestHttpException('sosId requis.');
                }
                $users = [$user];
                $requester = $sos->getUser();
                if ($requester instanceof User && !in_array($requester, $users, true)) {
                    $users[] = $requester;
                }
                foreach ([$sos->getVerifiePar(), $sos->getPrisEnChargePar()] as $agent) {
                    if ($agent instanceof User && !in_array($agent, $users, true)) {
                        $users[] = $agent;
                    }
                }

                return [$users, ['sos' => $sos], ['sos' => (string) $sos->getId()]];

            case Conversation::TYPE_EQUIPE_SOINS:
                $hospitalisation = $this->findEntity(Hospitalisation::class, $data['hospitalisationId'] ?? null);
                if (!$hospitalisation instanceof Hospitalisation) {
                    throw new BadRequestHttpException('hospitalisationId requis.');
                }
                $centre = $hospitalisation->getCentre();
                $patient = $hospitalisation->getPatient();
                $users = [];
                if ($patient instanceof Patient) {
                    $users[] = $patient;
                }
                $medecin = $hospitalisation->getMedecinTraitant();
                if ($medecin instanceof PersonnelSante) {
                    $users[] = $medecin;
                }
                $staff = $this->em->getRepository(PersonnelSante::class)->findBy(['etablissement' => $centre, 'statutValidation' => 'VALIDE'], null, 8);
                foreach ($staff as $member) {
                    $users[] = $member;
                }
                if (!in_array($user, $users, true)) {
                    $users[] = $user;
                }

                return [$users, ['etablissement' => $centre, 'hospitalisation' => $hospitalisation], ['hospitalisation' => (string) $hospitalisation->getId()]];

            case Conversation::TYPE_SUPPORT_ADMIN:
                $centre = $this->findEntity(CentreDeSante::class, $data['etablissementId'] ?? null);
                if (!$centre instanceof CentreDeSante) {
                    throw new BadRequestHttpException('etablissementId requis.');
                }
                $targetId = $data['userId'] ?? null;
                $target = $targetId !== null ? $this->findEntity(User::class, $targetId) : $user;
                if (!$target instanceof User) {
                    throw new BadRequestHttpException('Utilisateur cible introuvable.');
                }
                $staff = $this->em->getRepository(PersonnelSante::class)->findBy([
                    'etablissement' => $centre,
                    'typePersonnel' => [PersonnelSante::TYPE_RECEPTIONNISTE, PersonnelSante::TYPE_ARCHIVISTE],
                ], null, 4);
                $users = [$target];
                foreach ($staff as $member) {
                    if (!in_array($member, $users, true)) {
                        $users[] = $member;
                    }
                }

                return [$users, ['etablissement' => $centre], ['etablissement' => (string) $centre->getId(), 'user' => (string) $target->getId()]];
        }

        throw new BadRequestHttpException('Type non pris en charge.');
    }

    private function applyContext(Conversation $conversation, string $type, array $context): void
    {
        if (isset($context['consultation'])) {
            $conversation->setConsultation($context['consultation']);
        }
        if (isset($context['sos'])) {
            $conversation->setSos($context['sos']);
        }
        if (isset($context['hospitalisation'])) {
            $conversation->setHospitalisation($context['hospitalisation']);
        }
        if (isset($context['etablissement'])) {
            $conversation->setEtablissement($context['etablissement']);
        }
    }

    private function isObserver(User $user): bool
    {
        return $user->isPlatformAdmin() || in_array('ROLE_ETABLISSEMENT', $user->getRoles(), true);
    }

    private function findEntity(string $class, mixed $id): ?object
    {
        if ($id === null || $id === '') {
            return null;
        }

        return $this->em->getRepository($class)->find((int) $id);
    }

    private function serialize(Conversation $conversation): array
    {
        return [
            'id' => $conversation->getId(),
            'type' => $conversation->getType(),
            'titre' => $conversation->getTitre(),
            'contexteLabel' => $conversation->getContexteLabel(),
            'etablissement' => $conversation->getEtablissement() ? [
                'id' => $conversation->getEtablissement()->getId(),
                'nom' => $conversation->getEtablissement()->getNom(),
            ] : null,
            'participants' => array_map(static function (User $u): array {
                return [
                    'id' => (string) $u->getId(),
                    'nom' => $u->getNom(),
                    'prenom' => $u->getPrenom(),
                    'type' => $u instanceof Patient ? 'patient' : ($u instanceof Medecin ? 'medecin' : ($u instanceof PersonnelSante ? 'personnel' : 'utilisateur')),
                ];
            }, $conversation->getParticipants()->toArray()),
            'createdAt' => $conversation->getCreatedAt()?->format('c'),
        ];
    }
}
