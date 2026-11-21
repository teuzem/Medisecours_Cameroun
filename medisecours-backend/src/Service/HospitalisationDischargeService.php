<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\CentreDeSante;
use App\Entity\Hospitalisation;
use App\Entity\User;
use App\Service\Mailer\EmailBrand;
use App\Service\Mailer\Greeting;
use App\Service\Mailer\MailEnabled;
use App\Service\Mailer\OfficialSignatureFactory;
use Psr\Log\LoggerInterface;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mime\Email;

/**
 * Sortie signée : bulletin cacheté en pièce jointe, email au patient et
 * notification sur ses appareils. Chaque canal est indépendant : un échec
 * n'annule ni la sortie, ni les autres canaux.
 */
final class HospitalisationDischargeService
{
    public function __construct(
        private readonly MailerInterface $mailer,
        private readonly LoggerInterface $logger,
        private readonly PdfGeneratorService $pdf,
        private readonly OfficialSignatureFactory $signatures,
        private readonly NotificationService $notifications,
        private readonly string $appUrl,
        private readonly string $senderEmail,
        private readonly string $senderName,
        private readonly string $mailEnabledFlag = '',
        private readonly string $brevoApiKey = '',
        private readonly string $resendApiKey = '',
    ) {
    }

    /**
     * @return array{mail: bool, push: bool, pdf: bool, pdfError?: string}
     */
    public function send(Hospitalisation $hospitalisation, ?User $signataire = null): array
    {
        $result = ['mail' => false, 'push' => false, 'pdf' => false];
        $patient = $hospitalisation->getPatient();
        $centre = $hospitalisation->getCentre();
        if (!$patient instanceof User || !$centre instanceof CentreDeSante || !$patient->getEmail()) {
            return $result;
        }

        $appUrl = rtrim($this->appUrl, '/');
        $bulletin = $hospitalisation->getBulletinNumero() ?? $hospitalisation->getNumero();
        $sortieLe = ($hospitalisation->getDateSortieReelle() ?? new \DateTimeImmutable())->format('d/m/Y à H:i');
        $entreeLe = $hospitalisation->getDateAdmission()->format('d/m/Y à H:i');
        $nomPatient = trim(($patient->getPrenom() ?? '') . ' ' . ($patient->getNom() ?? ''));
        $nomSignataire = trim((string) ($hospitalisation->getSignataireNom() ?? ''));
        $fonctionSignataire = trim((string) ($hospitalisation->getSignataireFonction() ?? 'Responsable de service'));

        $pdfData = [
            'etablissementNom' => (string) ($centre->getNom() ?? ''),
            'etablissementType' => $centre->getType(),
            'etablissementAdresse' => $centre->getAdresse(),
            'etablissementQuartier' => $centre->getQuartier(),
            'etablissementVille' => $centre->getVille(),
            'etablissementRegion' => $centre->getRegion(),
            'etablissementTelephone' => $centre->getTelephone(),
            'etablissementEmail' => $centre->getEmail(),
            'etablissementSiteWeb' => $centre->getSiteWeb(),
            'etablissementRccm' => $centre->getRccm(),
            'etablissementNiu' => $centre->getNiu(),
            'etablissementAgrement' => $centre->getAgrement(),
            'etablissementStatut' => $centre->getStatut() === 'prive' ? 'Établissement privé' : 'Établissement public',
            'dirigeantNom' => $centre->getDirigeantNom(),
            'dirigeantGrade' => $centre->getDirigeantGrade(),
            'logoDataUri' => $centre->getLogoUrl(),
            'cachetDataUri' => $centre->getCachetUrl(),
            'patientPrenom' => (string) ($patient->getPrenom() ?? ''),
            'patientNom' => (string) ($patient->getNom() ?? ''),
            'reference' => $bulletin,
            'date' => $sortieLe,
            'signatairePrenom' => '',
            'signataireNom' => $nomSignataire !== '' ? $nomSignataire : ($centre->getDirigeantNom() ?? ''),
            'signataireFonction' => $fonctionSignataire,
            'contenu' => $this->dischargeContent($hospitalisation, $entreeLe, $sortieLe, $bulletin),
        ];

        try {
            $pdfBytes = $this->pdf->generateDischargePdf($pdfData);
            $result['pdf'] = $pdfBytes !== '';
        } catch (\Throwable $e) {
            $this->logger->error('Bulletin de sortie PDF impossible', ['error' => $e->getMessage()]);
            $result['pdfError'] = $e->getMessage();
        }

        if (MailEnabled::isEnabled($this->mailEnabledFlag, $this->brevoApiKey, $this->resendApiKey)) {
            try {
                $html = EmailBrand::layout(
                    'Votre bulletin de sortie',
                    'Votre séjour est terminé. Votre bulletin de sortie est joint à ce message.',
                    '<p style="margin:0 0 12px 0;font-size:16px;color:' . EmailBrand::NAVY . '">' . Greeting::html($patient) . '</p>'
                    . '<p style="margin:0 0 12px 0">Votre sortie a été signée le <strong>' . EmailBrand::escape($sortieLe) . '</strong>. Le bulletin de sortie porte le cachet officiel de l’établissement et se trouve en pièce jointe.</p>'
                    . EmailBrand::callout(
                        'Séjour du <strong>' . EmailBrand::escape($entreeLe) . '</strong> au <strong>' . EmailBrand::escape($sortieLe) . '</strong><br>'
                        . 'Référence : <strong>' . EmailBrand::escape($bulletin) . '</strong><br>'
                        . 'Établissement : <strong>' . EmailBrand::escape((string) ($centre->getNom() ?? '')) . '</strong>'
                    )
                    . '<p style="margin:0 0 12px 0">Conservez ce document. Il peut être demandé par un médecin, une mutuelle ou une administration.</p>'
                    . EmailBrand::ctaButton($appUrl . '/patient/dossier', 'Ouvrir mon dossier'),
                    'Vous recevez cet email parce que votre sortie d’hospitalisation vient d’être signée.',
                    $appUrl,
                    $centre,
                    $this->officialSignature($centre, $signataire, $bulletin, $sortieLe),
                );

                $email = (new Email())
                    ->from($this->senderEmail . ' <' . $this->senderEmail . '>')
                    ->to((string) $patient->getEmail())
                    ->subject('Votre bulletin de sortie')
                    ->html($html)
                    ->text($this->plainText($nomPatient, $bulletin, $entreeLe, $sortieLe, (string) ($centre->getNom() ?? ''), $appUrl));

                if ($result['pdf']) {
                    $email->attach($pdfBytes, 'bulletin-de-sortie-' . preg_replace('/[^A-Za-z0-9_-]/', '', $bulletin) . '.pdf', 'application/pdf');
                }
                $this->mailer->send($email);
                $result['mail'] = true;
            } catch (\Throwable $e) {
                $this->logger->error('Email de sortie impossible', ['error' => $e->getMessage()]);
            }
        }

        try {
            $this->notifications->create(
                $patient,
                'hospitalisation_sortie',
                'Votre sortie est signée',
                'Votre bulletin de sortie est disponible dans votre dossier.',
                '/patient/dossier',
                ['tag' => 'sortie-' . $hospitalisation->getId(), 'url' => '/patient/dossier', 'requireInteraction' => false],
            );
            $result['push'] = true;
        } catch (\Throwable $e) {
            $this->logger->error('Notification de sortie impossible', ['error' => $e->getMessage()]);
        }

        $hospitalisation->setMailEnvoye($result['mail']);
        $hospitalisation->setPushEnvoye($result['push']);

        return $result;
    }

