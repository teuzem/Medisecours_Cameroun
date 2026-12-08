<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\AffiliationMedecin;
use App\Entity\Consultation;
use App\Entity\Conversation;
use App\Entity\ConversationParticipant;
use App\Entity\DemandeSos;
use App\Entity\EtablissementEquipe;
use App\Entity\Hospitalisation;
use App\Entity\Medecin;
use App\Entity\Patient;
use App\Entity\PersonnelSante;
use App\Entity\User;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Autorité d'autorisation de la messagerie de santé.
 *
 * Aucun client ne peut choisir ses destinataires : ce service décide, à partir
 * du contexte de soin réel, qui peut parler à qui. La règle absolue est
 * l'interdiction de la messagerie patient vers patient.
 */
final class MessagingAuthorizationChecker
{
    public function __construct(
        private readonly EntityManagerInterface $em,
    ) {
    }

    /** @return array{ok: bool, motif: string} */
    public function canCreate(array $participants, string $type, array $context = []): array
    {
        $users = array_values(array_filter($participants, static fn ($u): bool => $u instanceof User));
        if (count($users) < 2) {
            return $this->deny('Au moins deux participants sont requis.');
        }

        $patients = array_values(array_filter($users, static fn (User $u): bool => $u instanceof Patient));
        $isGroup = in_array($type, [Conversation::TYPE_GROUPE, Conversation::TYPE_COMMUNAUTE, Conversation::TYPE_DIFFUSION], true);
        // La messagerie directe entre patients reste interdite. Les groupes et
        // communautés sont créés par une autorité de soin et peuvent régir
        // plusieurs patients dans un périmètre d'établissement contrôlé.
        if (!$isGroup && count($patients) > 1) {
            return $this->deny('La messagerie entre patients est interdite.');
        }

        foreach ($users as $user) {
            if (!$user->isActif()) {
                return $this->deny('Un participant est inactif.');
            }
        }

        if ($isGroup) {
            return $this->canCreateGroup($users, $context);
        }
        if ($type === Conversation::TYPE_SOS) {
            return $this->canCreateSos($users, $context);
        }
        if ($type === Conversation::TYPE_SUPPORT_ADMIN) {
            return $this->canCreateSupport($users, $context);
        }
        if ($type === Conversation::TYPE_EQUIPE_SOINS) {
            return $this->canCreateEquipe($users, $context);
        }

        return $this->canCreateDirect($users, $context);
    }

    /** @param list<User> $users */
    private function canCreateDirect(array $users, array $context): array
    {
        $patient = null;
        $professional = null;
        foreach ($users as $user) {
            if ($user instanceof Patient) {
                $patient = $user;
            } elseif ($user instanceof Medecin || $user instanceof PersonnelSante) {
                $professional = $user;
            }
        }
        if ($patient === null || $professional === null) {
            return $this->deny('Une conversation directe associe un patient et un professionnel de santé.');
        }
        if ($professional instanceof Medecin && (!$professional->isEstValide() || !$professional->isActif())) {
            return $this->deny('Le médecin n’est pas validé pour exercer.');
        }
        if ($professional instanceof PersonnelSante && !$professional->estValide()) {
            return $this->deny('Le personnel de santé n’est pas validé.');
        }
        if (!$this->hasCareRelationship($patient, $professional)) {
            return $this->deny('Aucune relation de soin active entre ces deux personnes.');
        }

        return $this->allow();
    }

