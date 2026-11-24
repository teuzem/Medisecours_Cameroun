<?php

declare(strict_types=1);

namespace App\Service;

use Symfony\Contracts\HttpClient\HttpClientInterface;

/**
 * Envoi de notifications Web Push (VAPID, RFC 8292) avec chiffrement de
 * charge utile aes128gcm (RFC 8188 + RFC 8291).
 *
 * Implémentation autonome au-dessus de Symfony HttpClient et ext-openssl,
 * sans dépendance externe. La charge utile doit rester sous ~3800 octets
 * (ici : titre, corps, lien). Les réponses HTTP 404/410 du service push
 * signalent un abonnement révoqué : l'appelant doit alors supprimer
 * l'abonnement.
 */
final class WebPushService
{
    private const TTL_SECONDS = 604800; // 7 jours : rappels persistants
    private const RECORD_SIZE = 4096;

    private readonly string $vapidPublicKey;
    private readonly string $vapidPrivateKey;
    private readonly string $vapidSubject;

    public function __construct(
        private readonly HttpClientInterface $httpClient,
        string $vapidPublicKey = '',
        string $vapidPrivateKey = '',
        string $vapidSubject = 'mailto:support@medisecours.batirlepays.com',
        private readonly ?\Psr\Log\LoggerInterface $logger = null,
    ) {
        // Une variable d'environnement absente peut résoudre à `null` dans
        // certains conteneurs : normaliser avant toute utilisation.
        $this->vapidPublicKey = trim((string) $vapidPublicKey);
        $normalized = (string) $vapidPrivateKey;
        if ($normalized !== '' && !str_contains($normalized, "\n")) {
            $normalized = str_replace(['\\r\\n', '\\n'], "\n", $normalized);
        }
        $this->vapidPrivateKey = trim($normalized);
        $this->vapidSubject = trim((string) $vapidSubject) !== '' ? trim((string) $vapidSubject) : 'mailto:support@medisecours.batirlepays.com';
    }

    public function isConfigured(): bool
    {
        return is_string($this->vapidPublicKey) && $this->vapidPublicKey !== ''
            && is_string($this->vapidPrivateKey) && $this->vapidPrivateKey !== '';
    }

    public function vapidPublicKey(): string
    {
        return (string) $this->vapidPublicKey;
    }

    /**
     * Envoie un message à un abonnement.
     *
     * @param string $endpoint  URL de livraison du navigateur
     * @param string $publicKey clé publique p256dh du navigateur (base64url)
     * @param string $authSecret secret auth du navigateur (base64url)
     * @return array{ok: bool, status: int, gone: bool, error: ?string}
     */
    public function send(string $endpoint, string $publicKey, string $authSecret, array $payload): array
    {
        if (!$this->isConfigured()) {
            return ['ok' => false, 'status' => 0, 'gone' => false, 'error' => 'VAPID non configuré'];
        }

        $json = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($json === false || strlen($json) > 3800) {
            return ['ok' => false, 'status' => 0, 'gone' => false, 'error' => 'Charge utile invalide ou trop grande'];
        }

        try {
            $body = $this->encryptPayload($json, $publicKey, $authSecret);
        } catch (\Throwable $e) {
            return ['ok' => false, 'status' => 0, 'gone' => false, 'error' => 'Chiffrement impossible: ' . $e->getMessage()];
        }

        $jwt = $this->buildVapidJwt($endpoint);
        if ($jwt === null) {
            return ['ok' => false, 'status' => 0, 'gone' => false, 'error' => 'Clé privée VAPID invalide ou signature impossible'];
        }

        try {
            $response = $this->httpClient->request('POST', $endpoint, [
                'headers' => [
                    'Content-Type' => 'application/octet-stream',
                    'Content-Encoding' => 'aes128gcm',
                    'TTL' => (string) self::TTL_SECONDS,
                    'Urgency' => 'high',
                    'Authorization' => 'vapid t=' . $jwt . ', k=' . $this->vapidPublicKey,
                ],
                'body' => $body,
                'timeout' => 15,
            ]);
            $status = $response->getStatusCode();
            $error = null;
        } catch (\Throwable $e) {
            $status = 0;
            $error = $e->getMessage();
        }

        $ok = $status >= 200 && $status < 300;
        // 404/410 : endpoint supprimé. 403 : le serveur de push rejette
        // l'authentification VAPID, typiquement après une rotation de clés.
        $gone = in_array($status, [403, 404, 410], true);
        if (!$ok) {
            $this->logger?->warning('Échec envoi push', ['status' => $status, 'error' => $error]);
        }

        return ['ok' => $ok, 'status' => $status, 'gone' => $gone, 'error' => $error];
    }

