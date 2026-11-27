<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\Consultation;
use App\Entity\EtablissementEquipe;
use App\Entity\Medecin;
use App\Entity\User;
use App\Service\Mailer\EmailBrand;
use Doctrine\ORM\EntityManagerInterface;

/** Notifications du parcours consultation présentielle : base, Push, email. */
final class ConsultationNotificationService
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly NotificationService $notifications,
        private readonly EmailVerificationService $emails,
    ) {
    }

    public function referral(Consultation $consultation, User $actor): void
    {
        $specialite = $consultation->getSpecialite() ?: 'Médecine générale';
        $title = 'Nouvelle consultation ' . $specialite . ' demandée';
        $body = $consultation->getMotif() ?: 'Une consultation présentielle a été demandée.';
        $link = '/medecin/consultations-presentielles?id=' . $consultation->getId();

        foreach ($this->specialists($specialite, $consultation) as $doctor) {
            if ($doctor->getId() === $actor->getId()) continue;
            $this->send($doctor, 'consultation_a_examiner', $title, $body, $link, true);
        }
        foreach ($this->managers($consultation) as $manager) {
            if ($manager->getId() === $actor->getId()) continue;
            $this->send($manager, 'consultation_a_examiner', $title, $body,
                '/espace-etablissement/consultations', true);
        }
        foreach ($this->admins() as $admin) {
            if ($admin->getId() === $actor->getId()) continue;
            $this->send($admin, 'consultation_a_examiner', $title, $body,
                '/admin/consultations', false);
        }
        $patient = $consultation->getPatient();
        if ($patient instanceof User && $patient->getId() !== $actor->getId()) {
            $this->send($patient, 'consultation_ouverte', 'Votre consultation est enregistrée', $body,
                '/patient/consultations-presentielles', true);
        }
    }

    public function accepted(Consultation $consultation, User $doctor): void
    {
        $name = trim($doctor->getPrenom() . ' ' . $doctor->getNom());
        $patient = $consultation->getPatient();
        if ($patient instanceof User) {
            $this->send($patient, 'consultation_accepted', 'Consultation prise en charge',
                'Le Dr ' . $name . ' vous attend.', '/patient/consultations-presentielles', true);
        }
        foreach ($this->managers($consultation) as $manager) {
            if ($manager->getId() === $doctor->getId()) continue;
            $this->send($manager, 'consultation_accepted', 'Consultation prise en charge',
                $name, '/espace-etablissement/consultations', false);
        }
    }

    public function noShow(Consultation $consultation, User $actor): void
    {
        $patient = $consultation->getPatient();
        if ($patient instanceof User) {
            $this->send($patient, 'consultation_annulee', 'Consultation annulée',
                'Le patient n’était pas présent. Reprenez contact avec l’établissement.',
                '/patient/consultations-presentielles', true);
        }
    }

    public function arrived(Consultation $consultation, User $actor): void
    {
        $patient = $consultation->getPatient();
        if ($patient instanceof User && $patient->getId() !== $actor->getId()) {
            $this->send($patient, 'consultation_accepted', 'Votre arrivée est enregistrée',
                'Le médecin va vous recevoir.', '/patient/consultations-presentielles', true);
        }
        foreach ($this->managers($consultation) as $manager) {
            if ($manager->getId() === $actor->getId()) continue;
            $this->send($manager, 'consultation_accepted', 'Patient arrivé en consultation',
                $consultation->getSpecialite() ?: 'Consultation', '/espace-etablissement/consultations', false);
        }
    }

    public function hospitalized(Consultation $consultation, \App\Entity\Hospitalisation $hospitalisation, User $actor): void
    {
        $patient = $consultation->getPatient();
        if ($patient instanceof User) {
            $this->send($patient, 'consultation_closed', 'Admission en établissement',
                'Votre dossier d’hospitalisation porte le numéro ' . $hospitalisation->getNumero() . '.',
                '/patient/dossier', true);
        }
        foreach ($this->managers($consultation) as $manager) {
            if ($manager->getId() === $actor->getId()) continue;
            $this->send($manager, 'consultation_closed', 'Admission depuis une consultation',
                $hospitalisation->getNumero(), '/espace-etablissement/hospitalisations', false);
        }
    }

    public function closed(Consultation $consultation, User $doctor): void
    {
        foreach ($this->managers($consultation) as $manager) {
            if ($manager->getId() === $doctor->getId()) continue;
            $this->send($manager, 'consultation_closed', 'Consultation terminée',
                trim($doctor->getPrenom() . ' ' . $doctor->getNom()) . ' · ' . ($consultation->getSpecialite() ?: 'Consultation'),
                '/espace-etablissement/consultations', false);
        }
    }

    private function send(User $user, string $type, string $title, string $body, string $link, bool $email): void
    {
        $this->notifications->create($user, $type, $title, $body, $link,
            ['tag' => 'consultation-' . $type . '-' . spl_object_id($user), 'url' => $link, 'requireInteraction' => true]);
        if (!$email) return;
        try {
            $this->emails->sendWorkflowEmail(
                $user, $title, EmailBrand::strong($title), $body, $link, 'Ouvrir la consultation',
                "Bonjour,\n\n{$title}\n{$body}", 'info',
            );
        } catch (\Throwable) {
        }
    }

    /** @return list<Medecin> */
    private function specialists(string $specialite, Consultation $consultation): array
    {
        $out = [];
        $needed = mb_strtolower($specialite);
        foreach ($this->em->getRepository(Medecin::class)->findAll() as $doctor) {
            if (!$doctor instanceof Medecin || !$doctor->isEstValide() || !$doctor->isSosAlertesActive()) continue;
            $all = array_map('mb_strtolower', array_merge(
                $doctor->getSpecialites() ?? [],
                $doctor->getSpecialite() ? [$doctor->getSpecialite()] : [],
            ));
            $match = false;
            foreach ($all as $value) {
                if (str_contains($value, $needed) || str_contains($needed, $value)) { $match = true; break; }
            }
            if (!$match) continue;
            if ($doctor->getEtablissementActif()?->getId() !== $consultation->getEtablissement()?->getId()) continue;
            $out[] = $doctor;
        }
        return $out;
    }

    /** @return list<User> */
    private function managers(Consultation $consultation): array
    {
        $centre = $consultation->getEtablissement();
        if (!$centre) return [];
        $out = [];
        foreach ($this->em->getRepository(EtablissementEquipe::class)->findBy([
            'etablissement' => $centre, 'statut' => 'ACTIF',
        ]) as $member) {
            if (!$member instanceof EtablissementEquipe) continue;
            $user = $member->getUser();
            if ($user instanceof User && in_array($member->getRole(), ['DIRECTEUR', 'GESTIONNAIRE'], true)) {
                $out[] = $user;
            }
        }
        return $out;
    }

    /** @return list<User> */
    private function admins(): array
    {
        $ids = $this->em->getConnection()->executeQuery(
            'SELECT id FROM "user" WHERE roles::text LIKE :role AND actif = true AND banni = false',
            ['role' => '%ROLE_ADMIN%'],
        )->fetchFirstColumn();
        $out = [];
        foreach ($ids as $id) {
            $user = $this->em->getRepository(User::class)->find($id);
            if ($user instanceof User) $out[] = $user;
        }
        return $out;
    }
}