    /**
     * Groupes et communautés : seuls les managers d'établissement, médecins
     * validés et personnels soignants validés peuvent en créer. Tous les
     * membres doivent appartenir au périmètre de soin déclaré.
     *
     * @param list<User> $users
     */
    private function canCreateGroup(array $users, array $context): array
    {
        $creator = $context['creator'] ?? null;
        if (!$creator instanceof User) {
            return $this->deny('Créateur de groupe inconnu.');
        }
        $canCreate = $creator instanceof Medecin
            || $creator instanceof PersonnelSante
            || $creator->isPlatformAdmin()
            || in_array('ROLE_ETABLISSEMENT', $creator->getRoles(), true);
        if (!$canCreate) {
            return $this->deny('Seuls les professionnels de santé et les responsables d’établissement peuvent créer un groupe.');
        }
        if ($creator instanceof Medecin && (!$creator->isEstValide() || !$creator->isActif())) {
            return $this->deny('Le médecin n’est pas validé pour exercer.');
        }
        if ($creator instanceof PersonnelSante && !$creator->estValide()) {
            return $this->deny('Le personnel de santé n’est pas validé.');
        }
        if (count($users) < 3) {
            return $this->deny('Un groupe doit contenir au moins trois participants.');
        }

        $etablissement = $context['etablissement'] ?? null;
        if ($etablissement !== null) {
            $centreId = (int) $etablissement->getId();
            foreach ($users as $user) {
                if ($user instanceof Patient) {
                    continue;
                }
                if (!$this->belongsToEstablishment($user, $centreId)) {
                    return $this->deny('Un membre n’appartient pas à cet établissement.');
                }
            }
        }

        return $this->allow();
    }

    /** @param list<User> $users */
    private function canCreateEquipe(array $users, array $context): array
    {
        $etablissement = $context['etablissement'] ?? null;
        if ($etablissement === null) {
            return $this->deny('Une équipe de soins doit être rattachée à un établissement.');
        }
        foreach ($users as $user) {
            if ($user instanceof Patient) {
                continue;
            }
            if (!$this->belongsToEstablishment($user, (int) $etablissement->getId())) {
                return $this->deny('Un participant n’appartient pas à cet établissement.');
            }
        }

        return $this->allow();
    }

    /** @param list<User> $users */
    private function canCreateSos(array $users, array $context): array
    {
        $sos = $context['sos'] ?? null;
        if (!$sos instanceof DemandeSos) {
            return $this->deny('Une conversation SOS doit être rattachée à une alerte.');
        }
        if (in_array($sos->getStatut(), ['CLOTUREE', 'RESOLUE', 'CLOTURE', 'TERMINEE'], true)) {
            return $this->deny('Cette alerte SOS est clôturée.');
        }

        return $this->allow();
    }

    /** @param list<User> $users */
    private function canCreateSupport(array $users, array $context): array
    {
        $etablissement = $context['etablissement'] ?? null;
        if ($etablissement === null) {
            return $this->deny('Un fil de support doit être rattaché à un établissement.');
        }
        foreach ($users as $user) {
            if ($user instanceof Patient) {
                continue;
            }
            if (!$this->belongsToEstablishment($user, (int) $etablissement->getId())) {
                return $this->deny('Un participant n’appartient pas à cet établissement.');
            }
        }

        return $this->allow();
    }

    /**
     * Vérifie l'existence d'une relation de soin active entre un patient et un
     * professionnel, dans une consultation, une hospitalisation ou une
     * affiliation acceptée.
     */
    public function hasCareRelationship(Patient $patient, User $professional): bool
    {
        if ($professional instanceof Medecin) {
            $consultation = $this->em->getRepository(Consultation::class)->createQueryBuilder('c')
                ->select('COUNT(c.id)')
                ->where('c.patient = :patient')
                ->andWhere('c.medecin = :medecin')
                ->andWhere('c.statut IN (:statuts)')
                ->setParameter('patient', $patient)
                ->setParameter('medecin', $professional)
                ->setParameter('statuts', [Consultation::STATUT_OUVERTE, Consultation::STATUT_EN_COURS, Consultation::STATUT_TERMINEE])
                ->getQuery()
                ->getSingleScalarResult();
            if ((int) $consultation > 0) {
                return true;
            }

            $affiliation = $this->em->getRepository(AffiliationMedecin::class)->findOneBy([
                'medecin' => $professional,
                'statut' => 'ACCEPTEE',
            ]);
            if ($affiliation !== null && $this->patientHasEstablishmentLink($patient, (int) $affiliation->getEtablissement()->getId())) {
                return true;
            }
        }

        if ($professional instanceof PersonnelSante) {
            $centre = $professional->getEtablissement();
            if ($centre !== null && $this->patientHasEstablishmentLink($patient, (int) $centre->getId())) {
                return true;
            }
        }

        return false;
    }

