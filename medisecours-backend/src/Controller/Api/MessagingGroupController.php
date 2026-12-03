<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Entity\AffiliationMedecin;
use App\Entity\CentreDeSante;
use App\Entity\Consultation;
use App\Entity\Conversation;
use App\Entity\ConversationParticipant;
use App\Entity\DossierEvenement;
use App\Entity\DossierMedical;
use App\Entity\EtablissementEquipe;
use App\Entity\GroupJoinRequest;
use App\Entity\Message;
use App\Entity\Medecin;
use App\Entity\Patient;
use App\Entity\PersonnelSante;
use App\Entity\User;
use App\Repository\ConversationRepository;
use App\Repository\EtablissementEquipeRepository;
use App\Service\MessagingAuthorizationChecker;
use App\Service\MessagingNotificationService;
use App\Service\SchemaSelfHeal;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\Routing\Annotation\Route;

/**
 * Contacts et groupes de la messagerie de santé.
 *
 * Le client ne choisit jamais librement ses destinataires : la liste des
 * contacts est calculée côté serveur à partir du rôle et du périmètre de soin.
 */
class MessagingGroupController extends AbstractController
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly EtablissementEquipeRepository $equipe,
        private readonly ConversationRepository $conversations,
        private readonly MessagingAuthorizationChecker $authorization,
        private readonly MessagingNotificationService $alerts,
        private readonly SchemaSelfHeal $schemaSelfHeal,
    ) {
    }

    /**
     * Liste des contacts avec lesquels l'utilisateur peut discuter.
     * Tri alphabétique par nom puis prénom, regroupé par lettre côté client.
     */
    #[Route('/api/messaging/contacts', name: 'api_messaging_contacts', methods: ['GET'])]
    public function contacts(Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $q = trim((string) $request->query->get('q', ''));
        $centre = $this->resolveCentre($user, $request);

        // Déduplication et tri alphabétique.
        $users = $this->allowedContacts($user, $centre);
        $seen = [];
        $items = [];
        foreach ($users as $candidate) {
            if (!$candidate instanceof User) {
                continue;
            }
            $candidateId = (string) $candidate->getId();
            if ($candidateId === (string) $user->getId() || isset($seen[$candidateId])) {
                continue;
            }
            $seen[$candidateId] = true;
            $items[] = $this->serializeContact($candidate);
        }
        if ($q !== '') {
            $needle = mb_strtolower($q);
            $items = array_values(array_filter($items, static function (array $c) use ($needle): bool {
                return str_contains(mb_strtolower((string) ($c['displayName'] ?? '')), $needle)
                    || str_contains(mb_strtolower((string) ($c['telephone'] ?? '')), $needle);
            }));
        }
        usort($items, static fn (array $a, array $b): int => strcasecmp((string) $a['nom'], (string) $b['nom']) ?: strcasecmp((string) $a['prenom'], (string) $b['prenom']));

        return new JsonResponse([
            'items' => $items,
            'total' => count($items),
            'canCreateGroup' => $this->canCreateGroup($user),
            'centre' => $centre ? ['id' => $centre->getId(), 'nom' => $centre->getNom()] : null,
        ]);
    }

    /**
     * Ouvre la conversation avec un contact, ou la crée au premier échange.
     * Le destinataire doit figurer dans la liste des contacts autorisés par rôle.
     */
    #[Route('/api/messaging/direct', name: 'api_messaging_direct_start', methods: ['POST'])]
    public function startDirect(Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $targetId = trim((string) ($request->toArray()['userId'] ?? ''));
        if ($targetId === '') {
            throw new BadRequestHttpException('Contact obligatoire.');
        }
        $target = $this->em->getRepository(User::class)->find($targetId);
        if (!$target instanceof User || $target->getId()->toString() === $user->getId()->toString()) {
            throw new BadRequestHttpException('Contact introuvable.');
        }
        if (!$target->isActif()) {
            throw new AccessDeniedHttpException('Ce contact n’est plus disponible.');
        }

        $centre = $this->resolveCentre($user, $request);
        $allowed = $this->allowedContacts($user, $centre);
        $allowedIds = array_map(static fn (User $candidate): string => (string) $candidate->getId(), $allowed);
        if (!in_array($targetId, $allowedIds, true)) {
            throw new AccessDeniedHttpException('Votre rôle ne vous autorise pas à discuter avec ce contact.');
        }

        $pairKey = ConversationRepository::pairKey($user, $target);
        $this->conversations->acquirePairLock($pairKey);
        try {
            $existing = $this->conversations->findOneBy(['pairKey' => $pairKey])
                ?? $this->conversations->findExactParticipants($user, $target);
            if ($existing instanceof Conversation) {
                if ($existing->getPairKey() === null) {
                    $existing->setPairKey($pairKey);
                    $this->em->flush();
                }
                return new JsonResponse(['conversation' => $this->serializeConversation($existing), 'created' => false]);
            }

            $conversation = (new Conversation())
                ->setType(Conversation::TYPE_DIRECT_SOINS)
                ->setTitre(trim(($target->getPrenom() ?? '') . ' ' . ($target->getNom() ?? '')))
                ->setPairKey($pairKey)
                ->setContexteKey('direct|' . $pairKey)
                ->setContexteKeyLabel('Discussion')
                ->setEtablissement($centre)
                ->setShareToken(bin2hex(random_bytes(16)));
            foreach ([$user, $target] as $member) {
                $conversation->addParticipant($member);
                $conversation->addParticipantRow((new ConversationParticipant())
                    ->setConversation($conversation)
                    ->setUser($member)
                    ->setRole(ConversationParticipant::ROLE_MEMBRE));
            }
            $this->em->persist($conversation);
            $this->em->flush();
            $this->alerts->groupCreated($conversation, $user, $target);

            return new JsonResponse(['conversation' => $this->serializeConversation($conversation), 'created' => true], 201);
        } finally {
            $this->conversations->releasePairLock($pairKey);
        }
    }

    /** Bascule l'archivage d'une conversation pour l'utilisateur courant. */
    #[Route('/api/messaging/conversations/{id}/archive', name: 'api_messaging_archive', methods: ['PATCH'], requirements: ['id' => '\d+'])]
    public function setArchived(int $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $conversation = $this->em->getRepository(Conversation::class)->find($id);
        if (!$conversation instanceof Conversation || !$conversation->getParticipants()->contains($user)) {
            throw new AccessDeniedHttpException('Conversation introuvable.');
        }

        $archive = (bool) ($request->toArray()['archive'] ?? true);
        $conversation->setArchiveAt($archive ? new \DateTimeImmutable() : null);
        $this->em->flush();

        return new JsonResponse([
            'id' => $conversation->getId(),
            'archiveAt' => $conversation->getArchiveAt()?->format('c'),
        ]);
    }

    /** Crée un groupe ou une communauté à partir d'une liste d'identifiants. */
    #[Route('/api/messaging/groups', name: 'api_messaging_group_create', methods: ['POST'])]
    public function createGroup(Request $request): JsonResponse
    {
        $this->schemaSelfHeal->ensureWriteSchema('group.create');
        $creator = $this->requireUser();
        if (!$this->canCreateGroup($creator)) {
            throw new AccessDeniedHttpException('Votre rôle ne permet pas de créer un groupe.');
        }
        $data = $request->toArray();
        $titre = trim((string) ($data['titre'] ?? ''));
        if ($titre === '' || mb_strlen($titre) > 120) {
            throw new BadRequestHttpException('Le nom du groupe est obligatoire (120 caractères maximum).');
        }
        $type = strtoupper((string) ($data['type'] ?? Conversation::TYPE_GROUPE));
        if (!in_array($type, [Conversation::TYPE_GROUPE, Conversation::TYPE_COMMUNAUTE], true)) {
            throw new BadRequestHttpException('Type de groupe inconnu.');
        }
        $ids = $data['userIds'] ?? [];
        if (!is_array($ids) || count($ids) < 2) {
            throw new BadRequestHttpException('Sélectionnez au moins deux membres.');
        }
        $ids = array_values(array_unique(array_map('strval', $ids)));
        $users = [$creator];
        foreach ($ids as $id) {
            $member = $this->em->getRepository(User::class)->find($id);
            if ($member instanceof User) {
                $users[] = $member;
            }
        }
        $dedup = [];
        foreach ($users as $candidate) {
            $dedup[(string) $candidate->getId()] = $candidate;
        }
        $users = array_values($dedup);

        $centre = $this->resolveCentre($creator, $request);
        $decision = $this->authorization->canCreate($users, $type, [
            'creator' => $creator,
            'etablissement' => $centre,
        ]);
        if (!$decision['ok']) {
            throw new AccessDeniedHttpException($decision['motif']);
        }

        $suffix = $centre ? (string) $centre->getId() : 'global';
        $contextKey = 'groupe|' . $suffix . '|' . mb_strtolower($titre) . '|' . implode(',', array_map(static fn (User $u): string => (string) $u->getId(), $users));

        $this->conversations->acquirePairLock($contextKey);
        try {
            $existing = $this->conversations->findOneBy(['contexteKey' => $contextKey]);
            if ($existing instanceof Conversation) {
                return new JsonResponse(['conversation' => $this->serializeConversation($existing), 'created' => false]);
            }

            $icon = (string) ($data['icon'] ?? '');
            $conversation = (new Conversation())
                ->setType($type)
                ->setTitre($titre)
                ->setContexteKey($contextKey)
                ->setEtablissement($centre)
                ->setShareToken(bin2hex(random_bytes(16)))
                ->setGroupIcon(str_starts_with($icon, 'data:image/') ? $this->text($icon, 2_000_000) : null)
                ->setGroupDescription($this->text($data['description'] ?? null, 600))
                ->setApprovalRequired((bool) ($data['approvalRequired'] ?? false))
                ->setContexteKeyLabel($type === Conversation::TYPE_COMMUNAUTE ? 'Communauté' : 'Groupe');
            foreach ($users as $member) {
                $conversation->addParticipant($member);
                $row = (new ConversationParticipant())
                    ->setConversation($conversation)
                    ->setUser($member)
                    ->setRole($member->getId() === $creator->getId()
                        ? ConversationParticipant::ROLE_MODERATEUR
                        : ConversationParticipant::ROLE_MEMBRE);
                $conversation->addParticipantRow($row);
                $this->em->persist($row);
            }
            $this->em->persist($conversation);
            $this->em->flush();
            foreach ($users as $member) {
                if ($member->getId() !== $creator->getId()) {
                    $this->alerts->groupCreated($conversation, $creator, $member);
                }
            }

            return new JsonResponse(['conversation' => $this->serializeConversation($conversation), 'created' => true], 201);
        } finally {
            $this->conversations->releasePairLock($contextKey);
        }
    }

    /** Ajoute des membres à un groupe existant (modérateurs uniquement). */
    #[Route('/api/messaging/groups/{id}/members', name: 'api_messaging_group_members', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function addMembers(int $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $conversation = $this->em->getRepository(Conversation::class)->find($id);
        if (!$conversation instanceof Conversation || !in_array($conversation->getType(), [Conversation::TYPE_GROUPE, Conversation::TYPE_COMMUNAUTE], true)) {
            throw new BadRequestHttpException('Groupe introuvable.');
        }
        $row = $this->authorization->findParticipantRow($conversation, $user);
        if ($row === null || $row->getRole() !== ConversationParticipant::ROLE_MODERATEUR) {
            throw new AccessDeniedHttpException('Seuls les modérateurs peuvent ajouter des membres.');
        }

        $data = $request->toArray();
        $ids = $data['userIds'] ?? [];
        if (!is_array($ids)) {
            throw new BadRequestHttpException('Liste de membres invalide.');
        }
        $added = 0;
        $addedUsers = [];
        foreach ($ids as $memberId) {
            $member = $this->em->getRepository(User::class)->find((string) $memberId);
            if (!$member instanceof User || $conversation->getParticipants()->contains($member)) {
                continue;
            }
            $conversation->addParticipant($member);
            $newRow = (new ConversationParticipant())
                ->setConversation($conversation)
                ->setUser($member)
                ->setRole(ConversationParticipant::ROLE_MEMBRE);
            $conversation->addParticipantRow($newRow);
            $this->em->persist($newRow);
            $addedUsers[] = $member;
            $added++;
        }
        $conversation->setUpdatedAt(new \DateTimeImmutable());
        $this->em->flush();
        foreach ($addedUsers as $member) {
            $this->alerts->memberAdded($conversation, $user, $member);
        }

        return new JsonResponse(['conversation' => $this->serializeConversation($conversation), 'added' => $added]);
    }

    /** Rejoint un groupe à partir d'un lien de partage. */
    #[Route('/api/messaging/groups/join', name: 'api_messaging_group_join', methods: ['POST'])]
    public function joinGroup(Request $request): JsonResponse
    {
        $this->schemaSelfHeal->ensureWriteSchema('group.join');
        $user = $this->requireUser();
        $token = trim((string) ($request->toArray()['token'] ?? ''));
        if ($token === '') {
            throw new BadRequestHttpException('Lien de groupe invalide.');
        }
        $conversation = $this->conversations->findOneBy(['shareToken' => $token]);
        if (!$conversation instanceof Conversation || !in_array($conversation->getType(), [Conversation::TYPE_GROUPE, Conversation::TYPE_COMMUNAUTE], true)) {
            throw new BadRequestHttpException('Ce groupe n’existe plus ou le lien est invalide.');
        }

        $row = $this->authorization->findParticipantRow($conversation, $user);
        if ($row === null) {
            // Vérifie le périmètre d'établissement pour un groupe lié à un centre.
            $centre = $conversation->getEtablissement();
            $allowed = $centre === null
                || $this->belongsToCentre($user, (int) $centre->getId());
            if (!$allowed) {
                throw new AccessDeniedHttpException('Ce groupe est réservé aux membres de cet établissement.');
            }
            if ($conversation->isApprovalRequired()) {
                $request = $this->em->getRepository(GroupJoinRequest::class)->findOneBy([
                    'conversation' => $conversation, 'user' => $user, 'statut' => GroupJoinRequest::STATUT_PENDING,
                ]);
                if (!$request instanceof GroupJoinRequest) {
                    $request = (new GroupJoinRequest())->setConversation($conversation)->setUser($user);
                    $this->em->persist($request);
                    $this->em->flush();
                }
                return new JsonResponse(['status' => 'PENDING', 'conversation' => $this->serializeConversation($conversation), 'joined' => false]);
            }
            $this->addMemberRow($conversation, $user);
            $this->em->flush();
        }

        return new JsonResponse(['conversation' => $this->serializeConversation($conversation), 'joined' => $row === null]);
    }

    private function belongsToCentre(User $user, int $centreId): bool
    {
        if ($user instanceof PersonnelSante) return $user->getEtablissement()?->getId() === $centreId;
        foreach ($this->em->getRepository(AffiliationMedecin::class)->findBy(['medecin' => $user, 'statut' => 'ACCEPTEE']) as $a) {
            if ($a->getEtablissement()?->getId() === $centreId) return true;
        }
        foreach ($this->em->getRepository(DossierMedical::class)->findBy(['centre' => $centreId, 'patient' => $user]) as $d) {
            if ($d instanceof DossierMedical) return true;
        }
        return $user->isPlatformAdmin();
    }

    /** Réglages avancés d'un groupe : réservé aux administrateurs. */
    #[Route('/api/messaging/groups/{id}/settings', name: 'api_messaging_group_settings', methods: ['PATCH'], requirements: ['id' => '\d+'])]
    public function updateSettings(int $id, Request $request): JsonResponse
    {
        $group = $this->groupForModerator($id);
        $data = $request->toArray();
        $titre = trim((string) ($data['titre'] ?? $group->getTitre() ?? ''));
        if ($titre === '' || mb_strlen($titre) > 120) {
            throw new BadRequestHttpException('Le nom du groupe est invalide.');
        }
        $icon = (string) (array_key_exists('groupIcon', $data) ? ($data['groupIcon'] ?? '') : ($group->getGroupIcon() ?? ''));
        if ($icon !== '' && !str_starts_with($icon, 'data:image/')) {
            throw new BadRequestHttpException('Icône de groupe invalide.');
        }
        $group->setTitre($titre)
            ->setGroupDescription($this->text($data['groupDescription'] ?? $group->getGroupDescription(), 600))
            ->setGroupIcon($icon !== '' ? $this->text($icon, 2_000_000) : null)
            ->setApprovalRequired((bool) ($data['approvalRequired'] ?? $group->isApprovalRequired()));
        $this->em->flush();

        return new JsonResponse(['conversation' => $this->serializeConversation($group)]);
    }

    /** Membres d'un groupe avec leur rôle. */
    #[Route('/api/messaging/groups/{id}/members', name: 'api_messaging_group_members_list', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function listMembers(int $id): JsonResponse
    {
        $group = $this->groupForModerator($id);
        $members = [];
        foreach ($group->getParticipantRows() as $row) {
            if ($row->getUser() instanceof User) $members[] = $this->serializeMember($row);
        }

        return new JsonResponse(['members' => $members]);
    }

    /** Promouvoir ou rétrograder un membre. */
    #[Route('/api/messaging/groups/{id}/members/{userId}/role', name: 'api_messaging_group_member_role', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function setMemberRole(int $id, string $userId, Request $request): JsonResponse
    {
        $group = $this->groupForModerator($id);
        $row = $this->participantRow($group, $userId);
        if (!$row instanceof ConversationParticipant) {
            throw new NotFoundHttpException('Membre introuvable.');
        }
        $role = strtoupper(trim((string) ($request->toArray()['role'] ?? '')));
        if (!in_array($role, [ConversationParticipant::ROLE_MEMBRE, ConversationParticipant::ROLE_MODERATEUR], true)) {
            throw new BadRequestHttpException('Rôle invalide.');
        }
        $row->setRole($role);
        $this->em->flush();

        return new JsonResponse(['member' => $this->serializeMember($row)]);
    }

    /** Retirer un membre du groupe. */
    #[Route('/api/messaging/groups/{id}/members/{userId}', name: 'api_messaging_group_member_remove', methods: ['DELETE'], requirements: ['id' => '\d+'])]
    public function removeMember(int $id, string $userId): JsonResponse
    {
        $group = $this->groupForModerator($id);
        $row = $this->participantRow($group, $userId);
        if (!$row instanceof ConversationParticipant) {
            throw new NotFoundHttpException('Membre introuvable.');
        }
        $user = $row->getUser();
        $group->removeParticipant($user);
        $group->removeParticipantRow($row);
        $this->em->remove($row);
        $this->em->flush();

        return new JsonResponse(['removed' => true, 'userId' => $userId]);
    }

    /** Demandes d'adhésion en attente. */
    #[Route('/api/messaging/groups/{id}/join-requests', name: 'api_messaging_group_join_requests', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function joinRequests(int $id): JsonResponse
    {
        $group = $this->groupForModerator($id);
        $rows = $this->em->getRepository(GroupJoinRequest::class)->findBy([
            'conversation' => $group, 'statut' => GroupJoinRequest::STATUT_PENDING,
        ], ['createdAt' => 'DESC']);
        $items = [];
        foreach ($rows as $row) {
            if (!$row instanceof GroupJoinRequest || !$row->getUser() instanceof User) continue;
            $user = $row->getUser();
            $items[] = [
                'userId' => (string) $user->getId(),
                'displayName' => trim((string) $user->getPrenom() . ' ' . (string) $user->getNom()),
                'photoProfil' => $user->getPhotoProfil(),
                'telephone' => $user->getTelephone(),
                'createdAt' => $row->getCreatedAt()->format('c'),
            ];
        }

        return new JsonResponse(['requests' => $items]);
    }

    /** Accepter ou refuser une demande d'adhésion. */
    #[Route('/api/messaging/groups/{id}/join-requests/{userId}/decision', name: 'api_messaging_group_join_decision', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function decideJoinRequest(int $id, string $userId, Request $request): JsonResponse
    {
        $group = $this->groupForModerator($id);
        $target = $this->em->getRepository(User::class)->find($userId);
        $requestRow = $target instanceof User
            ? $this->em->getRepository(GroupJoinRequest::class)->findOneBy([
                'conversation' => $group, 'user' => $target, 'statut' => GroupJoinRequest::STATUT_PENDING,
            ])
            : null;
        if (!$requestRow instanceof GroupJoinRequest) {
            throw new NotFoundHttpException('Demande introuvable.');
        }
        $user = $requestRow->getUser();
        $approve = (bool) ($request->toArray()['approve'] ?? false);
        $requestRow->setStatut($approve ? GroupJoinRequest::STATUT_APPROVED : GroupJoinRequest::STATUT_REJECTED);
        if ($approve && $user instanceof User) {
            $this->addMemberRow($group, $user);
            $this->alerts->memberAdded($group, $this->requireUser(), $user);
        }
        $this->em->flush();

        return new JsonResponse(['approved' => $approve, 'userId' => $userId]);
    }

    /** Liste des conversations de l'utilisateur avec les champs de l'UI (épinglé, type). */
    #[Route('/api/messaging/conversations', name: 'api_messaging_conversations', methods: ['GET'])]
    public function myConversations(): JsonResponse
    {
        $user = $this->requireUser();
        $rows = $this->em->getRepository(Conversation::class)->createQueryBuilder('c')
            ->innerJoin('c.participants', 'p')
            ->where('p = :user')
            ->orderBy('c.updatedAt', 'DESC')
            ->setParameter('user', $user)
            ->getQuery()
            ->getResult();

        $items = [];
        foreach ($rows as $c) {
            if (!$c instanceof Conversation) continue;
            $data = $this->serializeConversation($c);
            $row = $this->authorization->findParticipantRow($c, $user);
            $data['estEpingle'] = $row?->isEstEpingle() ?? false;
            $data['updatedAt'] = $c->getUpdatedAt()?->format('c');
            $data['dernierMessage'] = $c->getDernierMessage() ? [
                'id' => $c->getDernierMessage()->getId(),
                'contenu' => $c->getDernierMessage()->getContenu(),
                'typeMessage' => $c->getDernierMessage()->getTypeMessage(),
                'statut' => $c->getDernierMessage()->getStatut(),
                'expediteurId' => (string) $c->getDernierMessage()->getExpediteur()?->getId(),
                'createdAt' => $c->getDernierMessage()->getCreatedAt()?->format('c'),
            ] : null;
            $items[] = $data;
        }

        return new JsonResponse(['items' => $items, 'total' => count($items)]);
    }

    /** Marque une conversation comme épinglée pour l'utilisateur courant (alias). */
    #[Route('/api/messaging/conversations/{id}/favorite', name: 'api_messaging_favorite', methods: ['PATCH'], requirements: ['id' => '\d+'])]
    public function toggleFavorite(int $id): JsonResponse
    {
        return $this->togglePin($id);
    }

    /** Compteurs des filtres de la liste des conversations. */
    #[Route('/api/messaging/filters', name: 'api_messaging_filters', methods: ['GET'])]
    public function filterCounts(): JsonResponse
    {
        $user = $this->requireUser();
        $conversations = $this->em->getRepository(Conversation::class)->createQueryBuilder('c')
            ->innerJoin('c.participants', 'p')
            ->where('p = :user')
            ->setParameter('user', $user)
            ->getQuery()
            ->getResult();

        $unread = 0; $groups = 0; $favorites = 0; $all = 0;
        foreach ($conversations as $c) {
            if (!$c instanceof Conversation) continue;
            $all++;
            $row = $this->authorization->findParticipantRow($c, $user);
            if ($row?->isEstEpingle()) $favorites++;
            if (in_array($c->getType(), [Conversation::TYPE_GROUPE, Conversation::TYPE_COMMUNAUTE, Conversation::TYPE_EQUIPE_SOINS], true)
                || $c->getParticipants()->count() > 2) $groups++;
            $received = $this->em->getRepository(\App\Entity\Message::class)->createQueryBuilder('m')
                ->select('COUNT(m.id)')
                ->where('m.conversation = :c')
                ->andWhere('m.expediteur != :user')
                ->andWhere("m.statut != 'LU'")
                ->andWhere('m.supprimePourTousAt IS NULL')
                ->setParameter('c', $c)
                ->setParameter('user', $user)
                ->getQuery()->getSingleScalarResult();
            $unread += (int) $received;
        }

        return new JsonResponse([
            'toutes' => $all, 'nonlues' => $unread, 'favoris' => $favorites, 'groupes' => $groups,
        ]);
    }

    /** Bascule l'épinglage d'une conversation pour l'utilisateur courant. */
    #[Route('/api/messaging/conversations/{id}/pin', name: 'api_messaging_pin', methods: ['PATCH'], requirements: ['id' => '\d+'])]
    public function togglePin(int $id): JsonResponse
    {
        $user = $this->requireUser();
        $conversation = $this->em->getRepository(Conversation::class)->find($id);
        if (!$conversation instanceof Conversation) {
            throw new BadRequestHttpException('Conversation introuvable.');
        }
        $row = $this->authorization->findParticipantRow($conversation, $user);
        if ($row === null) {
            throw new AccessDeniedHttpException('Vous ne participez pas à cette conversation.');
        }
        $row->setEstEpingle(!$row->isEstEpingle());
        $this->em->flush();

        return new JsonResponse(['epingle' => $row->isEstEpingle()]);
    }

    // ---------------------------------------------------------------------
    // Sources de contacts par rôle
    // ---------------------------------------------------------------------

    /** @return list<User> */
    private function professionalsForPatient(Patient $patient): array
    {
        $users = [];
        $seen = [];
        foreach ($this->em->getRepository(Consultation::class)->findBy(['patient' => $patient]) as $consultation) {
            $doctor = $consultation->getMedecin();
            if (!$doctor instanceof User || !$doctor->isActif() || isset($seen[$doctor->getId()->toString()])) {
                continue;
            }
            $seen[$doctor->getId()->toString()] = true;
            $users[] = $doctor;
        }
        foreach ($this->em->getRepository(PersonnelSante::class)->findBy(['statutValidation' => 'VALIDE'], null, 100) as $staff) {
            if ($staff->getEtablissement() !== null) {
                $users[] = $staff;
            }
        }

        return $users;
    }

    /** @return list<User> */
    private function patientsForMedecin(Medecin $medecin): array
    {
        return $this->em->getRepository(User::class)->findActivePatientsForMedecin($medecin, null);
    }

    /** @return list<User> */
    private function colleaguesForMedecin(Medecin $medecin): array
    {
        $users = [];
        foreach ($this->em->getRepository(AffiliationMedecin::class)->findBy(['medecin' => $medecin, 'statut' => 'ACCEPTEE']) as $affiliation) {
            $centre = $affiliation->getEtablissement();
            if ($centre === null) continue;
            foreach ($this->em->getRepository(PersonnelSante::class)->findBy(['etablissement' => $centre, 'statutValidation' => 'VALIDE'], null, 100) as $staff) {
                $users[] = $staff;
            }
        }

        return $users;
    }

    /** @return list<User> */
    private function patientsForPersonnel(PersonnelSante $personnel): array
    {
        $centre = $personnel->getEtablissement();
        if ($centre === null) return [];

        // Patients du centre (dossier médical ouvert).
        $users = [];
        foreach ($this->em->getRepository(DossierMedical::class)->findBy(['centre' => $centre], null, 200) as $dossier) {
            $patient = $dossier->getPatient();
            if ($patient instanceof User) $users[] = $patient;
        }
        // Patients dont ce personnel est l'auteur d'un acte.
        $acted = $this->em->createQueryBuilder()
            ->select('DISTINCT e.patient')
            ->from(DossierEvenement::class, 'e')
            ->where('e.auteur = :user')
            ->setParameter('user', $personnel)
            ->getQuery()
            ->getResult();
        foreach ($acted as $patient) {
            if ($patient instanceof User) $users[] = $patient;
        }

        return $users;
    }

    /** @return list<User> */
    private function colleaguesForPersonnel(PersonnelSante $personnel): array
    {
        $centre = $personnel->getEtablissement();
        if ($centre === null) return [];
        $users = [];
        foreach ($this->em->getRepository(PersonnelSante::class)->findBy(['etablissement' => $centre, 'statutValidation' => 'VALIDE'], null, 100) as $staff) {
            $users[] = $staff;
        }
        foreach ($this->em->getRepository(AffiliationMedecin::class)->findBy(['etablissement' => $centre, 'statut' => 'ACCEPTEE'], null, 100) as $affiliation) {
            $medecin = $affiliation->getMedecin();
            if ($medecin instanceof User) $users[] = $medecin;
        }

        return $users;
    }

    /** @return list<User> */
    private function allEstablishmentMembers(CentreDeSante $centre): array
    {
        $users = [];
        foreach ($this->em->getRepository(DossierMedical::class)->findBy(['centre' => $centre], null, 300) as $dossier) {
            $patient = $dossier->getPatient();
            if ($patient instanceof User) $users[] = $patient;
        }
        foreach ($this->em->getRepository(PersonnelSante::class)->findBy(['etablissement' => $centre, 'statutValidation' => 'VALIDE'], null, 200) as $staff) {
            $users[] = $staff;
        }
        foreach ($this->em->getRepository(AffiliationMedecin::class)->findBy(['etablissement' => $centre, 'statut' => 'ACCEPTEE'], null, 200) as $affiliation) {
            $medecin = $affiliation->getMedecin();
            if ($medecin instanceof User) $users[] = $medecin;
        }

        return $users;
    }

    private function canCreateGroup(User $user): bool
    {
        return $user instanceof Medecin
            || $user instanceof PersonnelSante
            || $user->isPlatformAdmin()
            || in_array('ROLE_ETABLISSEMENT', $user->getRoles(), true);
    }

    private function resolveCentre(User $user, Request $request): ?CentreDeSante
    {
        if ($user->isPlatformAdmin()) {
            $id = $request->query->get('centre') ?? $request->request->get('centre');
            if ($id) {
                $centre = $this->em->getRepository(CentreDeSante::class)->find((int) $id);
                if ($centre instanceof CentreDeSante) return $centre;
            }
        }
        if ($user instanceof PersonnelSante) return $user->getEtablissement();
        if (in_array('ROLE_ETABLISSEMENT', $user->getRoles(), true)) return $this->equipe->findManagedCentre($user);

        return null;
    }

    private function serializeContact(User $user): array
    {
        $type = $user instanceof Patient ? 'patient' : ($user instanceof Medecin ? 'medecin' : ($user instanceof PersonnelSante ? 'personnel' : 'utilisateur'));
        $role = $user instanceof PersonnelSante ? $user->getTypePersonnel() : null;
        return [
            'id' => (string) $user->getId(),
            'nom' => $user->getNom(),
            'prenom' => $user->getPrenom(),
            'displayName' => trim(($user->getPrenom() ?? '') . ' ' . ($user->getNom() ?? '')),
            'telephone' => $user->getTelephone(),
            'photoProfil' => $user->getPhotoProfil(),
            'type' => $type,
            'role' => $role,
            'specialite' => $user instanceof Medecin ? $user->getSpecialite() : null,
            'etablissement' => $user instanceof PersonnelSante && $user->getEtablissement()
                ? ['id' => $user->getEtablissement()->getId(), 'nom' => $user->getEtablissement()->getNom()]
                : null,
        ];
    }

    private function serializeConversation(Conversation $c): array
    {
        $viewer = $this->getUser();
        $myRow = $viewer instanceof User ? $this->authorization->findParticipantRow($c, $viewer) : null;
        $pendingCount = 0;
        if ($myRow?->getRole() === ConversationParticipant::ROLE_MODERATEUR) {
            try {
                $pendingCount = (int) $this->em->getRepository(GroupJoinRequest::class)->count([
                    'conversation' => $c, 'statut' => GroupJoinRequest::STATUT_PENDING,
                ]);
            } catch (\Throwable) {
                $pendingCount = 0;
            }
        }

        return [
            'id' => $c->getId(),
            'type' => $c->getType(),
            'titre' => $c->getTitre(),
            'etiquette' => $c->getContexteKeyLabel(),
            'groupIcon' => $c->getGroupIcon(),
            'groupDescription' => $c->getGroupDescription(),
            'approvalRequired' => $c->isApprovalRequired(),
            'myRole' => $myRow?->getRole() ?? null,
            'pendingCount' => $pendingCount,
            'shareToken' => $c->getShareToken(),
            'shareUrl' => in_array($c->getType(), [Conversation::TYPE_GROUPE, Conversation::TYPE_COMMUNAUTE], true) && $c->getShareToken()
                ? '/chat?join=' . $c->getShareToken()
                : null,
            'participants' => array_map(function (User $u) use ($c): array {
                return [
                    'id' => (string) $u->getId(),
                    'nom' => $u->getNom(),
                    'prenom' => $u->getPrenom(),
                    'photoProfil' => $u->getPhotoProfil(),
                    'type' => $u instanceof Patient ? 'patient' : ($u instanceof Medecin ? 'medecin' : ($u instanceof PersonnelSante ? 'personnel' : 'utilisateur')),
                    'role' => $this->participantRow($c, (string) $u->getId())?->getRole() ?? ConversationParticipant::ROLE_MEMBRE,
                    'estEnLigne' => $u->isEstEnLigne(),
                    'dernierePresence' => $u->getDernierePresence()?->format('c'),
                ];
            }, $c->getParticipants()->toArray()),
            'createdAt' => $c->getCreatedAt()?->format('c'),
            'archiveAt' => $c->getArchiveAt()?->format('c'),
            'nonLues' => $this->unreadCount($c),
        ];
    }

    /** Nombre de messages non lus de l'utilisateur courant dans la conversation. */
    private function unreadCount(Conversation $c): int
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            return 0;
        }
        return (int) $this->em->createQueryBuilder()
            ->select('COUNT(m.id)')
            ->from(Message::class, 'm')
            ->where('m.conversation = :conversation')
            ->andWhere('m.expediteur != :user')
            ->andWhere('m.statut != :statut')
            ->andWhere('m.supprimePourTousAt IS NULL')
            ->setParameter('conversation', $c)
            ->setParameter('user', $user)
            ->setParameter('statut', Message::STATUT_LU)
            ->getQuery()
            ->getSingleScalarResult();
    }

    /** @return User[] Contacts autorisés par le rôle et le périmètre de soin. */
    private function allowedContacts(User $user, ?CentreDeSante $centre): array
    {
        if ($user instanceof Patient) {
            return $this->professionalsForPatient($user);
        }
        if ($user instanceof Medecin) {
            return array_merge($this->patientsForMedecin($user), $this->colleaguesForMedecin($user));
        }
        if ($user instanceof PersonnelSante) {
            return array_merge($this->patientsForPersonnel($user), $this->colleaguesForPersonnel($user));
        }
        if (($user->isPlatformAdmin() || in_array('ROLE_ETABLISSEMENT', $user->getRoles(), true)) && $centre !== null) {
            return $this->allEstablishmentMembers($centre);
        }

        return [];
    }

    private function groupForModerator(int $id): Conversation
    {
        $this->schemaSelfHeal->ensureWriteSchema('group.settings');
        $group = $this->em->getRepository(Conversation::class)->find($id);
        if (!$group instanceof Conversation || !in_array($group->getType(), [Conversation::TYPE_GROUPE, Conversation::TYPE_COMMUNAUTE], true)) {
            throw new NotFoundHttpException('Groupe introuvable.');
        }
        $user = $this->requireUser();
        $row = $this->authorization->findParticipantRow($group, $user);
        if (!$row instanceof ConversationParticipant || $row->getRole() !== ConversationParticipant::ROLE_MODERATEUR) {
            throw new AccessDeniedHttpException('Vous n’êtes pas administrateur de ce groupe.');
        }
        return $group;
    }

    private function participantRow(Conversation $group, string $userId): ?ConversationParticipant
    {
        foreach ($group->getParticipantRows() as $row) {
            if ($row->getUser()?->getId()->toString() === $userId) return $row;
        }
        return null;
    }

    private function addMemberRow(Conversation $group, User $user): ConversationParticipant
    {
        $row = $this->participantRow($group, (string) $user->getId()) ?? (new ConversationParticipant())
            ->setConversation($group)->setUser($user)->setRole(ConversationParticipant::ROLE_MEMBRE);
        if ($row->getId() === null) {
            $group->addParticipant($user);
            $group->addParticipantRow($row);
            $this->em->persist($row);
        }
        return $row;
    }

    private function serializeMember(ConversationParticipant $row): array
    {
        $user = $row->getUser();
        return [
            'id' => (string) $user?->getId(),
            'displayName' => trim((string) $user?->getPrenom() . ' ' . (string) $user?->getNom()),
            'photoProfil' => $user?->getPhotoProfil(),
            'telephone' => $user?->getTelephone(),
            'role' => $row->getRole(),
            'joinedAt' => $row->getJoinedAt()->format('c'),
        ];
    }

    private function text(mixed $value, int $max): ?string
    {
        if (!is_string($value)) return null;
        $value = trim($value);
        if ($value === '') return null;
        return mb_strlen($value) > $max ? mb_substr($value, 0, $max - 1) . '…' : $value;
    }

    private function requireUser(): User
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            throw new AccessDeniedHttpException('Authentification requise.');
        }
        return $user;
    }
}