    /** Chiffre le message selon RFC 8291 (aes128gcm). */
    private function encryptPayload(string $plaintext, string $userPublicKeyB64, string $authSecretB64): string
    {
        $userPublicKey = self::base64UrlDecode($userPublicKeyB64);
        $authSecret = self::base64UrlDecode($authSecretB64);
        if (strlen($userPublicKey) !== 65 || $userPublicKey[0] !== "\x04") {
            throw new \RuntimeException('Clé publique utilisateur invalide');
        }
        if (strlen($authSecret) < 16) {
            throw new \RuntimeException('Secret auth invalide');
        }

        $salt = random_bytes(16);

        // Paire ECDH éphémère P-256.
        $ephemeral = openssl_pkey_new([
            'curve_name' => 'prime256v1',
            'private_key_type' => OPENSSL_KEYTYPE_EC,
        ]);
        if ($ephemeral === false) {
            throw new \RuntimeException('Génération de la clé éphémère impossible');
        }
        $details = openssl_pkey_get_details($ephemeral);
        $asPublicUncompressed = "\x04" . str_pad($details['ec']['x'], 32, "\x00", STR_PAD_LEFT) . str_pad($details['ec']['y'], 32, "\x00", STR_PAD_LEFT);

        // Clé publique utilisateur en PEM (SubjectPublicKeyInfo P-256 non compressé).
        $userPublicPem = self::publicKeyToPem($userPublicKey);
        $ecdhSecret = openssl_pkey_derive($userPublicPem, $ephemeral, 32);
        if ($ecdhSecret === false) {
            throw new \RuntimeException('Secret ECDH impossible');
        }

        // RFC 8291 §3.4 : IKM = HKDF-Expand(HMAC(auth, ecdh), "WebPush: info" || 0x00 || ua_public || as_public, 32)
        $prkKey = hash_hmac('sha256', $ecdhSecret, $authSecret, true);
        $keyInfo = "WebPush: info\x00" . $userPublicKey . $asPublicUncompressed;
        $ikm = hash_hmac('sha256', $keyInfo . "\x01", $prkKey, true);

        $prk = hash_hmac('sha256', $ikm, $salt, true);
        $cek = substr(hash_hmac('sha256', "Content-Encoding: aes128gcm\x00\x01", $prk, true), 0, 16);
        $nonce = substr(hash_hmac('sha256', "Content-Encoding: nonce\x00\x01", $prk, true), 0, 12);

        // Contenu : clair + délimiteur 0x02 (dernier enregistrement).
        $record = $plaintext . "\x02";
        $tag = '';
        $ciphertext = openssl_encrypt($record, 'aes-128-gcm', $cek, OPENSSL_RAW_DATA, $nonce, $tag, '', 16);
        if ($ciphertext === false) {
            throw new \RuntimeException('Chiffrement AES-128-GCM impossible');
        }

        // Corps aes128gcm : salt(16) || rs(4) || idlen(1) || clé as (65) || chiffré || tag(16)
        return $salt
            . pack('N', self::RECORD_SIZE)
            . chr(65)
            . $asPublicUncompressed
            . $ciphertext
            . $tag;
    }

    /**
     * JWT VAPID (ES256) pour l'audience = origine de l'endpoint.
     *
     * Accepte deux formats de clé privée :
     *  - PEM ("-----BEGIN (EC )?PRIVATE KEY-----"), éventuellement sur une
     *    seule ligne avec \\n littéral (le constructeur les rétablit),
     *  - clé brute base64url (43 caractères pour P-256) exportée par
     *    `app:generate-vapid-keys`, convertie ici en PEM SEC1.
     *
     * Retourne null au lieu de lever une exception : un échec de signature
     * ne doit jamais faire échouer un envoi de rappels.
     */
    private function buildVapidJwt(string $endpoint): ?string
    {
        $parts = parse_url($endpoint);
        if (!is_array($parts) || !isset($parts['scheme'], $parts['host'])) {
            $this->logger?->warning('Endpoint push invalide', ['endpoint' => $endpoint]);

            return null;
        }
        $audience = $parts['scheme'] . '://' . $parts['host'];
        if (isset($parts['port'])) {
            $audience .= ':' . $parts['port'];
        }

        $header = self::base64UrlEncode(json_encode(['typ' => 'JWT', 'alg' => 'ES256'], JSON_THROW_ON_ERROR));
        $payload = self::base64UrlEncode(json_encode([
            'aud' => $audience,
            'exp' => time() + 43200, // 12 h (max 24 h selon RFC 8292)
            'sub' => $this->vapidSubject,
        ], JSON_THROW_ON_ERROR));

        $signingInput = $header . '.' . $payload;
        $key = $this->loadVapidPrivateKey();
        if ($key === false) {
            $this->logger?->error('Clé privée VAPID invalide (format PEM ou base64url attendu).');

            return null;
        }
        $derSignature = '';
        if (!openssl_sign($signingInput, $derSignature, $key, OPENSSL_ALGO_SHA256)) {
            $this->logger?->error('Signature VAPID impossible.');

            return null;
        }

        return $signingInput . '.' . self::base64UrlEncode(self::derToRawEcdsa($derSignature));
    }

