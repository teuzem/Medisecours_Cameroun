<?php

declare(strict_types=1);

namespace App\Service;

use Dompdf\Dompdf;
use Dompdf\Options;
use Symfony\Contracts\HttpClient\HttpClientInterface;
use Twig\Environment;

/**
 * Génération serveur des documents officiels (Dompdf, HTML → PDF A4).
 *
 * Trois familles de documents :
 *  - l'ordonnance (envoyée en pièce jointe de l'email de clôture) ;
 *  - les actes officiels émis au dossier (certificat médical, arrêt de
 *    travail, attestation, compte rendu, ordonnance interne) ;
 *  - le reçu de paiement de la pharmacie (facture en caisse).
 *
 * Tous les documents partagent le papier à en-tête `_document/letterhead.html.twig`.
 */
class PdfGeneratorService
{
    /** Cache mémoire des images résolues pendant la requête. */
    private static array $imageCache = [];

    public function __construct(
        private readonly Environment $twig,
        private readonly HttpClientInterface $httpClient,
    ) {
    }

    public function generatePrescriptionPdf(array $data): string
    {
        $options = $this->options();

        $dompdf = new Dompdf($options);
        $html = $this->twig->render('prescription/pdf.html.twig', $this->withDefaults($data));
        $dompdf->loadHtml($html);
        $dompdf->setPaper('A4', 'portrait');
        $dompdf->render();

        return $dompdf->output();
    }

    /**
     * PDF officiel d'un reçu de paiement pharmacie (facture en caisse).
     * Papier à en-tête de l'établissement ; montant arrêté, règlement,
     * cachet + pharmacien.
     */
    public function generateRecuPdf(array $data): string
    {
        $options = $this->options();

        $dompdf = new Dompdf($options);
        $html = $this->twig->render('recu/pdf.html.twig', $this->withDefaults($data));
        $dompdf->loadHtml($html);
        $dompdf->setPaper('A4', 'portrait');
        $dompdf->render();

        return $dompdf->output();
    }

    /**
     * PDF officiel d'un document personnel (certificat, attestation, compte
     * rendu...) : papier à en-tête de l'établissement, cachet apposé et
     * identité du signataire avec empreinte SHA-256.
     */
    public function generateActePdf(array $data): string
    {
        $options = $this->options();

        $dompdf = new Dompdf($options);
        $html = $this->twig->render('acte/pdf.html.twig', $this->withDefaults($data));
        $dompdf->loadHtml($html);
        $dompdf->setPaper('A4', 'portrait');
        $dompdf->render();

        return $dompdf->output();
    }

    /**
     * Bulletin de sortie signé : même papier à en-tête officiel que les actes,
     * avec le cachet de l'établissement et la signature du responsable.
     *
     * @param array<string, mixed> $data
     */
    public function generateDischargePdf(array $data): string
    {
        $data['kind'] = 'COMPTE_RENDU';
        $data['titre'] = 'BULLETIN DE SORTIE';
        $data['docKindLabel'] = 'Bulletin de sortie';
        $data['signatureHash'] = $data['signatureHash'] ?? hash('sha256', (string) ($data['reference'] ?? ''));

        $options = $this->options();
        $dompdf = new Dompdf($options);
        $dompdf->loadHtml($this->twig->render('acte/pdf.html.twig', $this->withDefaults($data)));
        $dompdf->setPaper('A4', 'portrait');
        $dompdf->render();

        return $dompdf->output();
    }

    /** Facture officielle avec mentions OHADA, cachet et signature du manager. */
    public function generateInvoicePdf(array $data): string
    {
        $options = $this->options();
        $dompdf = new Dompdf($options);
        $dompdf->loadHtml($this->twig->render('facture/pdf.html.twig', $this->withDefaults($data)));
        $dompdf->setPaper('A4', 'portrait');
        $dompdf->render();

        return $dompdf->output();
    }

    private function options(): Options
    {
        $options = new Options();
        $options->set('defaultFont', 'Helvetica');
        $options->set('isHtml5ParserEnabled', true);
        // Les images distantes sont embarquées en data-URIs avant le rendu :
        // la génération reste déterministe et hors-ligne.
        $options->set('isRemoteEnabled', false);

        return $options;
    }

