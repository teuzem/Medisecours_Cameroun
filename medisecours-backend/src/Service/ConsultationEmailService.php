<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\Consultation;
use App\Entity\Prescription;
use App\Service\Mailer\EmailBrand;
use App\Service\Mailer\Greeting;
use App\Repository\AffiliationMedecinRepository;
use App\Repository\SignatureNumeriqueRepository;
use Psr\Log\LoggerInterface;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mime\Email;

class ConsultationEmailService
{
    public function __construct(
        private readonly MailerInterface $mailer,
        private readonly LoggerInterface $logger,
        private readonly string $appUrl,
        private readonly string $senderEmail,
        private readonly string $senderName,
        private readonly PdfGeneratorService $pdfGenerator,
        private readonly SignatureNumeriqueRepository $signatureRepository,
        private readonly AffiliationMedecinRepository $affiliationRepository,
    ) {
    }

    public function sendClosingEmail(Consultation $consultation, ?Prescription $prescription = null): void
    {
        $patient = $consultation->getPatient();
        $medecin = $consultation->getMedecin();
        if (!$patient || !$medecin) return;

        $patientEmail = $patient->getEmail();
        if (!$patientEmail) {
            $this->logger->warning('No patient email for closing notification', ['consultation' => $consultation->getId()]);
            return;
        }

        $medPrenom = EmailBrand::escape($medecin->getPrenom() ?? '');
        $medNom = EmailBrand::escape($medecin->getNom() ?? '');
        $appUrl = rtrim($this->appUrl, '/');
        $doctorName = trim('Dr ' . trim($medPrenom . ' ' . $medNom));
        $centre = $consultation->getEtablissement() ?? $this->findFirstAffiliatedCentre($medecin);

        $compteRendu = trim((string) ($consultation->getCompteRendu() ?? ''));
        $body = '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($patient) . '</p>'
            . '<p style="margin:0 0 12px 0">Votre consultation avec le ' . EmailBrand::strong($doctorName) . ' est terminée. Le compte rendu du médecin figure ci-dessous.</p>'
            . ($compteRendu !== ''
                ? EmailBrand::callout('<strong>Compte rendu</strong><br>' . nl2br(EmailBrand::escape($compteRendu)), 'info')
                : '')
            . ($prescription !== null
                ? EmailBrand::callout('Votre ordonnance est jointe à cet email au format ' . EmailBrand::strong('PDF signé') . '.', 'success')
                : '')
            . EmailBrand::ctaButton($appUrl . '/patient/consultations', 'Voir mes consultations');

        $html = EmailBrand::layout(
            'Votre consultation est terminée',
            'Votre consultation avec le ' . $doctorName . ' est terminée. Ordonnance en pièce jointe.',
            $body,
            'Vous recevez cet email parce qu’une consultation vous concernant vient d’être clôturée sur MediSecours+.',
            $appUrl,
            $centre,
        );

        $prenomText = trim((string) ($patient->getPrenom() ?? ''));
        $nomText = trim((string) ($patient->getNom() ?? ''));
        $fullNameText = trim($prenomText . ' ' . $nomText) ?: 'vous';
        $text = "Bonjour {$fullNameText},\n\nVotre consultation avec le {$doctorName} est terminée.\n\n"
            . ($compteRendu !== '' ? "Compte rendu du médecin :\n{$compteRendu}\n\n" : '')
            . ($prescription !== null ? "Votre ordonnance est jointe à cet email.\n\n" : '')
            . "Voir mes consultations : {$appUrl}/patient/consultations\n\nMediSecours+ · support@medisecours.batirlepays.com";

        try {
            $email = (new Email())
                ->from(sprintf('%s <%s>', $this->senderName, $this->senderEmail))
                ->to($patientEmail)
                ->subject('Votre consultation MediSecours+ est terminée')
                ->html($html)
                ->text($text)
                ->priority(Email::PRIORITY_HIGH);

            if ($prescription) {
                $this->attachPrescriptionPdf($email, $prescription);
            }

            $this->mailer->send($email);
            $this->logger->info('Email de clôture envoyé.', ['consultation' => $consultation->getId(), 'email' => $patientEmail]);
        } catch (\Throwable $e) {
            $this->logger->error('Échec envoi email de clôture.', [
                'consultation' => $consultation->getId(),
                'message' => $e->getMessage(),
            ]);
            // L'appelant encaisse (processus métier non bloqué) ; la levée
            // permet aux appelants et aux tests de détecter l'échec.
            throw $e;
        }
    }