    private function patientHasEstablishmentLink(Patient $patient, int $etablissementId): bool
    {
        $hospitalisation = $this->em->getRepository(Hospitalisation::class)->createQueryBuilder('h')
            ->select('COUNT(h.id)')
            ->where('h.patient = :patient')
            ->andWhere('h.centre = :centre')
            ->setParameter('patient', $patient)
            ->setParameter('centre', $etablissementId)
            ->getQuery()
            ->getSingleScalarResult();

        return (int) $hospitalisation > 0;
    }

    private function belongsToEstablishment(User $user, int $etablissementId): bool
    {
        if ($user instanceof PersonnelSante) {
            return $user->getEtablissement()?->getId() === $etablissementId;
        }
        if ($user instanceof Medecin) {
            foreach ($this->em->getRepository(AffiliationMedecin::class)->findBy(['medecin' => $user, 'statut' => 'ACCEPTEE']) as $affiliation) {
                if ($affiliation->getEtablissement()?->getId() === $etablissementId) {
                    return true;
                }
            }
        }

        $member = $this->em->getRepository(EtablissementEquipe::class)->createQueryBuilder('e')
            ->select('COUNT(e.id)')
            ->where('e.user = :user')
            ->andWhere('e.etablissement = :centre')
            ->andWhere('e.statut = :statut')
            ->setParameter('user', $user)
            ->setParameter('centre', $etablissementId)
            ->setParameter('statut', 'ACTIF')
            ->getQuery()
            ->getSingleScalarResult();

        return (int) $member > 0;
    }

    /** Vérifie qu'un utilisateur peut écrire dans une conversation. */
    public function canWrite(Conversation $conversation, User $user): array
    {
        if ($conversation->getClosedAt() !== null) {
            return $this->deny('Cette conversation est clôturée.');
        }
        $row = $this->findParticipantRow($conversation, $user);
        if ($row === null) {
            // Conversations héritées : la relation participants (ManyToMany)
            // existe mais aucune ligne ConversationParticipant n'a été
            // créée. Le participant reste autorisé (droits par défaut).
            if ($this->isParticipant($conversation, $user)) {
                return $this->allow();
            }
            return $this->deny('Vous ne participez pas à cette conversation.');
        }
        if ($row->isEstObservateur() || !$row->isPeutEcrire()) {
            return $this->deny('Votre rôle dans cette conversation ne permet pas d’écrire.');
        }
        // Réglage « Les membres peuvent envoyer de nouveaux messages » :
        // désactivé, seuls les administrateurs du groupe peuvent écrire.
        if (in_array($conversation->getType(), [Conversation::TYPE_GROUPE, Conversation::TYPE_COMMUNAUTE], true)
            && !$conversation->isMembersCanSend()
            && $row->getRole() !== ConversationParticipant::ROLE_MODERATEUR) {
            return $this->deny('Seuls les administrateurs peuvent envoyer des messages dans ce groupe.');
        }

        return $this->allow();
    }

    /** Appartenance par identifiant (les UUID sont comparés en chaînes). */
    public function isParticipant(Conversation $conversation, User $user): bool
    {
        foreach ($conversation->getParticipants() as $participant) {
            if ($participant instanceof User && (string) $participant->getId() === (string) $user->getId()) {
                return true;
            }
        }

        return false;
    }

    public function findParticipantRow(Conversation $conversation, User $user): ?\App\Entity\ConversationParticipant
    {
        foreach ($conversation->getParticipantRows() as $row) {
            if ($row->getUser() instanceof User && (string) $row->getUser()->getId() === (string) $user->getId()) {
                return $row;
            }
        }

        return null;
    }

    /** Construit la clé de contexte déterministe d'une conversation. */
    public function contextKey(string $type, array $ids, array $users): string
    {
        $userIds = array_map(static fn (User $u): string => (string) $u->getId(), $users);
        sort($userIds, SORT_STRING);
        ksort($ids);
        $parts = [$type];
        foreach ($ids as $key => $value) {
            $parts[] = $key . ':' . $value;
        }
        $parts[] = implode(',', $userIds);

        return mb_substr(implode('|', $parts), 0, 160);
    }

    private function allow(): array { return ['ok' => true, 'motif' => '']; }
    private function deny(string $motif): array { return ['ok' => false, 'motif' => $motif]; }
}