    /**
     * Charge la clé privée VAPID : PEM direct, ou brut base64url (P-256)
     * converti en PEM SEC1. Retourne false si le format est inexploitable.
     *
     * @return resource|\OpenSSLAsymmetricKey|false
     */
    private function loadVapidPrivateKey()
    {
        $key = openssl_pkey_get_private($this->vapidPrivateKey);
        if ($key !== false) {
            return $key;
        }

        $raw = self::base64UrlDecode(trim($this->vapidPrivateKey));
        if (strlen($raw) === 32) {
            // PKCS#8 (PrivateKeyInfo) enveloppant une clé EC P-256 brute :
            // SEQUENCE { INTEGER 0, AlgorithmIdentifier(ecPublicKey, prime256v1),
            //   OCTET STRING { SEQUENCE { INTEGER 1, OCTET STRING[32] } } }
            $derHex = '303f020100'
                . '301306072a8648ce3d0201'      // AlgorithmIdentifier : OID ecPublicKey
                . '06082a8648ce3d030107'        // OID prime256v1
                . '0425'                         // OCTET STRING { SEC1 ECPrivateKey }
                . '30250201010420'               // SEQUENCE { INTEGER 1, OCTET STRING[32] privé }
                . bin2hex($raw);
            $der = hex2bin($derHex);
            if ($der === false) {
                return false;
            }
            $pem = "-----BEGIN PRIVATE KEY-----\n" . chunk_split(base64_encode($der), 64, "\n") . "-----END PRIVATE KEY-----\n";

            return openssl_pkey_get_private($pem);
        }

        return false;
    }

    /** Convertit une signature ECDSA DER (openssl) en R||S brut (64 octets). */
    private static function derToRawEcdsa(string $der): string
    {
        $offset = 0;
        $length = strlen($der);
        if ($length < 8 || ord($der[$offset]) !== 0x30) {
            throw new \RuntimeException('Signature DER invalide');
        }
        $offset += 2; // séquence + longueur totale (courte)
        if (ord($der[$offset]) !== 0x02) {
            throw new \RuntimeException('Signature DER invalide (R manquant)');
        }
        $offset++;
        $rLen = ord($der[$offset]);
        $offset++;
        $r = substr($der, $offset, $rLen);
        $offset += $rLen;
        if (ord($der[$offset]) !== 0x02) {
            throw new \RuntimeException('Signature DER invalide (S manquant)');
        }
        $offset++;
        $sLen = ord($der[$offset]);
        $offset++;
        $s = substr($der, $offset, $sLen);

        $r = ltrim($r, "\x00");
        $s = ltrim($s, "\x00");

        return str_pad($r, 32, "\x00", STR_PAD_LEFT) . str_pad($s, 32, "\x00", STR_PAD_LEFT);
    }

    /** Convertit une clé publique EC P-256 brute (65 octets) en PEM SubjectPublicKeyInfo. */
    private static function publicKeyToPem(string $rawKey): string
    {
        // Préfixe DER : SEQUENCE(2 OIDs ecPublicKey + prime256v1) BIT STRING(0x00 || point)
        $der = hex2bin('3059301306072a8648ce3d020106082a8648ce3d030107034200') . $rawKey;

        return "-----BEGIN PUBLIC KEY-----\n"
            . chunk_split(base64_encode($der), 64, "\n")
            . "-----END PUBLIC KEY-----\n";
    }

    public static function base64UrlEncode(string $data): string
    {
        return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
    }

    public static function base64UrlDecode(string $data): string
    {
        $remainder = strlen($data) % 4;
        if ($remainder > 0) {
            $data .= str_repeat('=', 4 - $remainder);
        }
        $decoded = base64_decode(strtr($data, '-_', '+/'), true);
        if ($decoded === false) {
            throw new \RuntimeException('base64url invalide');
        }

        return $decoded;
    }
}
