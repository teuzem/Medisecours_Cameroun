<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\AccreditationMedecin;
use App\Entity\AccreditationDocument;
use App\Entity\CentreDeSante;
use App\Entity\EtablissementEquipe;
use App\Entity\PersonnelSante;
use App\Entity\User;
use App\Service\Mailer\EmailBrand;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Notifications du circuit de vérification : base + Web Push + email brandé.
 *
 * Un seul point d'entrée pour les accréditations de médecins et les dossiers
 * des personnels, afin qu'aucune action d'aucun écran ne reste silencieuse.
 */
final class VerificationNotificationService
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly NotificationService $notifications,
        private readonly EmailVerificationService $emails,
    ) {
    }

    // ---------- Médecins ----------

    public function doctorCreated(AccreditationMedecin $a, User $actor): void
    {
        $this->toUser($a->getMedecin(), 'accreditation_creee', 'Fiche de spécialité créée',
            'Votre fiche "' . $a->getSpecialite() . '" est prête. Ajoutez vos pièces puis transmettez le dossier.',
            $this->doctorLink($a), 'Votre fiche de spécialité est créée',
            EmailBrand::strong('Votre fiche ' . EmailBrand::escape($a->getSpecialite()) . ' est créée.') . ' Ajoutez les pièces demandées puis transmettez votre dossier.',
            null, 'Compléter mon dossier', 'info', false, $actor);
    }

    public function doctorUpdated(AccreditationMedecin $a, User $actor): void
    {
        $this->toUser($a->getMedecin(), 'accreditation_modifiee', 'Fiche mise à jour',
            'Les informations de votre fiche ' . $a->getSpecialite() . ' ont été enregistrées.',
            $this->doctorLink($a), 'Votre fiche a été mise à jour',
            EmailBrand::strong('Votre fiche ' . EmailBrand::escape($a->getSpecialite()) . ' a été mise à jour.'),
            null, 'Voir ma fiche', 'info', false, $actor);
    }

    public function doctorDeleted(AccreditationMedecin $a, User $actor): void
    {
        $this->toUser($a->getMedecin(), 'accreditation_supprimee', 'Fiche supprimée',
            'La fiche ' . $a->getSpecialite() . ' a été retirée de votre dossier.',
            '/medecin/verification', 'Une fiche a été retirée',
            EmailBrand::strong('La fiche ' . EmailBrand::escape($a->getSpecialite()) . ' a été retirée de votre dossier.'),
            null, 'Voir mes dossiers', 'warning', false, $actor);
    }

    public function doctorDocumentAdded(AccreditationMedecin $a, AccreditationDocument $document, User $actor): void
    {
        $this->toUser($a->getMedecin(), 'accreditation_piece_ajoutee', 'Pièce ajoutée',
            $document->getNomOriginal() . ' a été ajoutée à votre dossier ' . $a->getSpecialite() . '.',
            $this->doctorLink($a), 'Une pièce a été ajoutée',
            EmailBrand::strong('Une pièce a été ajoutée') . ' à votre dossier ' . EmailBrand::escape($a->getSpecialite()) . '.',
            EmailBrand::escape($document->getNomOriginal()), 'Voir mon dossier', 'info', false, $actor);
    }

    public function doctorDocumentRemoved(AccreditationMedecin $a, AccreditationDocument $document, User $actor): void
    {
        $this->toUser($a->getMedecin(), 'accreditation_piece_retiree', 'Pièce retirée',
            $document->getNomOriginal() . ' a été retirée de votre dossier.',
            $this->doctorLink($a), 'Une pièce a été retirée',
            EmailBrand::strong('Une pièce a été retirée') . ' de votre dossier ' . EmailBrand::escape($a->getSpecialite()) . '.',
            EmailBrand::escape($document->getNomOriginal()), 'Voir mon dossier', 'warning', false, $actor);
    }

    public function doctorSubmitted(AccreditationMedecin $a, User $actor): void
    {
        $name = trim($actor->getPrenom() . ' ' . $actor->getNom());
        $this->toUser($a->getMedecin(), 'accreditation_soumise', 'Dossier transmis',
            'Votre dossier ' . $a->getSpecialite() . ' a été transmis pour vérification.',
            $this->doctorLink($a), 'Votre dossier est transmis',
            EmailBrand::strong('Votre dossier est transmis.') . ' Nos équipes vont examiner les pièces déposées pour ' . EmailBrand::escape($a->getSpecialite()) . '.',
            null, 'Suivre mon dossier', 'success', false, $actor);

        foreach ($this->admins() as $admin) {
            $this->notifications->create($admin, 'accreditation_a_examiner', 'Nouvelle accréditation à examiner',
                'Dr ' . $name . ' a transmis un dossier en ' . $a->getSpecialite() . '.',
                $this->adminDoctorLink($a), ['tag' => 'acc-' . $a->getId(), 'url' => $this->adminDoctorLink($a), 'requireInteraction' => true]);
            $this->emails->notifyAdminsAccreditationEmail($name, $a->getSpecialite());
        }
    }

    public function doctorOrderChecked(AccreditationMedecin $a, User $actor): void
    {
        $this->toUser($a->getMedecin(), 'accreditation_registre', 'Vérification du registre enregistrée',
            'Le résultat de la consultation du registre pour ' . $a->getSpecialite() . ' est enregistré.',
            $this->doctorLink($a), 'Vérification du registre enregistrée',
            EmailBrand::strong('La consultation du registre a été enregistrée') . ' pour votre dossier ' . EmailBrand::escape($a->getSpecialite()) . '.',
            EmailBrand::escape($a->getVerificationOrdreReference() ?? ''), 'Voir mon dossier', 'info', false, $actor);
    }

    public function doctorDecided(AccreditationMedecin $a, string $decision, ?string $motif, User $actor): void
    {
        $titles = [
            'VALIDE' => 'Votre accréditation est validée',
            'REJETE' => 'Votre accréditation n’a pas été retenue',
            'EN_REVUE' => 'Complément demandé sur votre accréditation',
            'SUSPENDU' => 'Votre accréditation est suspendue',
        ];
        $title = $titles[$decision] ?? 'Décision sur votre accréditation';
        $link = $this->doctorLink($a);
        $this->notifications->create($a->getMedecin(), 'accreditation_decision', $title,
            $a->getSpecialite() . ($motif ? ' : ' . $motif : ''), $link,
            ['tag' => 'acc-decision-' . $a->getId(), 'url' => $link, 'requireInteraction' => true]);
        $this->emails->sendAccreditationDecisionEmail($a->getMedecin(), $a->getSpecialite(), $decision, $motif);

        foreach ($this->admins() as $admin) {
            if ($admin->getId() === $actor->getId()) {
                continue;
            }
            $this->notifications->create($admin, 'accreditation_decision_admin', 'Décision rendue',
                $a->getSpecialite() . ' : ' . $decision . ' par ' . trim($actor->getPrenom() . ' ' . $actor->getNom()) . '.',
                $this->adminDoctorLink($a), ['tag' => 'acc-decision-admin-' . $a->getId(), 'url' => $this->adminDoctorLink($a)]);
        }
    }

    // ---------- Personnel ----------

    public function personnelCreated(PersonnelSante $p, User $actor): void
    {
        $name = trim($p->getPrenom() . ' ' . $p->getNom());
        $this->toUser($p, 'personnel_cree', 'Votre dossier est ouvert',
            'Ajoutez vos pièces puis transmettez votre dossier à votre établissement.',
            '/personnel/verification', 'Votre dossier de vérification est ouvert',
            EmailBrand::strong('Votre dossier est ouvert.') . ' Ajoutez vos pièces puis transmettez-le à votre établissement.',
            null, 'Ouvrir mon dossier', 'info', false, $actor);
    }

    public function personnelDocumentAdded(PersonnelSante $p, string $type, ?string $fileName, User $actor): void
    {
        $this->toUser($p, 'personnel_piece_ajoutee', 'Pièce ajoutée',
            ($fileName ?: $type) . ' a été ajoutée à votre dossier.',
            '/personnel/verification', 'Une pièce a été ajoutée',
            EmailBrand::strong('Une pièce a été ajoutée') . ' à votre dossier de vérification.',
            EmailBrand::escape($fileName ?: $type), 'Voir mon dossier', 'info', false, $actor);
    }

    public function personnelDocumentRemoved(PersonnelSante $p, string $type, User $actor): void
    {
        $this->toUser($p, 'personnel_piece_retiree', 'Pièce retirée',
            $type . ' a été retirée de votre dossier.',
            '/personnel/verification', 'Une pièce a été retirée',
            EmailBrand::strong('Une pièce a été retirée') . ' de votre dossier de vérification.',
            EmailBrand::escape($type), 'Voir mon dossier', 'warning', false, $actor);
    }

    public function personnelSubmitted(PersonnelSante $p, User $actor): void
    {
        $name = trim($p->getPrenom() . ' ' . $p->getNom());
        $this->toUser($p, 'personnel_soumis', 'Dossier transmis',
            'Votre dossier a été transmis à votre établissement.',
            '/personnel/verification', 'Votre dossier est transmis',
            EmailBrand::strong('Votre dossier a été transmis.') . ' Votre établissement va l’examiner.',
            null, 'Suivre mon dossier', 'success', false, $actor);

        $centre = $p->getEtablissement();
        $link = $centre ? '/espace-etablissement/verification-personnel' : '/admin/verification-personnel';
        foreach ($centre ? $this->managers($centre) : $this->admins() as $reviewer) {
            $this->notifications->create($reviewer, 'personnel_a_examiner', 'Nouveau personnel à vérifier',
                $name . ' a transmis son dossier.', $link,
                ['tag' => 'personnel-' . $p->getId(), 'url' => $link, 'requireInteraction' => true]);
            if ($centre) {
                $this->emails->notifyManagersPersonnelRequestEmail($reviewer, $name, $p->getTypePersonnel(), $centre->getNom(), $centre);
            } else {
                $this->emails->notifyAdminsPendingValidationEmail('personnel', $name, (string) $p->getEmail(), $link);
            }
        }
        foreach ($this->admins() as $admin) {
            if ($centre) {
                $this->notifications->create($admin, 'personnel_soumis_admin', 'Dossier personnel transmis',
                    $name . ' · ' . ($centre->getNom() ?? 'établissement'), '/admin/verification-personnel',
                    ['tag' => 'personnel-admin-' . $p->getId(), 'url' => '/admin/verification-personnel']);
            }
        }
    }

    public function personnelOrderChecked(PersonnelSante $p, User $actor): void
    {
        $this->toUser($p, 'personnel_registre', 'Vérification du registre enregistrée',
            'Le résultat de la consultation du registre est enregistré.',
            '/personnel/verification', 'Vérification du registre enregistrée',
            EmailBrand::strong('La consultation du registre a été enregistrée') . ' pour votre dossier.',
            EmailBrand::escape((string) $p->getVerificationOrdreReference()), 'Voir mon dossier', 'info', false, $actor);
    }

    public function personnelDocumentDecided(PersonnelSante $p, string $type, string $decision, ?string $motif, User $actor): void
    {
        $this->toUser($p, 'personnel_piece_decision', $decision === 'VALIDE' ? 'Pièce validée' : 'Pièce refusée',
            $type . ($motif ? ' : ' . $motif : ''), '/personnel/verification',
            $decision === 'VALIDE' ? 'Une pièce a été validée' : 'Une pièce a été refusée',
            EmailBrand::strong('Votre pièce ' . EmailBrand::escape($type)) . ($decision === 'VALIDE' ? ' a été validée.' : ' a été refusée.'),
            $motif !== null ? EmailBrand::escape($motif) : null, 'Voir mon dossier', $decision === 'VALIDE' ? 'success' : 'warning', false, $actor);
    }

    public function personnelDecided(PersonnelSante $p, string $decision, ?string $motif, User $actor): void
    {
        $titles = [
            'VALIDE' => 'Votre compte personnel est validé',
            'REJETE' => 'Votre compte personnel n’a pas été retenu',
            'EN_REVUE' => 'Complément demandé sur votre dossier',
            'SUSPENDU' => 'Votre compte personnel est suspendu',
        ];
        $title = $titles[$decision] ?? 'Décision sur votre dossier';
        $link = '/personnel/verification';
        $this->notifications->create($p, 'accreditation_decision', $title,
            $motif ?? '', $link,
            ['tag' => 'personnel-decision-' . $p->getId(), 'url' => $link, 'requireInteraction' => true]);

        $centre = $p->getEtablissement();
        try {
            if ($decision === 'VALIDE') {
                $this->emails->sendPersonnelValidatedEmail($p, $centre?->getNom() ?? 'votre établissement', $centre, $actor,
                    'VAL-' . $p->getId() . '-' . (new \DateTimeImmutable())->format('Ymd'));
            } elseif ($decision === 'REJETE') {
                $this->emails->sendPersonnelRejectedEmail($p, $centre?->getNom() ?? 'votre établissement', (string) $motif, $centre, $actor,
                    'REJ-' . $p->getId() . '-' . (new \DateTimeImmutable())->format('Ymd'));
            } else {
                $this->emails->sendWorkflowEmail($p, $title,
                    EmailBrand::strong('Une décision a été rendue sur votre dossier.'),
                    $motif !== null ? EmailBrand::escape($motif) : null,
                    $link, 'Voir mon dossier',
                    "Bonjour,\n\n {$title}\n" . ($motif ? "Motif : {$motif}\n" : ''),
                    $decision === 'SUSPENDU' ? 'warning' : 'info');
            }
        } catch (\Throwable) {
            // L'email ne bloque jamais la décision.
        }

        $name = trim($p->getPrenom() . ' ' . $p->getNom());
        $recipients = $this->isAdmin($actor) ? ($centre ? $this->managers($centre) : []) : $this->admins();
        foreach ($recipients as $reviewer) {
            if ($reviewer->getId() === $actor->getId()) {
                continue;
            }
            $linkReview = $this->isAdmin($reviewer) ? '/admin/verification-personnel' : '/espace-etablissement/verification-personnel';
            $this->notifications->create($reviewer, 'personnel_decision_pair', 'Décision sur un personnel',
                $name . ' : ' . $decision . ' par ' . trim($actor->getPrenom() . ' ' . $actor->getNom()) . '.',
                $linkReview, ['tag' => 'personnel-decision-pair-' . $p->getId(), 'url' => $linkReview]);
            $this->emails->sendWorkflowEmail($reviewer, 'Décision sur un personnel',
                EmailBrand::strong($name) . ' : ' . EmailBrand::escape($decision) . '.',
                $motif !== null ? EmailBrand::escape($motif) : null,
                $linkReview, 'Ouvrir le dossier',
                "Bonjour,\n\nDécision : {$decision} pour {$name}.\n" . ($motif ? "Motif : {$motif}\n" : ''),
                'info');
        }
    }

    // ---------- Helpers ----------

    private function toUser(
        User $user, string $type, string $title, string $body, string $link,
        string $subject, string $introHtml, ?string $callout, string $cta,
        string $tone, bool $requireInteraction, User $actor,
    ): void {
        if ($user->getId() === $actor->getId() && $user instanceof PersonnelSante) {
            // On notifie quand même l'auteur : c'est la trace de son action.
        }
        $this->notifications->create($user, $type, $title, $body, $link,
            ['tag' => $type . '-' . hash('crc32b', $link), 'url' => $link, 'requireInteraction' => $requireInteraction]);
        try {
            $this->emails->sendWorkflowEmail($user, $subject, $introHtml, $callout, $link, $cta,
                "Bonjour,\n\n{$title}\n{$body}", $tone);
        } catch (\Throwable) {
            // L'email ne bloque jamais le circuit.
        }
    }

    private function doctorLink(AccreditationMedecin $a): string
    {
        return '/medecin/verification?dossier=' . $a->getId();
    }

    private function adminDoctorLink(AccreditationMedecin $a): string
    {
        return '/admin/verification?dossier=' . $a->getId();
    }

    private function isAdmin(User $user): bool
    {
        return in_array('ROLE_ADMIN', $user->getRoles(), true);
    }

    /** @return list<User> */
    private function admins(): array
    {
        try {
            $ids = $this->em->getConnection()->executeQuery(
                'SELECT id FROM "user" WHERE roles::text LIKE :role AND actif = true AND banni = false',
                ['role' => '%ROLE_ADMIN%'],
            )->fetchFirstColumn();
        } catch (\Throwable) {
            return [];
        }
        $users = [];
        foreach ($ids as $id) {
            $user = $this->em->getRepository(User::class)->find($id);
            if ($user instanceof User) {
                $users[] = $user;
            }
        }
        return $users;
    }

    /** @return list<User> */
    private function managers(CentreDeSante $centre): array
    {
        $members = $this->em->getRepository(EtablissementEquipe::class)->findBy([
            'etablissement' => $centre, 'statut' => 'ACTIF',
        ]);
        $users = [];
        foreach ($members as $member) {
            if (!$member instanceof EtablissementEquipe) {
                continue;
            }
            $user = $member->getUser();
            if ($user instanceof User && in_array($member->getRole(), ['DIRECTEUR', 'GESTIONNAIRE'], true)) {
                $users[] = $user;
            }
        }
        return $users;
    }
}
