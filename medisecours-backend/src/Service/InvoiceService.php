<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\CentreDeSante;
use App\Entity\PaymentTransaction;
use App\Entity\User;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\LoggerInterface;

/** Facture conforme OHADA, numérotée et cachetée. */
final class InvoiceService
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly PdfGeneratorService $pdf,
        private readonly LoggerInterface $logger,
    ) {
    }

    /** @return array{numero: string, pdf: string}|null */
    public function generate(PaymentTransaction $transaction): ?array
    {
        $consultation = $transaction->getConsultation();
        $centre = $consultation?->getEtablissement();
        $patient = $consultation?->getPatient();
        if (!$consultation || !$centre instanceof CentreDeSante || !$patient instanceof User) {
            return null;
        }
        if ($transaction->getNumeroFacture() !== null && $transaction->getFactureGenereeAt() !== null) {
            return ['numero' => $transaction->getNumeroFacture(), 'pdf' => ''];
        }

        $numero = $this->nextNumber($centre);
        $date = new \DateTimeImmutable();
        $designation = 'Consultation de télémédecine';
        if ($consultation->getSpecialite() !== null && $consultation->getSpecialite() !== '') {
            $designation .= ' · ' . $consultation->getSpecialite();
        }
        $detail = 'Séjour du ' . ($consultation->getDateDebut()?->format('d/m/Y H:i') ?? '')
            . ' · Référence consultation ' . $consultation->getId();

        $data = [
            'numero' => $numero,
            'date' => $date->format('d/m/Y'),
            'etablissementNom' => (string) ($centre->getNom() ?? ''),
            'etablissementAdresse' => $centre->getAdresse(),
            'etablissementQuartier' => $centre->getQuartier(),
            'etablissementVille' => $centre->getVille(),
            'etablissementRegion' => $centre->getRegion(),
            'etablissementPays' => 'Cameroun',
            'etablissementTelephone' => $centre->getTelephone(),
            'etablissementEmail' => $centre->getEmail(),
            // Alias attendus par l'en-tête du template PDF.
            'telephone' => $centre->getTelephone(),
            'email' => $centre->getEmail(),
            'etablissementSiteWeb' => $centre->getSiteWeb(),
            'etablissementStatut' => $centre->getStatut() === 'prive' ? 'Établissement privé' : 'Établissement public',
            'niu' => $centre->getNiu(),
            'rccm' => $centre->getRccm(),
            'agrement' => $centre->getAgrement(),
            'logoDataUri' => $centre->getLogoUrl(),
            'cachetDataUri' => $centre->getCachetUrl(),
            'clientNom' => trim(($patient->getPrenom() ?? '') . ' ' . ($patient->getNom() ?? '')),
            'clientTelephone' => $patient->getTelephone(),
            'clientEmail' => $patient->getEmail(),
            'clientNiu' => null,
            'clientAdresse' => $patient->getQuartier(),
            'lignes' => [[
                'designation' => $designation,
                'detail' => $detail,
                'quantite' => 1,
                'prixUnitaire' => $transaction->getMontant(),
                'montant' => $transaction->getMontant(),
            ]],
            'totalHt' => $transaction->getMontant(),
            'tvaLabel' => 'TVA (soins exonérés)',
            'tvaMontant' => 0,
            'totalTtc' => $transaction->getMontant(),
            'devise' => $transaction->getDevise(),
            'moyenPaiement' => match ($transaction->getProvider()) {
                PaymentTransaction::PROVIDER_MTN_MOMO => 'MTN Mobile Money',
                PaymentTransaction::PROVIDER_PAWAPAY => 'PawaPay Mobile Money',
                PaymentTransaction::PROVIDER_PAYSTACK => 'Paystack',
                default => 'Flutterwave',
            },
            'referencePaiement' => $transaction->getReference(),
            'datePaiement' => ($transaction->getValideeAt() ?? $date)->format('d/m/Y H:i'),
            'verificationUrl' => $this->verificationUrl($numero),
            'qrDataUri' => $this->qrDataUri($this->verificationUrl($numero)),
            'signataireNom' => trim((string) ($centre->getDirigeantNom() ?? 'Responsable de l’établissement')),
            'signataireFonction' => trim((string) ($centre->getDirigeantGrade() ?? 'Responsable de l’établissement')),
        ];

        try {
            $bytes = $this->pdf->generateInvoicePdf($data);
        } catch (\Throwable $e) {
            $this->logger->error('Facture OHADA impossible', ['error' => $e->getMessage()]);

            return null;
        }

        $transaction->setNumeroFacture($numero)->setFactureGenereeAt($date);
        $this->em->flush();

        return ['numero' => $numero, 'pdf' => $bytes];
    }

    private function verificationUrl(string $numero): string
    {
        $secret = (string) (getenv('APP_SECRET') ?: ($_ENV['APP_SECRET'] ?? ''));
        $token = hash_hmac('sha256', $numero, $secret !== '' ? $secret : 'medisecours-invoice');

        return 'https://medisecours.batirlepays.com/facture/verifier?numero='
            . rawurlencode($numero) . '&token=' . $token;
    }

    private function qrDataUri(string $url): string
    {
        try {
            // endroid/qr-code 5.x (PHP 8.3, image Docker) et 6.x (PHP 8.4 local)
            // n'ont pas la même API de Builder.
            $builderClass = \Endroid\QrCode\Builder\Builder::class;
            $writer = new \Endroid\QrCode\Writer\SvgWriter();
            if (method_exists($builderClass, 'create')) {
                $builder = $builderClass::create()
                    ->writer($writer)
                    ->data($url)
                    ->size(180)
                    ->margin(8);
            } else {
                $builder = new $builderClass(
                    writer: $writer,
                    data: $url,
                    size: 180,
                    margin: 8,
                );
            }
            $svg = $builder->build()->getString();

            return 'data:image/svg+xml;base64,' . base64_encode($svg);
        } catch (\Throwable $e) {
            $this->logger->error('qr_invoice_failed', ['error' => $e->getMessage()]);

            return '';
        }
    }

    private function nextNumber(CentreDeSante $centre): string
    {
        $year = date('Y');
        $prefix = 'FACT-' . $year . '-';
        $count = (int) $this->em->createQueryBuilder()
            ->select('COUNT(t.id)')
            ->from(PaymentTransaction::class, 't')
            ->join('t.consultation', 'c')
            ->where('c.etablissement = :centre')
            ->andWhere('t.numeroFacture LIKE :prefix')
            ->setParameter('centre', $centre)
            ->setParameter('prefix', $prefix . '%')
            ->getQuery()
            ->getSingleScalarResult();

        return $prefix . str_pad((string) ($count + 1), 5, '0', STR_PAD_LEFT);
    }
}
