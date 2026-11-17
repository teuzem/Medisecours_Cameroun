<?php

declare(strict_types=1);

namespace App\Service\Mailer;

/**
 * Briques visuelles communes à tous les emails MediSecours+.
 *
 * Identité : en-tête bleu nuit avec le logo officiel (version claire) au
 * centre, pied de page sobre avec le logo (version sombre) centré, la
 * raison de l'envoi et le contact support. Typographie système, mise en
 * page en tableau, styles en ligne : aucune image ne dépend d'un CDN
 * tiers, tout est hébergé sur le domaine de la plateforme.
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
     */
    public static function layout(string $title, string $preheader, string $bodyHtml, string $footerReason, string $assetBaseUrl = ''): string
    {
        $safeTitle = self::escape($title);
        $safePreheader = self::escape($preheader);
        $safeReason = self::escape($footerReason);
        $safeSupport = self::escape(self::SUPPORT_EMAIL);
        $assetBase = rtrim($assetBaseUrl !== '' ? $assetBaseUrl : self::SITE_URL, '/');
        $darkLogo = self::escape($assetBase . '/brand/medisecours-logo.png?v=3');
        $lightLogo = self::escape($assetBase . '/brand/medisecours-logo-dark.png?v=3');
        $year = date('Y');

        return '<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta name="color-scheme" content="light"><title>' . $safeTitle . '</title></head>
<body style="margin:0;padding:0;background:' . self::BG . '">
<span style="display:none;font-size:1px;color:' . self::BG . ';line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden">' . $safePreheader . '</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:' . self::BG . ';padding:28px 12px">
<tr><td align="center">
  <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:' . self::CARD . ';border:1px solid ' . self::BORDER . ';border-radius:14px;overflow:hidden">
    <tr>
      <td style="background:' . self::NAVY_DARK . ';padding:24px 20px;text-align:center">
        <img src="' . $lightLogo . '" alt="MediSecours+" width="230" height="81" style="display:inline-block;width:230px;max-width:70%;height:auto;border:0;outline:none;text-decoration:none">
      </td>
    </tr>
    <tr>
      <td style="padding:28px;font-family:' . self::FONT . ';font-size:14.5px;line-height:1.65;color:' . self::TEXT . '">
        ' . $bodyHtml . '
      </td>
    </tr>
    <tr>
      <td style="border-top:1px solid #ECE9E0;padding:24px 28px;text-align:center;font-family:' . self::FONT . ';font-size:12px;line-height:1.7;color:' . self::MUTED . '">
        <img src="' . $darkLogo . '" alt="MediSecours+" width="145" height="51" style="display:inline-block;width:145px;max-width:60%;height:auto;border:0;outline:none;text-decoration:none">
        <p style="margin:12px 0 6px 0;font-size:12.5px;color:' . self::TEXT . '"><strong style="color:' . self::NAVY . '">MediSecours+</strong> · Plateforme médicale d\'urgence · Cameroun</p>
        <p style="margin:0 0 8px 0">' . $safeReason . '</p>
        <p style="margin:0">Une question ? Écrivez-nous : <a href="mailto:' . $safeSupport . '" style="color:' . self::NAVY . ';text-decoration:none">' . $safeSupport . '</a> · <a href="https://medisecours.batirlepays.com" style="color:' . self::NAVY . ';text-decoration:none">medisecours.batirlepays.com</a></p>
        <p style="margin:10px 0 0 0;font-size:11px;color:#9AA3AE">© ' . $year . ' MediSecours+. Tous droits réservés.</p>
      </td>
    </tr>
  </table>
</td></tr></table>
</body></html>';
    }
}
