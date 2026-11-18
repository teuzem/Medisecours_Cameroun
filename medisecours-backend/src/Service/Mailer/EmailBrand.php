<?php

declare(strict_types=1);

namespace App\Service\Mailer;

/**
 * Briques visuelles communes à tous les emails MediSecours+.
 *
 * Identité : en-tête avec le logo officiel MediSecours+. Les emails envoyés
 * au nom d'un établissement portent aussi le logo de l'établissement en face
 * (droite) et son identité juridique complète en pied de page. Les emails
 * les plus officiels (validation de personnel, affiliation, documents
 * officiels) affichent en bas à droite le cachet officiel et la signature du
 * responsable avant le pied de page.
 *
 * Règles d'écriture : français courant, phrases courtes, vouvoiement,
 * dates et informations importantes en gras, rien de superflu.
 */
final class EmailBrand
{
    public const NAVY = '#0F2C52';
    public const NAVY_DARK = '#0B1A33';
    public const EMERALD = '#14735A';
    public const TEXT = '#33415C';
    public const MUTED = '#6B7280';
    public const BG = '#F4F2EE';
    public const CARD = '#FFFFFF';
    public const BORDER = '#E7E3D8';
    public const PANEL = '#F5F7FA';
    public const PANEL_BORDER = '#E3E8EF';
    public const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
    public const MONO = "'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace";
    public const SUPPORT_EMAIL = 'support@medisecours.batirlepays.com';
    public const SITE_URL = 'https://medisecours.batirlepays.com';

    public static function escape(string $value): string
    {
        return htmlspecialchars($value, ENT_QUOTES, 'UTF-8');
    }

    /** Met en évidence une information importante (nom, date, délai, adresse...). */
    public static function strong(string $html): string
    {
        return '<strong style="color:' . self::NAVY . ';font-weight:700">' . $html . '</strong>';
    }

    /** Bouton principal bleu nuit. */
    public static function ctaButton(string $url, string $label): string
    {
        $safeUrl = self::escape($url);
        $safeLabel = self::escape($label);

        return '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px auto 6px auto"><tr><td style="border-radius:10px;background:' . self::NAVY . '">'
            . '<a href="' . $safeUrl . '" style="display:inline-block;padding:13px 30px;font-family:' . self::FONT . ';font-size:15px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:10px">' . $safeLabel . '</a>'
            . '</td></tr></table>';
    }

    /** Repli "lien brut" sous le bouton, pour les clients qui bloquent les boutons. */
    public static function rawLinkFallback(string $url): string
    {
        $safeUrl = self::escape($url);

        return '<p style="margin:10px 0 0 0;font-family:' . self::FONT . ';font-size:12px;color:' . self::MUTED . ';line-height:1.5;text-align:center">Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :<br>'
            . '<span style="display:inline-block;margin-top:6px;padding:7px 12px;background:' . self::PANEL . ';border:1px solid ' . self::PANEL_BORDER . ';border-radius:6px;font-family:' . self::MONO . ';font-size:11px;color:' . self::NAVY . ';word-break:break-all">' . $safeUrl . '</span></p>';
    }

    /** Code à usage unique (connexion, vérification), centré et mis en évidence. */
    public static function codePanel(string $code): string
    {
        $safeCode = self::escape($code);

        return '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:20px 0;width:100%"><tr><td align="center" style="background:' . self::PANEL . ';border:1px solid ' . self::PANEL_BORDER . ';border-radius:12px;padding:22px 12px">'
            . '<span style="font-family:' . self::MONO . ';font-size:30px;font-weight:800;letter-spacing:10px;color:' . self::NAVY . '">' . $safeCode . '</span>'
            . '</td></tr></table>';
    }

    /** Encart discret pour les messages utiles. */
    public static function callout(string $innerHtml, string $tone = 'info'): string
    {
        $styles = match ($tone) {
            'warning' => ['background:#FDF0EC', 'border-left:3px solid #B42318', 'color:#7A271A'],
            'success' => ['background:#EDF7F3', 'border-left:3px solid ' . self::EMERALD, 'color:#123B2F'],
            default => ['background:#EEF2F7', 'border-left:3px solid ' . self::NAVY, 'color:' . self::TEXT],
        };

        return '<div style="margin:16px 0;padding:12px 16px;' . $styles[0] . ';' . $styles[1] . ';border-radius:6px;font-family:' . self::FONT . ';font-size:13px;line-height:1.6;color:' . $styles[2] . '">' . $innerHtml . '</div>';
    }