    private function attachPrescriptionPdf(Email $email, Prescription $prescription): void
    {
        $consultation = $prescription->getConsultation();
        $patient = $prescription->getPatient();
        $medecin = $prescription->getMedecin();

        $medicaments = [];
        foreach ($prescription->getMedicaments() as $item) {
            if (!$item instanceof \App\Entity\PrescriptionItem) {
                continue;
            }
            $medicaments[] = [
                'nom' => $item->getNom(),
                'posologie' => $item->getPosologie(),
                'duree' => $item->getDuree() ?? '',
            ];
        }

        $centre = $consultation?->getEtablissement() ?? ($medecin ? $this->findFirstAffiliatedCentre($medecin) : null);
        $medecinSignature = $medecin ? $this->signatureRepository->findOneActiveByUser($medecin) : null;
        $dirigeantSignature = $centre?->getDirigeant()
            ? $this->signatureRepository->findOneActiveByUser($centre->getDirigeant())
            : null;

        $logo = (string) ($centre?->getLogoUrl() ?? '');

        $data = [
            'patientPrenom' => $patient?->getPrenom() ?? '',
            'patientNom' => $patient?->getNom() ?? '',
            'patientAge' => null,
            'patientAdresse' => $patient?->getQuartier() ?? '-',
            'medecinPrenom' => $medecin?->getPrenom() ?? '',
            'medecinNom' => $medecin?->getNom() ?? '',
            'medecinId' => $medecin?->getId() ?? 0,
            'specialite' => $medecin?->getSpecialite() ?? 'Médecine générale',
            'telephone' => $medecin?->getTelephone() ?? '',
            'telephoneUrgences' => $medecin?->getTelephone() ?? '',
            'email' => $medecin?->getEmail() ?? '',
            'hopital' => $centre?->getNom() ?? 'MediSecours',
            'quartier' => $centre?->getQuartier() ?? ($medecin?->getQuartier() ?? ''),
            'diagnostic' => $prescription->getDiagnostic() ?? '',
            'medicaments' => $medicaments,
            'recommandations' => $prescription->getRecommandations() ?? '',
            'date' => (new \DateTimeImmutable())->format('d/m/Y'),
            'reference' => $prescription->getReference(),
            // Sceaux officiels (les images distantes sont embarquées en data-URI par le générateur).
            'etablissementNom' => $centre?->getNom() ?? '',
            'etablissementId' => $centre?->getId(),
            'etablissementType' => $centre?->getType(),
            'etablissementVille' => $centre?->getVille() ?? '',
            'etablissementRegion' => $centre?->getRegion(),
            'etablissementAdresse' => $centre?->getAdresse(),
            'etablissementQuartier' => $centre?->getQuartier(),
            'etablissementTelephone' => $centre?->getTelephone(),
            'etablissementEmail' => $centre?->getEmail(),
            'etablissementSiteWeb' => $centre?->getSiteWeb(),
            'etablissementRccm' => $centre?->getRccm(),
            'etablissementNiu' => $centre?->getNiu(),
            'etablissementAgrement' => $centre?->getAgrement(),
            'etablissementStatut' => $centre?->getStatut() === 'prive' ? 'Établissement privé' : 'Établissement public',
            'dirigeantNom' => $centre?->getDirigeantNom(),
            'dirigeantGrade' => $centre?->getDirigeantGrade(),
            'logoDataUri' => $logo !== '' ? $logo : null,
            'cachetDataUri' => $centre?->getCachetUrl(),
            'signatureMedecinDataUri' => $medecinSignature?->getImageData(),
            'signatureDirigeantDataUri' => $dirigeantSignature?->getImageData(),
            'signatureHash' => $medecinSignature ? substr($medecinSignature->getHashSha256(), 0, 12) : null,
        ];

        $pdfContent = $this->pdfGenerator->generatePrescriptionPdf($data);
        $email->attach($pdfContent, 'ordonnance.pdf', 'application/pdf');
    }

    private function findFirstAffiliatedCentre(\App\Entity\Medecin $medecin): ?\App\Entity\CentreDeSante
    {
        foreach ($this->affiliationRepository->findByMedecin($medecin) as $affiliation) {
            if ($affiliation->getStatut() === 'ACCEPTEE' && $affiliation->getEtablissement()) {
                return $affiliation->getEtablissement();
            }
        }

        return null;
    }
}