    /** @return array<string, ?string>|null */
    private function officialSignature(CentreDeSante $centre, ?User $signataire, string $bulletin, string $date): ?array
    {
        $official = $this->signatures->forEstablishment($centre, $signataire, $bulletin);
        if ($official === null) {
            return null;
        }
        $official['referenceDate'] = $date;

        return $official;
    }

    private function dischargeContent(Hospitalisation $h, string $entree, string $sortie, string $bulletin): string
    {
        $escape = static fn (?string $value): string => htmlspecialchars((string) $value, ENT_QUOTES, 'UTF-8');
        $rows = [
            'Numéro de séjour' => $h->getNumero(),
            'Bulletin de sortie' => $bulletin,
            'Entrée' => $entree,
            'Sortie' => $sortie,
            'Service' => $h->getService()?->getNom(),
            'Chambre' => $h->getRoom()?->getNumero(),
            'Lit' => $h->getBed()?->getNumero(),
            'Mode d’entrée' => HospitalisationService::MODES_LABELS[$h->getModeEntree()] ?? $h->getModeEntree(),
            'Motif de sortie' => $h->getTypeSortie() !== null
                ? (HospitalisationService::SORTIES_LABELS[$h->getTypeSortie()] ?? $h->getTypeSortie())
                : null,
            'Destination' => $h->getDestination(),
            'Médecin référent' => $h->getMedecinTraitant() !== null
                ? trim($h->getMedecinTraitant()->getPrenom() . ' ' . $h->getMedecinTraitant()->getNom())
                : $h->getSignataireNom(),
            'Garde-malade' => $h->isGardeMaladePresent() ? ($h->getGardeMaladeNom() ?? 'Présent') : 'Non',
            'Journées facturées' => (string) $h->getJournees(),
            'Avance versée' => number_format($h->getAvance(), 0, ',', ' ') . ' ' . $h->getDevise(),
            'Solde' => number_format($h->getSolde(), 0, ',', ' ') . ' ' . $h->getDevise(),
        ];

        $html = '<table style="width:100%;border-collapse:collapse">';
        foreach ($rows as $label => $value) {
            if ($value === null || $value === '') {
                continue;
            }
            $html .= '<tr><td style="padding:5px 8px;border-bottom:1px solid #E3E8EF;color:#6B7280;width:38%">'
                . $escape($label) . '</td><td style="padding:5px 8px;border-bottom:1px solid #E3E8EF;font-weight:bold">'
                . $escape($value) . '</td></tr>';
        }
        $html .= '</table>';

        if ($h->getDiagnosticPrincipal()) {
            $html .= '<p style="margin-top:12px"><strong>Diagnostic principal :</strong> ' . $escape($h->getDiagnosticPrincipal()) . '</p>';
        }
        if ($h->getCompteRenduSortie()) {
            $html .= '<p style="margin-top:10px"><strong>Compte rendu :</strong></p><div>' . nl2br($escape($h->getCompteRenduSortie())) . '</div>';
        }
        if ($h->getOrdonnanceSortie()) {
            $html .= '<p style="margin-top:10px"><strong>Ordonnance de sortie :</strong></p><div>' . nl2br($escape($h->getOrdonnanceSortie())) . '</div>';
        }

        return $html;
    }

    private function plainText(string $nomPatient, string $bulletin, string $entree, string $sortie, string $etablissement, string $appUrl): string
    {
        return "Bonjour " . $nomPatient . ",\n\n"
            . "Votre sortie a été signée le " . $sortie . ".\n"
            . "Séjour du " . $entree . " au " . $sortie . ".\n"
            . "Référence : " . $bulletin . "\n"
            . "Établissement : " . $etablissement . "\n\n"
            . "Le bulletin de sortie cacheté est joint à cet email.\n"
            . $appUrl . "/patient/dossier\n\n"
            . "MediSecours+";
    }
}