    /**
     * Squelette complet d'un email MediSecours+.
     *
     * @param string $title        Objet visible dans l'onglet (balise <title>)
     * @param string $preheader    Texte de prévisualisation (invisible, affiché par la messagerie)
     * @param string $bodyHtml     Corps du message
     * @param string $footerReason Raison factuelle de l'envoi, affichée en pied de page
     * @param string $assetBaseUrl URL publique de la plateforme (pour les images du logo)
     * @param \App\Entity\CentreDeSante|null $establishment Établissement au nom duquel l'email est envoyé (double logo + identité juridique)
     * @param array{cachetUrl: ?string, signatureUrl: ?string, signataireNom: ?string, signataireGrade: ?string, reference: ?string, referenceDate: ?string}|null $officialSignature Bloc cachet/signature officiels (bas droit, avant le pied de page)
     */
    public static function layout(
        string $title,
        string $preheader,
        string $bodyHtml,
        string $footerReason,
        string $assetBaseUrl = '',
        ?\App\Entity\CentreDeSante $establishment = null,
        ?array $officialSignature = null,
    ): string {
        $safeTitle = self::escape($title);
        $safePreheader = self::escape($preheader);
        $safeReason = self::escape($footerReason);
        $safeSupport = self::escape(self::SUPPORT_EMAIL);
        $assetBase = rtrim($assetBaseUrl !== '' ? $assetBaseUrl : self::SITE_URL, '/');
        $darkLogo = self::escape($assetBase . '/brand/medisecours-logo.png?v=3');
        $lightLogo = self::escape($assetBase . '/brand/medisecours-logo-dark.png?v=3');
        $year = date('Y');

        $headerHtml = $establishment !== null
            ? self::establishmentHeader($lightLogo, $establishment, $assetBase)
            : '<td style="background:' . self::NAVY_DARK . ';padding:24px 20px;text-align:center">'
                . '<img src="' . $lightLogo . '" alt="MediSecours+" width="230" height="81" style="display:inline-block;width:230px;max-width:70%;height:auto;border:0;outline:none;text-decoration:none">'
                . '</td>';

        $signatureHtml = $officialSignature !== null
            ? self::officialSignatureBlock($officialSignature)
            : '';

        $footerHtml = $establishment !== null
            ? self::establishmentFooter($safeReason, $establishment, $darkLogo, $assetBase, $year)
            : '<td style="border-top:1px solid #ECE9E0;padding:24px 28px;text-align:center;font-family:' . self::FONT . ';font-size:12px;line-height:1.7;color:' . self::MUTED . '">'
                . '<img src="' . $darkLogo . '" alt="MediSecours+" width="145" height="51" style="display:inline-block;width:145px;max-width:60%;height:auto;border:0;outline:none;text-decoration:none">'
                . '<p style="margin:12px 0 6px 0;font-size:12.5px;color:' . self::TEXT . '"><strong style="color:' . self::NAVY . '">MediSecours+</strong> · Plateforme médicale d\'urgence · Cameroun</p>'
                . '<p style="margin:0 0 8px 0">' . $safeReason . '</p>'
                . '<p style="margin:0">Une question ? Écrivez-nous : <a href="mailto:' . $safeSupport . '" style="color:' . self::NAVY . ';text-decoration:none">' . $safeSupport . '</a> · <a href="https://medisecours.batirlepays.com" style="color:' . self::NAVY . ';text-decoration:none">medisecours.batirlepays.com</a></p>'
                . '<p style="margin:10px 0 0 0;font-size:11px;color:#9AA3AE">© ' . $year . ' MediSecours+. Tous droits réservés.</p>'
                . '</td>';

        return '<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta name="color-scheme" content="light"><title>' . $safeTitle . '</title></head>
<body style="margin:0;padding:0;background:' . self::BG . '">
<span style="display:none;font-size:1px;color:' . self::BG . ';line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden">' . $safePreheader . '</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:' . self::BG . ';padding:28px 12px">
<tr><td align="center">
  <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:' . self::CARD . ';border:1px solid ' . self::BORDER . ';border-radius:14px;overflow:hidden">
    <tr>' . $headerHtml . '</tr>
    <tr>
      <td style="padding:28px;font-family:' . self::FONT . ';font-size:14.5px;line-height:1.65;color:' . self::TEXT . '">
        ' . $bodyHtml . '
      </td>
    </tr>
    ' . $signatureHtml . '
    <tr>' . $footerHtml . '</tr>
  </table>
</td></tr></table>
</body></html>';
    }

