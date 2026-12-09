<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Entity\AffiliationMedecin;
use App\Entity\CentreDeSante;
use App\Entity\Conversation;
use App\Entity\ConversationParticipant;
use App\Entity\DossierMedical;
use App\Entity\EtablissementManager;
use App\Entity\Medecin;
use App\Entity\Patient;
use App\Entity\PersonnelSante;
use App\Entity\User;
use App\Repository\EtablissementEquipeRepository;
use App\Repository\UserRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\Routing\Annotation\Route;

/** Communautés de établissement et listes de diffusion par rôle. */
#[Route('/api/messaging')]
class MessagingAudienceController extends AbstractController
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly UserRepository $users,
        private readonly EtablissementEquipeRepository $equipe,
    ) {
    }

    /** Communauté : managers d'établissement (leur centre) ou admin (toute la base). */
    #[Route('/communities', name: 'api_messaging_community_create', methods: ['POST'])]
    public function community(Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $isAdmin = $user->isPlatformAdmin();
        $isManager = $user instanceof EtablissementManager;
        if (!$isAdmin && !$isManager) {
            throw new AccessDeniedHttpException('Seuls les gestionnaires d’établissement et l’administrateur peuvent créer une communauté.');
        }
        $data = $request->toArray();
        $titre = trim((string) ($data['titre'] ?? ''));
        if ($titre === '') { $titre = 'Communauté'; }
        $all = $isAdmin && !empty($data['all']);
        $centre = $all ? null : $this->resolveCentre($user, $data);
        if (!$all && !$centre instanceof CentreDeSante) {
            throw new BadRequestHttpException('Aucun établissement géré.');
        }

        $recipients = $all
            ? $this->allPlatformMembers()
            : $this->centreMembers($centre);
        $conversation = $this->createConversation($user, $titre, Conversation::TYPE_COMMUNAUTE, 'Communauté', $centre, $recipients, false);
        // Canal d'annonces de la communauté : seuls les administrateurs écrivent.
        $conversation->setMembersCanSend(false);
        $this->em->flush();

        return new JsonResponse(['conversation' => $this->serialize($conversation)], 201);
    }

    /** Liste de diffusion : audience résolue côté serveur selon le rôle. */
    #[Route('/broadcasts', name: 'api_messaging_broadcast_create', methods: ['POST'])]
    public function broadcast(Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $allowed = $user instanceof Medecin || $user instanceof PersonnelSante || $user instanceof EtablissementManager || $user->isPlatformAdmin();
        if (!$allowed) { throw new AccessDeniedHttpException('Vous ne pouvez pas créer de liste de diffusion.'); }
        $data = $request->toArray();
        $titre = trim((string) ($data['titre'] ?? ''));
        if ($titre === '') { $titre = 'Liste de diffusion'; }

        $recipients = [];
        if ($user instanceof Medecin) {
            $recipients = $this->users->findActivePatientsForMedecin($user);
            foreach ($this->em->getRepository(AffiliationMedecin::class)->findBy(['medecin' => $user, 'statut' => 'ACCEPTEE']) as $affiliation) {
                $recipients = array_merge($recipients, $this->em->getRepository(Medecin::class)->findBy(['etablissementActif' => $affiliation->getEtablissement()]));
                $recipients = array_merge($recipients, $this->em->getRepository(PersonnelSante::class)->findBy(['etablissement' => $affiliation->getEtablissement(), 'statutValidation' => PersonnelSante::VALIDATION_VALIDE]));
            }
        } elseif ($user instanceof PersonnelSante) {
            $centre = $user->getEtablissement();
            if ($centre !== null) {
                foreach ($this->em->getRepository(DossierMedical::class)->findBy(['centre' => $centre]) as $dossier) {
                    if ($dossier->getPatient() instanceof User) { $recipients[] = $dossier->getPatient(); }
                }
                $recipients = array_merge($recipients, $this->em->getRepository(Medecin::class)->findBy(['etablissementActif' => $centre]));
            }
        } elseif ($user instanceof EtablissementManager) {
            $centre = $this->equipe->findManagedCentre($user);
            if ($centre === null) { throw new BadRequestHttpException('Aucun établissement géré.'); }
            $recipients = $this->centreMembers($centre);
        } else {
            $recipients = $this->allPlatformMembers();
        }

        // Sélection explicite de destinataires (sous-ensemble de l'audience
        // autorisée) : les identifiants hors audience sont ignorés.
        $requested = $data['userIds'] ?? null;
        if (is_array($requested) && $requested !== []) {
            $allowedIds = [];
            foreach ($recipients as $recipient) {
                if ($recipient instanceof User) $allowedIds[(string) $recipient->getId()] = $recipient;
            }
            $selected = [];
            foreach ($requested as $id) {
                $candidate = $allowedIds[(string) $id] ?? null;
                if ($candidate instanceof User) $selected[] = $candidate;
            }
            if ($selected !== []) {
                $recipients = $selected;
            }
        }

        $conversation = $this->createConversation($user, $titre, Conversation::TYPE_DIFFUSION, 'Diffusion', null, $recipients, true);

        return new JsonResponse(['conversation' => $this->serialize($conversation)], 201);
    }

    /** @return User[] */
    private function centreMembers(CentreDeSante $centre): array
    {
        $members = [];
        foreach ($this->em->getRepository(DossierMedical::class)->findBy(['centre' => $centre]) as $dossier) {
            if ($dossier->getPatient() instanceof User) { $members[] = $dossier->getPatient(); }
        }
        foreach ($this->em->getRepository(PersonnelSante::class)->findBy(['etablissement' => $centre]) as $personnel) { $members[] = $personnel; }
        foreach ($this->em->getRepository(AffiliationMedecin::class)->findBy(['etablissement' => $centre, 'statut' => 'ACCEPTEE']) as $affiliation) {
            $members[] = $affiliation->getMedecin();
        }
        return $members;
    }

    /** @return User[] */
    private function allPlatformMembers(): array
    {
        return $this->em->getRepository(User::class)->createQueryBuilder('u')
            ->where('u INSTANCE OF App\\Entity\\Patient OR u INSTANCE OF App\\Entity\\Medecin OR u INSTANCE OF App\\Entity\\PersonnelSante')
            ->andWhere('u.actif = true')
            ->setMaxResults(2000)->getQuery()->getResult();
    }

    /** @param User[] $recipients */
    private function createConversation(User $creator, string $titre, string $type, string $label, ?CentreDeSante $centre, array $recipients, bool $readOnly): Conversation
    {
        $conversation = (new Conversation())
            ->setType($type)
            ->setTitre($titre)
            ->setEtablissement($centre)
            ->setContexteKeyLabel($label)
            ->setShareToken(bin2hex(random_bytes(16)));
        $conversation->addParticipant($creator);
        $conversation->addParticipantRow((new ConversationParticipant())
            ->setConversation($conversation)->setUser($creator)
            ->setRole(ConversationParticipant::ROLE_MODERATEUR));
        $this->em->persist($conversation);

        $seen = [$creator->getId()->toString() => true];
        foreach ($recipients as $recipient) {
            if (!$recipient instanceof User || !$recipient->isActif() || isset($seen[$recipient->getId()->toString()])) { continue; }
            $seen[$recipient->getId()->toString()] = true;
            $conversation->addParticipant($recipient);
            $row = (new ConversationParticipant())
                ->setConversation($conversation)->setUser($recipient)
                ->setRole($readOnly ? ConversationParticipant::ROLE_OBSERVATEUR : ConversationParticipant::ROLE_MEMBRE);
            if ($readOnly) { $row->setPeutEcrire(false)->setEstObservateur(true); }
            $conversation->addParticipantRow($row);
            $this->em->persist($row);
        }
        $conversation->setUpdatedAt(new \DateTimeImmutable());
        $this->em->flush();

        return $conversation;
    }

    private function resolveCentre(User $user, array $data): ?CentreDeSante
    {
        if ($user->isPlatformAdmin()) {
            $id = (int) ($data['centre'] ?? 0);
            return $id > 0 ? $this->em->getRepository(CentreDeSante::class)->find($id) : null;
        }
        return $this->equipe->findManagedCentre($user);
    }

    private function serialize(Conversation $c): array
    {
        return [
            'id' => $c->getId(),
            'type' => $c->getType(),
            'titre' => $c->getTitre(),
            'etiquette' => $c->getContexteKeyLabel(),
            'shareToken' => $c->getShareToken(),
            'shareUrl' => $c->getShareToken() ? '/chat?join=' . $c->getShareToken() : null,
            'participants' => array_map(static fn (User $u): array => [
                'id' => (string) $u->getId(), 'nom' => $u->getNom(), 'prenom' => $u->getPrenom(),
                'photoProfil' => $u->getPhotoProfil(),
            ], $c->getParticipants()->toArray()),
        ];
    }

    private function requireUser(): User
    {
        $user = $this->getUser();
        if (!$user instanceof User) { throw new AccessDeniedHttpException('Authentification requise.'); }
        return $user;
    }
}
