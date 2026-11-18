<?php

declare(strict_types=1);

namespace App\Service\Mailer;

use App\Entity\CentreDeSante;
use App\Entity\PersonnelSante;
use App\Entity\SignatureNumerique;
use App\Entity\User;
use App\Repository\SignatureNumeriqueRepository;

/**
 * Construit le bloc « cachet officiel + signature officielle » affiché en bas
 * à droite des emails les plus institutionnels (validation de personnel,
 * affiliation, documents officiels).
 *
 * Les images sont servies par /api/public/assets (jeton HMAC déterministe
 * lié à l'actif) : stables dans les anciens emails, impossibles à deviner
 * en masse. Sans cachet ni signature disponible pour l'établissement, le
 * bloc est omis proprement.
 */
final class OfficialSignatureFactory
{
    public function __construct(
        private readonly SignatureNumeriqueRepository $signatures,
        private readonly string $frontendUrl,
        private readonly string $appSecret,
    ) {
    }

    /**
     * @param CentreDeSante|null $establishment Établissement au nom duquel l'email part
     * @param User|null          $issuer        Signer effectif (par défaut : le dirigeant enregistré)
     * @param string|null        $reference     Référence documentaire (sinon générée)
     * @return array<string, ?string>|null      null si aucune image officielle n'est disponible
     */
    public function forEstablishment(
        ?CentreDeSante $establishment,
        ?User $issuer = null,
        ?string $reference = null,
    ): ?array {
        if (!$establishment instanceof CentreDeSante) {
            return null;
        }

        $base = rtrim($this->frontendUrl, '/');
        $cachetUrl = null;
        $centreId = $establishment->getId();
        if (is_string($establishment->getCachetUrl()) && trim((string) $establishment->getCachetUrl()) !== '' && $centreId !== null) {
            $cachetUrl = $base . '/api/public/assets/cachet/' . $centreId . '.png?token='
                . self::token('cachet:' . $centreId, $this->appSecret);
        }

        $signatureUrl = null;
        $signataireNom = null;
        $signataireGrade = null;

        // Signataire effectif : l'émetteur du document s'il a une signature,
        // sinon le dirigeant enregistré de l'établissement.
        $candidates = [];
        if ($issuer instanceof User) {
            $candidates[] = $issuer;
        }
        $dirigeant = $establishment->getDirigeant();
        if ($dirigeant instanceof User && (!$issuer instanceof User || $dirigeant->getId() !== $issuer->getId())) {
            $candidates[] = $dirigeant;
        }

        foreach ($candidates as $signer) {
            $signature = $this->signatures->findOneActiveByUser($signer);
            if (!$signature instanceof SignatureNumerique) {
                continue;
            }
            $hash = $signature->getHashSha256();
            if ($hash !== '') {
                $signatureUrl = $base . '/api/public/assets/signature/' . $hash . '.png?token='
                    . self::token('signature:' . $hash, $this->appSecret);
            }
            $signataireNom = trim((($signer->getPrenom() ?? '') . ' ' . ($signer->getNom() ?? '')));
            if ($signataireNom === '') {
                $signataireNom = null;
            }
            $signataireGrade = trim((string) ($signature->getGrade() ?? ''));
            if ($signataireGrade === '') {
                $signataireGrade = $signer instanceof PersonnelSante
                    ? 'Personnel de santé'
                    : 'Responsable';
            }
            break;
        }

        // Nom affiché sous la signature : à défaut de pièce signée, le
        // dirigeant enregistré (dirigeantNom du profil établissement).
        if ($signatureUrl === null && $signataireNom === null) {
            $fallbackNom = trim((string) ($establishment->getDirigeantNom() ?? ''));
            if ($fallbackNom !== '') {
                $signataireNom = $fallbackNom;
                $fallbackGrade = trim((string) ($establishment->getDirigeantGrade() ?? ''));
                $signataireGrade = $fallbackGrade !== '' ? $fallbackGrade : 'Dirigeant';
            }
        }

        if ($cachetUrl === null && $signatureUrl === null && $signataireNom === null) {
            return null;
        }

        $reference = $reference !== null && trim($reference) !== ''
            ? trim($reference)
            : 'REF-' . strtoupper(bin2hex(random_bytes(4)));

        return [
            'cachetUrl' => $cachetUrl,
            'signatureUrl' => $signatureUrl,
            'signataireNom' => $signataireNom,
            'signataireGrade' => $signataireGrade,
            'reference' => $reference,
            'referenceDate' => (new \DateTimeImmutable('now', new \DateTimeZone('Africa/Douala')))->format('d/m/Y'),
        ];
    }

    private static function token(string $scope, string $appSecret): string
    {
        return hash_hmac('sha256', $scope, $appSecret);
    }
}