    /** En-tête double logo : MediSecours+ à gauche, l'établissement à droite. */
    private static function establishmentHeader(string $lightLogo, \App\Entity\CentreDeSante $establishment, string $assetBase): string
    {
        $etablissementName = trim((string) ($establishment->getNom() ?? ''));
        $etablissementLogo = self::establishmentLogoUrl($establishment, $assetBase);

        if ($etablissementLogo === null) {
            return '<td style="background:' . self::NAVY_DARK . ';padding:20px 24px;text-align:center">'
                . '<img src="' . $lightLogo . '" alt="MediSecours+" width="210" height="74" style="display:inline-block;width:210px;max-width:68%;height:auto;border:0;outline:none;text-decoration:none">'
                . '</td>';
        }

        return '<td style="background:' . self::NAVY_DARK . ';padding:18px 24px">'
            . '<table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr>'
            . '<td style="vertical-align:middle;text-align:left;width:50%">'
            . '<img src="' . $lightLogo . '" alt="MediSecours+" width="140" height="49" style="display:inline-block;width:140px;max-width:100%;height:auto;border:0;outline:none;text-decoration:none">'
            . '</td>'
            . '<td style="vertical-align:middle;text-align:center;width:1px;padding:0 12px;border-left:1px solid rgba(255,255,255,0.22)">'
            . '<span style="display:inline-block;width:1px">&nbsp;</span>'
            . '</td>'
            . '<td style="vertical-align:middle;text-align:right;width:50%">'
            . '<img src="' . self::escape($etablissementLogo) . '" alt="' . self::escape($etablissementName) . '" width="140" height="49" style="display:inline-block;width:140px;max-width:100%;height:auto;border:0;outline:none;text-decoration:none">'
            . '</td>'
            . '</tr></table>'
            . '</td>';
    }

    /** URL publique du logo de l'établissement (téléversé ou URL HTTPS externe). */
    private static function establishmentLogoUrl(\App\Entity\CentreDeSante $establishment, string $assetBase): ?string
    {
        $logo = trim((string) ($establishment->getLogoUrl() ?? ''));
        if ($logo === '') {
            return null;
        }
        if (str_starts_with($logo, 'http://') || str_starts_with($logo, 'https://')) {
            return $logo;
        }

        return rtrim($assetBase, '/') . '/' . ltrim($logo, '/');
    }

    /** Pied de page avec l'identité juridique et institutionnelle de l'établissement. */
    private static function establishmentFooter(string $safeReason, \App\Entity\CentreDeSante $establishment, string $darkLogo, string $assetBase, string $year): string
    {
        $nom = trim((string) ($establishment->getNom() ?? ''));
        $adresse = trim((string) ($establishment->getAdresse() ?? ''));
        $quartier = trim((string) ($establishment->getQuartier() ?? ''));
        $ville = trim((string) ($establishment->getVille() ?? ''));
        $region = trim((string) ($establishment->getRegion() ?? ''));
        $telephone = trim((string) ($establishment->getTelephone() ?? ''));
        $email = trim((string) ($establishment->getEmail() ?? ''));
        $siteWeb = trim((string) ($establishment->getSiteWeb() ?? ''));
        $rccm = trim((string) ($establishment->getRccm() ?? ''));
        $niu = trim((string) ($establishment->getNiu() ?? ''));
        $agrement = trim((string) ($establishment->getAgrement() ?? ''));
        $dirigeantNom = trim((string) ($establishment->getDirigeantNom() ?? ''));
        $dirigeantGrade = trim((string) ($establishment->getDirigeantGrade() ?? ''));
        $statut = $establishment->getStatut() === 'prive' ? 'Établissement privé' : 'Établissement public';

        $adresseLigne = implode(', ', array_filter([$adresse, $quartier, $ville, $region], static fn (string $part) => $part !== ''));
        $identiteBits = array_filter([
            $rccm !== '' ? 'RCCM ' . $rccm : null,
            $niu !== '' ? 'NIU ' . $niu : null,
            $agrement !== '' ? 'Agrément ' . $agrement : null,
        ]);
        $identite = implode(' · ', $identiteBits);
        $contactBits = array_filter([
            $telephone !== '' ? 'Tél. ' . $telephone : null,
            $email !== '' ? $email : null,
            $siteWeb !== '' ? $siteWeb : null,
        ]);
        $contact = implode(' · ', $contactBits);
        $dirigeant = $dirigeantNom !== '' ? trim($dirigeantGrade . ' ' . $dirigeantNom) : '';

        $etabLogo = self::establishmentLogoUrl($establishment, $assetBase);

        $html = '<td style="border-top:1px solid #ECE9E0;padding:22px 28px;text-align:center;font-family:' . self::FONT . ';font-size:11.5px;line-height:1.7;color:' . self::MUTED . '">';
        $html .= '<table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr>';
        $html .= '<td style="vertical-align:middle;text-align:left;width:50%">'
            . '<img src="' . $darkLogo . '" alt="MediSecours+" width="110" height="39" style="display:inline-block;width:110px;max-width:100%;height:auto;border:0;outline:none;text-decoration:none">'
            . '</td>';
        $html .= '<td style="vertical-align:middle;text-align:right;width:50%">';
        if ($etabLogo !== null) {
            $html .= '<img src="' . self::escape($etabLogo) . '" alt="' . self::escape($nom) . '" width="110" height="39" style="display:inline-block;width:110px;max-width:100%;height:auto;border:0;outline:none;text-decoration:none">';
        }
        $html .= '</td>';
        $html .= '</tr></table>';
        $html .= '<p style="margin:12px 0 2px 0;font-size:12.5px;color:' . self::NAVY . '"><strong>' . self::escape($nom) . '</strong></p>';
        $html .= '<p style="margin:0 0 8px 0;font-size:11px;color:' . self::MUTED . '">' . self::escape($statut) . ($dirigeant !== '' ? ' · Dirigé par ' . self::escape($dirigeant) : '') . '</p>';
        if ($adresseLigne !== '') {
            $html .= '<p style="margin:0 0 4px 0">' . self::escape($adresseLigne) . '</p>';
        }
        if ($identite !== '') {
            $html .= '<p style="margin:0 0 4px 0">' . self::escape($identite) . '</p>';
        }
        if ($contact !== '') {
            $html .= '<p style="margin:0 0 10px 0">' . self::escape($contact) . '</p>';
        }
        $html .= '<p style="margin:0 0 8px 0">' . $safeReason . '</p>';
        $html .= '<p style="margin:0;font-size:10.5px;color:#9AA3AE">© ' . $year . ' ' . self::escape($nom) . ' · Plateforme propulsée par <a href="https://medisecours.batirlepays.com" style="color:' . self::NAVY . ';text-decoration:none">MediSecours+</a>. Tous droits réservés.</p>';
        $html .= '</td>';

        return $html;
    }

