<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\Consultation;
use App\Entity\DossierEvenement;
use App\Entity\DossierMedical;
use App\Entity\User;
use App\Message\WebSocketNotification;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\Messenger\MessageBusInterface;

/**
 * Effets de bord d'une consultation terminée, partagés entre le circuit API
 * Platform et le circuit télémédecine (/terminer).
 *
 * Le rapport reste stocké sur la consultation (`compteRendu`), jamais sur le
 * médecin. Cette service garantit que le même acte est inscrit au dossier du
 * patient et que le même email de clôture est envoyé, quel que soit le chemin
 * utilisé pour terminer la consultation.
 */
final class ConsultationClosureService
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly NotificationService $notifications,
        private readonly ConsultationEmailService $emailService,
        private readonly ConsultationReminderService $reminders,
        private readonly MessageBusInterface $messageBus,
        private readonly LoggerInterface $logger,
    ) {
    }

    public function finalize(Consultation $consultation): void
    {
        // Aucun rappel ne doit partir après la clôture de la consultation.
        $this->reminders->cancelPending($consultation);

        $patient = $consultation->getPatient();
        if ($patient !== null) {
            $this->notifications->create(
                $patient,
                'consultation_closed',
                'Consultation terminée',
                'Votre consultation est terminée. Le compte rendu est disponible dans votre espace.',
                '/patient/consultations',
            );
        }

        $this->messageBus->dispatch(new WebSocketNotification(
            event: 'consultation_closed',
            payload: [
                'id' => $consultation->getId(),
                'statut' => $consultation->getStatut(),
                'motif' => $consultation->getMotif(),
                'compteRendu' => $consultation->getCompteRendu(),
            ],
        ));

        $this->rattacherAuDossier($consultation);
        $this->em->flush();

        $prescription = $consultation->getPrescriptions()->last() ?: null;
        try {
            $this->emailService->sendClosingEmail($consultation, $prescription ?: null);
        } catch (\Throwable $exception) {
            // L'email ne bloque jamais la clôture : le rapport reste visible dans l'application.
            $this->logger->error('Échec envoi email de clôture de consultation.', [
                'consultation' => $consultation->getId(),
                'message' => $exception->getMessage(),
            ]);
        }
    }

    /** Inscrit la consultation comme une visite du dossier médical du patient. */
    private function rattacherAuDossier(Consultation $consultation): void
    {
        $centre = $consultation->getEtablissement();
        $patient = $consultation->getPatient();
        if ($centre === null || $patient === null) {
            return;
        }

        // On conserve le dossier d'origine (orientation depuis les soins) : le
        // rechercher uniquement par (centre, patient) pouvait rattacher la
        // consultation à un autre dossier du même patient.
        $dossier = $consultation->getDossier();
        if (!$dossier instanceof DossierMedical) {
            $dossier = $this->em->getRepository(DossierMedical::class)->findOneBy([
                'centre' => $centre,
                'patient' => $patient,
            ]);
        }
        if ($dossier === null) {
            $dossier = (new DossierMedical())
                ->setCentre($centre)
                ->setPatient($patient);
            $this->em->persist($dossier);
            $this->em->flush();
        }

        $consultation->setDossier($dossier);
        $dossier
            ->setNombreVisites($dossier->getNombreVisites() + 1)
            ->setDerniereVisiteAt(new \DateTimeImmutable());

        $auteur = $consultation->getMedecin();
        if (!$auteur instanceof User) {
            $auteur = null;
        }

        $evenement = (new DossierEvenement())
            ->setDossier($dossier)
            ->setPatient($patient)
            ->setCentre($centre)
            ->setType(DossierEvenement::TYPE_CONSULTATION)
            ->setTitre($consultation->getMode() === Consultation::MODE_TELECONSULTATION
                ? 'Téléconsultation médicale' : 'Consultation présentielle')
            ->setDetails([
                'consultationId' => $consultation->getId(),
                'motif' => $consultation->getMotif(),
                'priorite' => $consultation->getPriorite(),
                'mode' => $consultation->getMode(),
                'medecinId' => $consultation->getMedecin()?->getId(),
                'compteRendu' => $consultation->getCompteRendu(),
            ])
            ->setAuteur($auteur)
            ->setCachetUrl($centre->getCachetUrl());

        $this->em->persist($evenement);
    }
}