    /** Libellés FR des types d'établissement (miroir de visitor.carte.type.*). */
    private const TYPE_LABELS = [
        'hopital_general' => 'Hôpital général',
        'hopital_central' => 'Hôpital central',
        'hopital_regional' => 'Hôpital régional',
        'hopital_de_district' => 'Hôpital de district',
        'hopital' => 'Hôpital',
        'chu' => 'Centre hospitalier universitaire',
        'cma' => 'Centre médical d’arrondissement',
        'dispensaire' => 'Dispensaire',
        'csi' => 'Centre de santé intégré',
        'clinique_privee' => 'Clinique privée',
        'polyclinique' => 'Polyclinique',
        'cabinet_medical' => 'Cabinet médical',
        'centre_de_sante' => 'Centre de santé',
        'pharmacie' => 'Pharmacie',
        'laboratoire' => 'Laboratoire d’analyses',
        'centre_specialise' => 'Centre spécialisé',
    ];

    /**
     * Applique les valeurs par défaut partagées par les deux gabarits :
     * initiales (monogramme), type lisible, images embarquées en data-URIs.
     */
    private function withDefaults(array $data): array
    {
        $etablissementNom = trim((string) ($data['etablissementNom'] ?? ''));
        if (!isset($data['monogram'])) {
            $data['monogram'] = self::initials($etablissementNom !== '' ? $etablissementNom : 'MediSecours');
        }
        if (!isset($data['etablissementTypeLabel'])) {
            $type = (string) ($data['etablissementType'] ?? '');
            $data['etablissementTypeLabel'] = self::TYPE_LABELS[$type] ?? 'Établissement de santé';
        }
        // L'application vise le Cameroun (MINSANTE, EPI) : le pays par défaut
        // peut toujours être surchargé par l'appelant.
        if (!isset($data['etablissementPays'])) {
            $data['etablissementPays'] = 'Cameroun';
        }
        // Les logos/cachets hébergés en http(s) sont embarqués en data-URI
        // pour que Dompdf les rende réellement.
        foreach (['logoDataUri' => 'etablissementLogo', 'cachetDataUri' => 'etablissementCachet', 'signatureMedecinDataUri' => 'signatureMedecin', 'signatureDirigeantDataUri' => 'signatureDirigeant'] as $var => $label) {
            $candidate = $data[$var] ?? null;
            if (is_string($candidate) && $candidate !== '') {
                $data[$var] = $this->resolveImageDataUri($candidate);
            }
        }

        return $data;
    }

    /** Initiales à deux ou trois lettres pour le monogramme. */
    public static function initials(string $name): string
    {
        $words = preg_split('/[\s\-\']+/u', trim($name)) ?: [];
        $letters = '';
        foreach ($words as $word) {
            $word = trim($word);
            if ($word === '') {
                continue;
            }
            $letters .= mb_strtoupper(mb_substr($word, 0, 1));
            if (mb_strlen($letters) >= 2) {
                break;
            }
        }

        return $letters !== '' ? $letters : 'MS';
    }

    /**
     * Résout une URL d'image en data-URI embarqué.
     * Les erreurs réseau ou formats non image renvoient null (le gabarit
     * affiche alors le monogramme), jamais un PDF cassé.
     */
    private function resolveImageDataUri(string $source): ?string
    {
        if (str_starts_with($source, 'data:image/')) {
            return $source;
        }
        if (!preg_match('#^https?://#i', $source)) {
            // Chemin local éventuel : lecture directe si le fichier existe.
            $local = str_starts_with($source, '/') ? substr($source, 1) : $source;
            if (is_file($local) && is_readable($local)) {
                return $this->fileToDataUri($local);
            }

            return null;
        }

        $cacheKey = hash('sha256', $source);
        if (array_key_exists($cacheKey, self::$imageCache)) {
            return self::$imageCache[$cacheKey];
        }

        $resolved = null;
        try {
            $response = $this->httpClient->request('GET', $source, [
                'timeout' => 4,
                'max_redirects' => 2,
                'headers' => ['Accept' => 'image/*'],
            ]);
            $status = $response->getStatusCode();
            $contentType = strtolower((string) ($response->getHeaders(false)['content-type'][0] ?? ''));
            if ($status === 200 && str_starts_with($contentType, 'image/')) {
                $body = $response->getContent();
                if ($body !== '' && strlen($body) <= 4 * 1024 * 1024) {
                    $resolved = 'data:' . explode(';', $contentType)[0] . ';base64,' . base64_encode($body);
                }
            }
        } catch (\Throwable) {
            $resolved = null;
        }

        self::$imageCache[$cacheKey] = $resolved;

        return $resolved;
    }

    private function fileToDataUri(string $path): ?string
    {
        $mime = @mime_content_type($path) ?: 'image/png';
        if (!str_starts_with((string) $mime, 'image/')) {
            return null;
        }
        $contents = @file_get_contents($path);
        if ($contents === false || strlen($contents) > 4 * 1024 * 1024) {
            return null;
        }

        return 'data:' . $mime . ';base64,' . base64_encode($contents);
    }
}