    /** Bloc cachet + signature officiels, en bas à droite avant le pied de page. */
    private static function officialSignatureBlock(array $official): string
    {
        $cachetUrl = isset($official['cachetUrl']) && is_string($official['cachetUrl']) ? self::escape($official['cachetUrl']) : null;
        $signatureUrl = isset($official['signatureUrl']) && is_string($official['signatureUrl']) ? self::escape($official['signatureUrl']) : null;
        $signataireNom = isset($official['signataireNom']) && is_string($official['signataireNom']) ? self::escape(trim($official['signataireNom'])) : '';
        $signataireGrade = isset($official['signataireGrade']) && is_string($official['signataireGrade']) ? self::escape(trim($official['signataireGrade'])) : '';
        $reference = isset($official['reference']) && is_string($official['reference']) ? trim($official['reference']) : '';
        $referenceDate = isset($official['referenceDate']) && is_string($official['referenceDate']) ? trim($official['referenceDate']) : '';

        $images = '';
        if ($cachetUrl !== null) {
            $images .= '<td style="vertical-align:middle;padding-right:18px">'
                . '<img src="' . $cachetUrl . '" alt="Cachet officiel" width="96" height="96" style="display:inline-block;width:96px;height:96px;border:0;outline:none">'
                . '</td>';
        }
        if ($signatureUrl !== null || $signataireNom !== '') {
            $images .= '<td style="vertical-align:middle;text-align:center;border-left:1px solid ' . self::BORDER . ';padding-left:18px">';
            if ($signatureUrl !== null) {
                $images .= '<img src="' . $signatureUrl . '" alt="Signature officielle" style="display:inline-block;max-width:180px;max-height:64px;width:auto;height:auto;border:0;outline:none;margin-bottom:6px">';
            }
            $images .= '<div style="border-top:1px solid ' . self::NAVY . ';width:180px;margin:0 auto;padding-top:6px">'
                . ($signataireNom !== '' ? '<p style="margin:0;font-size:12px;font-weight:700;color:' . self::NAVY . '">' . $signataireNom . '</p>' : '')
                . ($signataireGrade !== '' ? '<p style="margin:2px 0 0 0;font-size:10px;color:' . self::MUTED . '">' . $signataireGrade . '</p>' : '')
                . ($reference !== '' ? '<p style="margin:2px 0 0 0;font-family:' . self::MONO . ';font-size:9.5px;color:#9AA3AE">Réf. ' . self::escape($reference) . ($referenceDate !== '' ? ' · ' . self::escape($referenceDate) : '') . '</p>' : '')
                . '</div>'
                . '</td>';
        }

        if ($images === '') {
            return '';
        }

        return '<tr><td style="padding:4px 28px 22px 28px;text-align:right">'
            . '<table role="presentation" cellpadding="0" cellspacing="0" style="margin-left:auto"><tr>' . $images . '</tr></table>'
            . '</td></tr>';
    }
}
