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
use App\Entity\AuditLog;
use App\Entity\GroupJoinRequest;
use App\Entity\Message;
use App\Entity\MessageDeletion;
use App\Entity\Medecin;
use App\Entity\Patient;
use App\Entity\PersonnelSante;
use App\Entity\User;
use App\Repository\ConversationRepository;
use App\Repository\EtablissementEquipeRepository;
use App\Message\WebSocketNotification;
use App\Service\MessagingAuthorizationChecker;
use App\Service\MessagingNotificationService;
use App\Service\MessagingSettingsService;
use App\Service\SchemaSelfHeal;
use App\Service\SystemMessageService;
use Symfony\Component\Messenger\MessageBusInterface;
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
        private readonly SystemMessageService $systemMessages,
        private readonly MessagingSettingsService $settings,
        private readonly MessageBusInterface $bus,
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
        $this->schemaSelfHeal->ensureWriteSchema('direct.start');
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
        if ($this->settings->eitherBlocked($user, $target)) {
            throw new AccessDeniedHttpException('Ce contact est bloqué.');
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
        $foundIds = 0;
        foreach ($ids as $id) {
            if ($id === (string) $creator->getId()) {
                continue;
            }
            $member = $this->em->getRepository(User::class)->find($id);
            if ($member instanceof User && $member->isActif()) {
                $users[] = $member;
                $foundIds++;
            }
        }
        if ($foundIds < 2) {
            throw new BadRequestHttpException('Sélectionnez au moins deux membres valides.');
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
        // La colonne contexte_key fait 160 caractères : l'ancien format
        // (titre + UUID complets) la dépassait dès 3-4 membres et Postgres
        // rejetait l'insertion (500). On conserve l'ancien format quand il
        // tient, sinon une clé réduite au hash des membres triés.
        $legacyKey = 'groupe|' . $suffix . '|' . mb_strtolower($titre) . '|' . implode(',', array_map(static fn (User $u): string => (string) $u->getId(), $users));
        if (strlen($legacyKey) <= 160) {
            $contextKey = $legacyKey;
        } else {
            $memberIds = array_map(static fn (User $u): string => (string) $u->getId(), $users);
            sort($memberIds, SORT_STRING);
            $digest = hash('sha256', mb_strtolower($titre) . '|' . implode(',', $memberIds));
            $contextKey = 'groupe|' . $suffix . '|' . substr($digest, 0, 96);
        }

        $this->conversations->acquirePairLock($contextKey);
        try {
            $existing = $this->conversations->findOneBy(['contexteKey' => $contextKey]);
            if ($existing instanceof Conversation) {
                return new JsonResponse(['conversation' => $this->serializeConversation($existing), 'created' => false]);
            }

            $icon = (string) ($data['icon'] ?? '');
            // Rattachement à une communauté (groupe créé depuis la communauté).
            $parentCommunity = null;
            if (!empty($data['communityId']) && $type === Conversation::TYPE_GROUPE) {
                $candidate = $this->em->getRepository(Conversation::class)->find((int) $data['communityId']);
                if ($candidate instanceof Conversation && $candidate->getType() === Conversation::TYPE_COMMUNAUTE
                    && $this->authorization->findParticipantRow($candidate, $creator) !== null) {
                    $parentCommunity = $candidate;
                } else {
                    throw new BadRequestHttpException('Communauté introuvable ou non administrée par vous.');
                }
            }
            $conversation = (new Conversation())
                ->setType($type)
                ->setTitre($titre)
                ->setContexteKey($contextKey)
                ->setEtablissement($centre)
                ->setShareToken(bin2hex(random_bytes(16)))
                ->setGroupIcon(str_starts_with($icon, 'data:image/') ? $this->text($icon, 2_000_000) : null)
                ->setGroupDescription($this->text($data['description'] ?? null, 600))
                ->setApprovalRequired((bool) ($data['approvalRequired'] ?? false))
                ->setMembersCanEditSettings((bool) ($data['membersCanEditSettings'] ?? true))
                // Une communauté est un canal d'annonces : seuls les admins y écrivent.
                ->setMembersCanSend((bool) ($data['membersCanSend'] ?? $type !== Conversation::TYPE_COMMUNAUTE))
                ->setCommunity($parentCommunity)
                ->setMembersCanAddMembers((bool) ($data['membersCanAddMembers'] ?? true))
                ->setLinkInviteEnabled((bool) ($data['linkInviteEnabled'] ?? true))
                ->setShareHistoryNewMembers((bool) ($data['shareHistoryNewMembers'] ?? true))
                ->setContexteKeyLabel($type === Conversation::TYPE_COMMUNAUTE ? 'Communauté' : 'Groupe');
            foreach ($users as $member) {
                $conversation->addParticipant($member);
                $row = (new ConversationParticipant())
                    ->setConversation($conversation)
                    ->setUser($member)
                    ->setRole((string) $member->getId() === (string) $creator->getId()
                        ? ConversationParticipant::ROLE_MODERATEUR
                        : ConversationParticipant::ROLE_MEMBRE);
                $conversation->addParticipantRow($row);
                $this->em->persist($row);
            }
            $this->em->persist($conversation);
            $this->em->flush();
            foreach ($users as $member) {
                if ((string) $member->getId() !== (string) $creator->getId()) {
                    // Best-effort : un échec de notification ne doit jamais
                    // transformer une création réussie en 500.
                    try {
                        $this->alerts->groupCreated($conversation, $creator, $member);
                    } catch (\Throwable) {
                    }
                }
            }
            try {
                $creatorName = SystemMessageService::displayName($creator);
                $this->systemMessages->append($conversation, $creator, $creatorName . ($type === Conversation::TYPE_COMMUNAUTE ? ' a créé la communauté.' : ' a créé le groupe.'), [
                    'kind' => 'group_created',
                    'creatorId' => (string) $creator->getId(),
                    'creatorName' => $creatorName,
                    'memberCount' => count($users),
                ]);
            } catch (\Throwable) {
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
        $isModerator = $row !== null && $row->getRole() === ConversationParticipant::ROLE_MODERATEUR;
        if ($row === null || (!$isModerator && !$conversation->isMembersCanAddMembers())) {
            throw new AccessDeniedHttpException('Vous ne pouvez pas ajouter de membres dans ce groupe.');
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
        if ($addedUsers !== []) {
            $names = array_map(static fn (User $m): string => SystemMessageService::displayName($m), $addedUsers);
            try {
                $this->systemMessages->append($conversation, $user, implode(', ', $names) . ' ont rejoint le groupe grâce à l’invitation de ' . SystemMessageService::displayName($user) . '.', [
                    'kind' => 'members_joined',
                    'userIds' => array_map(static fn (User $m): string => (string) $m->getId(), $addedUsers),
                    'names' => $names,
                    'adderId' => (string) $user->getId(),
                    'adderName' => SystemMessageService::displayName($user),
                    'via' => 'invitation',
                ]);
            } catch (\Throwable) {
            }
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
        if ($row === null && !$conversation->isLinkInviteEnabled()) {
            throw new AccessDeniedHttpException('Les invitations par lien sont désactivées pour ce groupe.');
        }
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
            try {
                $joinerName = SystemMessageService::displayName($user);
                $this->systemMessages->append($conversation, $user, $joinerName . ' a rejoint le groupe grâce au lien.', [
                    'kind' => 'member_joined',
                    'userId' => (string) $user->getId(),
                    'userName' => $joinerName,
                    'via' => 'link',
                ]);
            } catch (\Throwable) {
            }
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

    /**
     * Réglages d'un groupe. Nom, icône et description : administrateurs, ou
     * tous les membres quand « Modifier les paramètres » est activé. Les
     * autorisations elles-mêmes et le rattachement à une communauté sont
     * réservés aux administrateurs.
     */
    #[Route('/api/messaging/groups/{id}/settings', name: 'api_messaging_group_settings', methods: ['PATCH'], requirements: ['id' => '\d+'])]
    public function updateSettings(int $id, Request $request): JsonResponse
    {
        $this->schemaSelfHeal->ensureWriteSchema('group.settings');
        $user = $this->requireUser();
        $group = $this->em->getRepository(Conversation::class)->find($id);
        if (!$group instanceof Conversation || !in_array($group->getType(), [Conversation::TYPE_GROUPE, Conversation::TYPE_COMMUNAUTE], true)) {
            throw new NotFoundHttpException('Groupe introuvable.');
        }
        $row = $this->authorization->findParticipantRow($group, $user);
        if ($row === null) {
            throw new AccessDeniedHttpException('Vous ne participez pas à ce groupe.');
        }
        $isModerator = $row->getRole() === ConversationParticipant::ROLE_MODERATEUR;
        $data = $request->toArray();
        $basicKeys = ['titre', 'groupDescription', 'groupIcon'];
        $permissionKeys = ['approvalRequired', 'membersCanEditSettings', 'membersCanSend', 'membersCanAddMembers', 'linkInviteEnabled', 'shareHistoryNewMembers', 'communityId'];
        $touchesBasic = array_intersect($basicKeys, array_keys($data)) !== [];
        $touchesPermissions = array_intersect($permissionKeys, array_keys($data)) !== [];
        if ($touchesPermissions && !$isModerator) {
            throw new AccessDeniedHttpException('Seuls les administrateurs peuvent modifier les autorisations du groupe.');
        }
        if ($touchesBasic && !$isModerator && !$group->isMembersCanEditSettings()) {
            throw new AccessDeniedHttpException('Seuls les administrateurs peuvent modifier les paramètres de ce groupe.');
        }

        $previousTitre = $group->getTitre();
        $previousDescription = $group->getGroupDescription();
        $previousIcon = $group->getGroupIcon();
        if (array_key_exists('titre', $data)) {
            $titre = trim((string) $data['titre']);
            if ($titre === '' || mb_strlen($titre) > 120) {
                throw new BadRequestHttpException('Le nom du groupe est invalide.');
            }
            $group->setTitre($titre);
        }
        if (array_key_exists('groupDescription', $data)) {
            $group->setGroupDescription($this->text($data['groupDescription'], 600));
        }
        if (array_key_exists('groupIcon', $data)) {
            $icon = (string) ($data['groupIcon'] ?? '');
            if ($icon !== '' && !str_starts_with($icon, 'data:image/')) {
                throw new BadRequestHttpException('Icône de groupe invalide.');
            }
            $group->setGroupIcon($icon !== '' ? $this->text($icon, 2_000_000) : null);
        }
        if ($isModerator) {
            if (array_key_exists('approvalRequired', $data)) {
                $group->setApprovalRequired((bool) $data['approvalRequired']);
            }
            if (array_key_exists('membersCanEditSettings', $data)) {
                $group->setMembersCanEditSettings((bool) $data['membersCanEditSettings']);
            }
            if (array_key_exists('membersCanSend', $data)) {
                $group->setMembersCanSend((bool) $data['membersCanSend']);
            }
            if (array_key_exists('membersCanAddMembers', $data)) {
                $group->setMembersCanAddMembers((bool) $data['membersCanAddMembers']);
            }
            if (array_key_exists('linkInviteEnabled', $data)) {
                $group->setLinkInviteEnabled((bool) $data['linkInviteEnabled']);
            }
            if (array_key_exists('shareHistoryNewMembers', $data)) {
                $group->setShareHistoryNewMembers((bool) $data['shareHistoryNewMembers']);
            }
            if (array_key_exists('communityId', $data)) {
                $community = $data['communityId'] !== null && $data['communityId'] !== ''
                    ? $this->em->getRepository(Conversation::class)->find((int) $data['communityId'])
                    : null;
                if ($community !== null && (!$community instanceof Conversation || $community->getType() !== Conversation::TYPE_COMMUNAUTE
                    || $this->authorization->findParticipantRow($community, $user)?->getRole() !== ConversationParticipant::ROLE_MODERATEUR)) {
                    throw new BadRequestHttpException('Communauté introuvable ou non administrée par vous.');
                }
                $group->setCommunity($community instanceof Conversation ? $community : null);
            }
        }
        $group->setUpdatedAt(new \DateTimeImmutable());
        $this->em->flush();

        $actorName = SystemMessageService::displayName($user);
        try {
            if ($group->getTitre() !== null && $group->getTitre() !== '' && $group->getTitre() !== $previousTitre) {
                $this->systemMessages->append($group, $user, $actorName . ' a changé le nom du groupe pour « ' . $group->getTitre() . ' ».', [
                    'kind' => 'group_renamed',
                    'byId' => (string) $user->getId(),
                    'byName' => $actorName,
                    'oldName' => $previousTitre,
                    'newName' => $group->getTitre(),
                ]);
            }
            if ($group->getGroupDescription() !== $previousDescription) {
                $this->systemMessages->append($group, $user, $actorName . ' a modifié la description du groupe.', [
                    'kind' => 'group_description_changed',
                    'byId' => (string) $user->getId(),
                    'byName' => $actorName,
                ]);
            }
            if ($group->getGroupIcon() !== $previousIcon) {
                $this->systemMessages->append($group, $user, $actorName . ' a changé l’icône du groupe.', [
                    'kind' => 'group_icon_changed',
                    'byId' => (string) $user->getId(),
                    'byName' => $actorName,
                ]);
            }
        } catch (\Throwable) {
        }

        return new JsonResponse(['conversation' => $this->serializeConversation($group)]);
    }

    /** Étiquette de membre de l'utilisateur courant dans ce groupe. */
    #[Route('/api/messaging/groups/{id}/my-tag', name: 'api_messaging_group_my_tag', methods: ['PATCH'], requirements: ['id' => '\d+'])]
    public function setMyTag(int $id, Request $request): JsonResponse
    {
        $this->schemaSelfHeal->ensureWriteSchema('group.settings');
        $user = $this->requireUser();
        $group = $this->em->getRepository(Conversation::class)->find($id);
        if (!$group instanceof Conversation || !in_array($group->getType(), [Conversation::TYPE_GROUPE, Conversation::TYPE_COMMUNAUTE], true)) {
            throw new NotFoundHttpException('Groupe introuvable.');
        }
        $row = $this->participantRow($group, (string) $user->getId());
        if (!$row instanceof ConversationParticipant) {
            throw new AccessDeniedHttpException('Vous ne participez pas à ce groupe.');
        }
        $tag = trim((string) ($request->toArray()['tag'] ?? ''));
        if (mb_strlen($tag) > 60) {
            throw new BadRequestHttpException('Étiquette trop longue (60 caractères maximum).');
        }
        $row->setMemberTag($tag !== '' ? $tag : null);
        $this->em->flush();

        return new JsonResponse(['conversation' => $this->serializeConversation($group), 'memberTag' => $row->getMemberTag()]);
    }

    /** Réinitialise le lien d'invitation d'un groupe (administrateurs uniquement). */
    #[Route('/api/messaging/groups/{id}/reset-link', name: 'api_messaging_group_reset_link', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function resetLink(int $id): JsonResponse
    {
        $group = $this->groupForModerator($id);
        $group->setShareToken(bin2hex(random_bytes(16)));
        $this->em->flush();

        return new JsonResponse(['conversation' => $this->serializeConversation($group)]);
    }

    /** Quitte un groupe ou une communauté. Le dernier administrateur est transféré au membre le plus ancien. */
    #[Route('/api/messaging/groups/{id}/leave', name: 'api_messaging_group_leave', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function leaveGroup(int $id): JsonResponse
    {
        $user = $this->requireUser();
        $group = $this->em->getRepository(Conversation::class)->find($id);
        if (!$group instanceof Conversation || !in_array($group->getType(), [Conversation::TYPE_GROUPE, Conversation::TYPE_COMMUNAUTE, Conversation::TYPE_DIFFUSION], true)) {
            throw new NotFoundHttpException('Groupe introuvable.');
        }
        $row = $this->participantRow($group, (string) $user->getId());
        if (!$row instanceof ConversationParticipant) {
            throw new AccessDeniedHttpException('Vous ne participez pas à ce groupe.');
        }
        $wasModerator = $row->getRole() === ConversationParticipant::ROLE_MODERATEUR;
        $group->removeParticipant($user);
        $group->removeParticipantRow($row);
        $this->em->remove($row);
        if ($wasModerator) {
            $successor = null;
            foreach ($group->getParticipantRows() as $candidate) {
                if ($successor === null || $candidate->getJoinedAt() < $successor->getJoinedAt()) {
                    $successor = $candidate;
                }
            }
            $successor?->setRole(ConversationParticipant::ROLE_MODERATEUR);
        }
        $group->setUpdatedAt(new \DateTimeImmutable());
        $this->em->flush();
        try {
            $leaverName = SystemMessageService::displayName($user);
            $this->systemMessages->append($group, $user, $leaverName . ' a quitté le groupe.', [
                'kind' => 'member_left',
                'userId' => (string) $user->getId(),
                'userName' => $leaverName,
            ]);
            if ($wasModerator && $successor !== null && $successor->getUser() instanceof User) {
                $successorName = SystemMessageService::displayName($successor->getUser());
                $this->systemMessages->append($group, $successor->getUser(), $successorName . ' est maintenant admin du groupe.', [
                    'kind' => 'admin_promoted',
                    'userId' => (string) $successor->getUser()->getId(),
                    'userName' => $successorName,
                    'byId' => (string) $user->getId(),
                    'byName' => $leaverName,
                ]);
            }
        } catch (\Throwable) {
        }

        return new JsonResponse(['left' => true, 'groupId' => $id]);
    }

    /** Renomme une liste de diffusion (son créateur uniquement). */
    #[Route('/api/messaging/broadcasts/{id}', name: 'api_messaging_broadcast_rename', methods: ['PATCH'], requirements: ['id' => '\d+'])]
    public function renameBroadcast(int $id, Request $request): JsonResponse
    {
        $broadcast = $this->broadcastForModerator($id);
        $titre = trim((string) ($request->toArray()['titre'] ?? ''));
        if ($titre === '' || mb_strlen($titre) > 120) {
            throw new BadRequestHttpException('Le nom de la liste est invalide.');
        }
        $broadcast->setTitre($titre)->setUpdatedAt(new \DateTimeImmutable());
        $this->em->flush();

        return new JsonResponse(['conversation' => $this->serializeConversation($broadcast)]);
    }

    /** Ajoute ou retire des destinataires d'une liste de diffusion. */
    #[Route('/api/messaging/broadcasts/{id}/recipients', name: 'api_messaging_broadcast_recipients', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function updateBroadcastRecipients(int $id, Request $request): JsonResponse
    {
        $broadcast = $this->broadcastForModerator($id);
        $data = $request->toArray();
        $addIds = is_array($data['addUserIds'] ?? null) ? $data['addUserIds'] : [];
        $removeIds = is_array($data['removeUserIds'] ?? null) ? $data['removeUserIds'] : [];
        $user = $this->requireUser();

        foreach ($removeIds as $removeId) {
            $row = $this->participantRow($broadcast, (string) $removeId);
            if ($row instanceof ConversationParticipant && (string) ($row->getUser()?->getId() ?? '') !== (string) $user->getId()) {
                $target = $row->getUser();
                if ($target instanceof User) {
                    $broadcast->removeParticipant($target);
                }
                $broadcast->removeParticipantRow($row);
                $this->em->remove($row);
            }
        }

        $centre = $this->resolveCentre($user, $request);
        $allowedIds = [];
        foreach ($this->allowedContacts($user, $centre) as $candidate) {
            $allowedIds[(string) $candidate->getId()] = $candidate;
        }
        $added = 0;
        foreach ($addIds as $addId) {
            $target = $allowedIds[(string) $addId] ?? null;
            if (!$target instanceof User || $broadcast->getParticipants()->contains($target)) {
                continue;
            }
            $broadcast->addParticipant($target);
            $newRow = (new ConversationParticipant())
                ->setConversation($broadcast)
                ->setUser($target)
                ->setRole(ConversationParticipant::ROLE_OBSERVATEUR)
                ->setPeutEcrire(false)
                ->setEstObservateur(true);
            $broadcast->addParticipantRow($newRow);
            $this->em->persist($newRow);
            $added++;
        }
        $broadcast->setUpdatedAt(new \DateTimeImmutable());
        $this->em->flush();

        return new JsonResponse(['conversation' => $this->serializeConversation($broadcast), 'added' => $added]);
    }

    /** Supprime une liste de diffusion pour son créateur. */
    #[Route('/api/messaging/broadcasts/{id}', name: 'api_messaging_broadcast_delete', methods: ['DELETE'], requirements: ['id' => '\d+'])]
    public function deleteBroadcast(int $id): JsonResponse
    {
        $broadcast = $this->broadcastForModerator($id);
        $user = $this->requireUser();
        $row = $this->participantRow($broadcast, (string) $user->getId());
        if ($row instanceof ConversationParticipant) {
            $broadcast->removeParticipant($user);
            $broadcast->removeParticipantRow($row);
            $this->em->remove($row);
            $this->em->flush();
        }

        return new JsonResponse(['deleted' => true, 'broadcastId' => $id]);
    }

    private function broadcastForModerator(int $id): Conversation
    {
        $broadcast = $this->em->getRepository(Conversation::class)->find($id);
        if (!$broadcast instanceof Conversation || $broadcast->getType() !== Conversation::TYPE_DIFFUSION) {
            throw new NotFoundHttpException('Liste de diffusion introuvable.');
        }
        $user = $this->requireUser();
        $row = $this->authorization->findParticipantRow($broadcast, $user);
        if (!$row instanceof ConversationParticipant || $row->getRole() !== ConversationParticipant::ROLE_MODERATEUR) {
            throw new AccessDeniedHttpException('Seul le créateur de la liste peut la modifier.');
        }

        return $broadcast;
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
        try {
            $actor = $this->requireUser();
            $targetName = SystemMessageService::displayName($row->getUser());
            $promoted = $role === ConversationParticipant::ROLE_MODERATEUR;
            $this->systemMessages->append($group, $actor, $targetName . ($promoted ? ' est maintenant admin du groupe.' : ' n’est plus admin du groupe.'), [
                'kind' => $promoted ? 'admin_promoted' : 'admin_demoted',
                'userId' => (string) ($row->getUser()?->getId() ?? ''),
                'userName' => $targetName,
                'byId' => (string) $actor->getId(),
                'byName' => SystemMessageService::displayName($actor),
            ]);
        } catch (\Throwable) {
        }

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
        $removedName = SystemMessageService::displayName($user);
        $group->removeParticipant($user);
        $group->removeParticipantRow($row);
        $this->em->remove($row);
        $this->em->flush();
        try {
            $actor = $this->requireUser();
            $this->systemMessages->append($group, $actor, SystemMessageService::displayName($actor) . ' a retiré ' . $removedName . ' du groupe.', [
                'kind' => 'member_removed',
                'userId' => (string) $userId,
                'userName' => $removedName,
                'byId' => (string) $actor->getId(),
                'byName' => SystemMessageService::displayName($actor),
            ]);
        } catch (\Throwable) {
        }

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
        $actor = $this->requireUser();
        if ($approve && $user instanceof User) {
            $this->addMemberRow($group, $user);
            $this->alerts->memberAdded($group, $actor, $user);
        }
        $this->em->flush();
        if ($approve && $user instanceof User) {
            try {
                $joinerName = SystemMessageService::displayName($user);
                $this->systemMessages->append($group, $actor, $joinerName . ' ont rejoint le groupe grâce à l’invitation de ' . SystemMessageService::displayName($actor) . '.', [
                    'kind' => 'members_joined',
                    'userIds' => [(string) $user->getId()],
                    'names' => [$joinerName],
                    'adderId' => (string) $actor->getId(),
                    'adderName' => SystemMessageService::displayName($actor),
                    'via' => 'approval',
                ]);
            } catch (\Throwable) {
            }
        }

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
            $row = $this->authorization->findParticipantRow($c, $user);
            // Une liste de diffusion n'apparaît que chez son créateur : chaque
            // destinataire reçoit les messages dans sa discussion directe.
            if ($c->getType() === Conversation::TYPE_DIFFUSION
                && $row?->getRole() !== ConversationParticipant::ROLE_MODERATEUR) {
                continue;
            }
            $data = $this->serializeConversation($c);
            $data['estEpingle'] = $row?->isEstEpingle() ?? false;
            $data['updatedAt'] = $c->getUpdatedAt()?->format('c');
            // Historique non partagé : l'aperçu ne révèle pas les messages
            // échangés avant l'arrivée du membre.
            $dernier = $c->getDernierMessage();
            $historyHidden = in_array($c->getType(), [Conversation::TYPE_GROUPE, Conversation::TYPE_COMMUNAUTE], true)
                && !$c->isShareHistoryNewMembers()
                && $row !== null
                && $dernier !== null
                && $dernier->getCreatedAt() !== null
                && $dernier->getCreatedAt() < $row->getJoinedAt();
            $data['dernierMessage'] = $dernier && !$historyHidden ? [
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

    /** Mode silencieux de la discussion pour l'utilisateur courant. */
    #[Route('/api/messaging/conversations/{id}/mute', name: 'api_messaging_conversation_mute', methods: ['PATCH'], requirements: ['id' => '\d+'])]
    public function setMuted(int $id, Request $request): JsonResponse
    {
        $this->schemaSelfHeal->ensureWriteSchema('conversation.mute');
        $user = $this->requireUser();
        $conversation = $this->participantConversation($id, $user);
        $muted = (bool) ($request->toArray()['muted'] ?? true);
        $row = $this->participantRowForWrite($conversation, $user);
        $row->setEstMuet($muted);
        $this->em->flush();

        return new JsonResponse(['conversationId' => $id, 'muted' => $muted]);
    }

    /** Messages éphémères : minuteur de la discussion (modérateur en groupe). */
    #[Route('/api/messaging/conversations/{id}/ephemeral', name: 'api_messaging_conversation_ephemeral', methods: ['PATCH'], requirements: ['id' => '\d+'])]
    public function setEphemeral(int $id, Request $request): JsonResponse
    {
        $this->schemaSelfHeal->ensureWriteSchema('conversation.ephemeral');
        $user = $this->requireUser();
        $conversation = $this->participantConversation($id, $user);
        $seconds = (int) ($request->toArray()['seconds'] ?? 0);
        if (!in_array($seconds, [0, 86400, 604800, 7776000], true)) {
            throw new BadRequestHttpException('Durée éphémère invalide.');
        }
        $isGroup = in_array($conversation->getType(), [Conversation::TYPE_GROUPE, Conversation::TYPE_COMMUNAUTE], true)
            || $conversation->getParticipants()->count() > 2;
        if ($isGroup) {
            $row = $this->authorization->findParticipantRow($conversation, $user);
            if ($row === null || $row->getRole() !== ConversationParticipant::ROLE_MODERATEUR) {
                throw new AccessDeniedHttpException('Seuls les administrateurs du groupe peuvent régler les messages éphémères.');
            }
        }
        $conversation->setEphemeralSeconds($seconds > 0 ? $seconds : null)
            ->setEphemeralSince($seconds > 0 ? new \DateTimeImmutable() : null)
            ->setUpdatedAt(new \DateTimeImmutable());
        $label = $seconds === 0 ? 'Les messages éphémères ont été désactivés.'
            : 'Les messages disparaissent après ' . match ($seconds) {
                86400 => '24 heures',
                604800 => '7 jours',
                default => '90 jours',
            } . '.';
        $message = (new Message())
            ->setConversation($conversation)
            ->setExpediteur($user)
            ->setContenu($label)
            ->setStatut(Message::STATUT_ENVOYE)
            ->setPayload(['kind' => 'ephemeral_changed', 'seconds' => $seconds])
            ->setTypeMessage(Message::TYPE_SYSTEME);
        $this->em->persist($message);
        $conversation->setDernierMessage($message);
        $this->em->flush();

        $targets = array_values(array_filter(array_map(
            static fn (User $p): string => (string) $p->getId(),
            $conversation->getParticipants()->toArray(),
        ), static fn (string $pid): bool => $pid !== (string) $user->getId()));
        if ($targets !== []) {
            $this->bus->dispatch(new WebSocketNotification(
                event: 'conversation.ephemeral',
                payload: ['conversationId' => (string) $id, 'seconds' => $seconds],
                targetUserIds: $targets,
            ));
        }

        return new JsonResponse(['conversation' => $this->serializeConversation($conversation)]);
    }

    /** Efface la discussion pour l'utilisateur courant (suppression pour moi de tous les messages). */
    #[Route('/api/messaging/conversations/{id}/clear', name: 'api_messaging_conversation_clear', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function clearConversation(int $id): JsonResponse
    {
        $this->schemaSelfHeal->ensureWriteSchema('conversation.clear');
        $user = $this->requireUser();
        $conversation = $this->participantConversation($id, $user);
        $conn = $this->em->getConnection();
        $conn->executeStatement(
            'INSERT INTO message_deletion (message_id, user_id, deleted_at)
             SELECT m.id, :uid, NOW() FROM message m
             WHERE m.conversation_id = :cid
             ON CONFLICT (message_id, user_id) DO NOTHING',
            ['uid' => (string) $user->getId(), 'cid' => $id],
        );

        return new JsonResponse(['conversationId' => $id, 'cleared' => true]);
    }

    /** Supprime la discussion pour l'utilisateur courant (masquée, réapparaît à un nouveau message). */
    #[Route('/api/messaging/conversations/{id}/delete-for-me', name: 'api_messaging_conversation_delete_for_me', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function deleteForMe(int $id): JsonResponse
    {
        $this->schemaSelfHeal->ensureWriteSchema('conversation.deleteForMe');
        $user = $this->requireUser();
        $conversation = $this->participantConversation($id, $user);
        $row = $this->participantRowForWrite($conversation, $user);
        $row->setHiddenAt(new \DateTimeImmutable());
        $this->em->flush();

        return new JsonResponse(['conversationId' => $id, 'deleted' => true]);
    }

    /** Signale une discussion (ou son contact) à la modération. */
    #[Route('/api/messaging/conversations/{id}/report', name: 'api_messaging_conversation_report', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function reportConversation(int $id, Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $conversation = $this->participantConversation($id, $user);
        $reason = trim((string) ($request->toArray()['reason'] ?? ''));
        if ($reason === '' || mb_strlen($reason) > 500) {
            throw new BadRequestHttpException('Motif du signalement requis (500 caractères maximum).');
        }
        $peer = null;
        foreach ($conversation->getParticipants() as $participant) {
            if ($participant instanceof User && (string) $participant->getId() !== (string) $user->getId()) {
                $peer = $participant;
            }
        }
        $audit = (new AuditLog())
            ->setActeur($user)
            ->setConversation($conversation)
            ->setAction(AuditLog::ACTION_SIGNALEMENT_CONVERSATION)
            ->setMotif(mb_substr($reason, 0, 500))
            ->setPortee($peer instanceof User ? 'contact:' . (string) $peer->getId() : 'conversation')
            ->setIp($request->getClientIp());
        $this->em->persist($audit);
        $this->em->flush();

        return new JsonResponse(['ok' => true]);
    }

    /** Définit ou change le code PIN de verrouillage de la discussion. */
    #[Route('/api/messaging/conversations/{id}/lock', name: 'api_messaging_conversation_lock_set', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function setConversationLock(int $id, Request $request): JsonResponse
    {
        $this->schemaSelfHeal->ensureWriteSchema('conversation.lock');
        $user = $this->requireUser();
        $conversation = $this->participantConversation($id, $user);
        $data = $request->toArray();
        $pin = trim((string) ($data['pin'] ?? ''));
        if (!preg_match('/^\d{4,6}$/', $pin)) {
            throw new BadRequestHttpException('Le code PIN doit comporter 4 à 6 chiffres.');
        }
        $row = $this->participantRowForWrite($conversation, $user);
        if ($row->isVerrouillee()) {
            $current = trim((string) ($data['currentPin'] ?? ''));
            if ($current === '' || !password_verify($current, (string) $row->getLockPinHash())) {
                throw new AccessDeniedHttpException('Code PIN actuel incorrect.');
            }
        }
        $row->setLockPinHash(password_hash($pin, PASSWORD_DEFAULT));
        $this->em->flush();

        return new JsonResponse(['conversationId' => $id, 'locked' => true]);
    }

    /** Vérifie le code PIN d'une discussion verrouillée. */
    #[Route('/api/messaging/conversations/{id}/lock/verify', name: 'api_messaging_conversation_lock_verify', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function verifyConversationLock(int $id, Request $request): JsonResponse
    {
        $this->schemaSelfHeal->ensureWriteSchema('conversation.lockVerify');
        $user = $this->requireUser();
        $conversation = $this->participantConversation($id, $user);
        $row = $this->authorization->findParticipantRow($conversation, $user);
        $pin = trim((string) ($request->toArray()['pin'] ?? ''));
        if ($row === null || !$row->isVerrouillee() || $pin === '' || !password_verify($pin, (string) $row->getLockPinHash())) {
            throw new AccessDeniedHttpException('Code PIN incorrect.');
        }

        return new JsonResponse(['conversationId' => $id, 'unlocked' => true]);
    }

    /** Retire le verrouillage après vérification du code PIN. */
    #[Route('/api/messaging/conversations/{id}/lock/remove', name: 'api_messaging_conversation_lock_remove', methods: ['POST'], requirements: ['id' => '\d+'])]
    public function removeConversationLock(int $id, Request $request): JsonResponse
    {
        $this->schemaSelfHeal->ensureWriteSchema('conversation.lockRemove');
        $user = $this->requireUser();
        $conversation = $this->participantConversation($id, $user);
        $row = $this->participantRowForWrite($conversation, $user);
        $pin = trim((string) ($request->toArray()['pin'] ?? ''));
        if (!$row->isVerrouillee() || $pin === '' || !password_verify($pin, (string) $row->getLockPinHash())) {
            throw new AccessDeniedHttpException('Code PIN incorrect.');
        }
        $row->setLockPinHash(null);
        $this->em->flush();

        return new JsonResponse(['conversationId' => $id, 'locked' => false]);
    }

    private function participantConversation(int $id, User $user): Conversation
    {
        $conversation = $this->em->getRepository(Conversation::class)->find($id);
        if (!$conversation instanceof Conversation || !$this->authorization->isParticipant($conversation, $user)) {
            throw new AccessDeniedHttpException('Conversation introuvable.');
        }

        return $conversation;
    }

    private function participantRowForWrite(Conversation $conversation, User $user): ConversationParticipant
    {
        $row = $this->authorization->findParticipantRow($conversation, $user);
        if ($row instanceof ConversationParticipant) {
            return $row;
        }
        // Conversation héritée sans ligne participant : on la crée avec les droits par défaut.
        $row = (new ConversationParticipant())
            ->setConversation($conversation)
            ->setUser($user)
            ->setRole(ConversationParticipant::ROLE_MEMBRE);
        $conversation->addParticipantRow($row);
        $this->em->persist($row);

        return $row;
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
            'membersCanEditSettings' => $c->isMembersCanEditSettings(),
            'membersCanSend' => $c->isMembersCanSend(),
            'membersCanAddMembers' => $c->isMembersCanAddMembers(),
            'linkInviteEnabled' => $c->isLinkInviteEnabled(),
            'shareHistoryNewMembers' => $c->isShareHistoryNewMembers(),
            'communityId' => $c->getCommunity()?->getId(),
            'myRole' => $myRow?->getRole() ?? null,
            'estMuet' => $myRow?->isEstMuet() ?? false,
            'estVerrouillee' => $myRow?->isVerrouillee() ?? false,
            'hiddenAt' => $myRow?->getHiddenAt()?->format('c'),
            'ephemeralSeconds' => $c->getEphemeralSeconds(),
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
                    'telephone' => $u->getTelephone(),
                    'specialite' => $u instanceof Medecin ? $u->getSpecialite() : null,
                    'etablissementNom' => $u instanceof PersonnelSante ? $u->getEtablissement()?->getNom() : null,
                    'type' => $u instanceof Patient ? 'patient' : ($u instanceof Medecin ? 'medecin' : ($u instanceof PersonnelSante ? 'personnel' : 'utilisateur')),
                    'role' => $this->participantRow($c, (string) $u->getId())?->getRole() ?? ConversationParticipant::ROLE_MEMBRE,
                    'memberTag' => $this->participantRow($c, (string) $u->getId())?->getMemberTag(),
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
        $qb = $this->em->createQueryBuilder()
            ->select('COUNT(m.id)')
            ->from(Message::class, 'm')
            ->leftJoin(MessageDeletion::class, 'd', \Doctrine\ORM\Query\Expr\Join::WITH, 'd.message = m AND d.user = :user')
            ->where('m.conversation = :conversation')
            ->andWhere('m.expediteur != :user')
            ->andWhere('m.statut != :statut')
            ->andWhere('m.supprimePourTousAt IS NULL')
            ->andWhere('d.id IS NULL')
            ->setParameter('conversation', $c)
            ->setParameter('user', $user)
            ->setParameter('statut', Message::STATUT_LU);
        if ($c->getEphemeralSeconds() !== null && $c->getEphemeralSeconds() > 0) {
            $qb->andWhere('m.createdAt >= :ephemeralSince')
                ->andWhere('m.createdAt >= :ephemeralCutoff')
                ->setParameter('ephemeralSince', $c->getEphemeralSince() ?? new \DateTimeImmutable('@0'))
                ->setParameter('ephemeralCutoff', new \DateTimeImmutable('-' . $c->getEphemeralSeconds() . ' seconds'));
        }

        return (int) $qb->getQuery()->getSingleScalarResult();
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
        if (!$group instanceof Conversation || !in_array($group->getType(), [Conversation::TYPE_GROUPE, Conversation::TYPE_COMMUNAUTE, Conversation::TYPE_DIFFUSION], true)) {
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
            'memberTag' => $row->getMemberTag(),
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
