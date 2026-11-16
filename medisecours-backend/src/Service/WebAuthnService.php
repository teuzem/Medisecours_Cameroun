<?php

declare(strict_types=1);

namespace App\Service;

/**
 * Serveur WebAuthn (FIDO2) pour les passkeys : enregistrement (attestation
 * « none », clés ES256 et RS256) et authentification (assertion signée).
 * Aucune attestation fournisseur n'est exigée ; le service vérifie l'origine,
 * le RP ID, le défi, la présence et la vérification utilisateur.
 */
final class WebAuthnService
{
    private const FLAG_UP = 0x01;
    private const FLAG_UV = 0x04;
    private const FLAG_BE = 0x08;
    private const FLAG_BS = 0x10;

    public function __construct(
        private readonly string $webauthnRpId = '',
        private readonly string $webauthnRpName = '',
        private readonly string $appUrl = '',
    ) {
    }

    public function rpId(): string
    {
        $candidate = trim($this->webauthnRpId);
        if ($candidate !== '') {
            return $candidate;
        }
        $host = parse_url($this->appUrl !== '' ? $this->appUrl : 'http://localhost:3000', PHP_URL_HOST);

        return is_string($host) && $host !== '' ? $host : 'localhost';
    }

    public function rpName(): string
    {
        $candidate = trim($this->webauthnRpName);

        return $candidate !== '' ? $candidate : 'MediSecours+';
    }

    /** @return list<string> */
    public function allowedOrigins(): array
    {
        $origins = [];
        foreach (preg_split('/\s*,\s*/', $this->appUrl) ?: [] as $part) {
            $part = trim((string) $part);
            if ($part === '') {
                continue;
            }
            $scheme = parse_url($part, PHP_URL_SCHEME);
            $host = parse_url($part, PHP_URL_HOST);
            if (!is_string($scheme) || !is_string($host)) {
                continue;
            }
            $origin = $scheme . '://' . $host;
            $port = parse_url($part, PHP_URL_PORT);
            $defaultPort = ($scheme === 'https' && $port === 443) || ($scheme === 'http' && $port === 80);
            if ($port && !$defaultPort) {
                $origin .= ':' . $port;
            }
            $origins[] = $origin;
        }
        if ($origins === []) {
            $origins[] = 'http://localhost:3000';
        }

        return array_values(array_unique($origins));
    }

    public function newChallenge(): string
    {
        return Base64Url::encode(random_bytes(32));
    }

    /**
     * @param list<array{id: string, transports?: list<string>}> $excludeCredentials
     * @param list<array{id: string, transports?: list<string>}>|null $allowCredentials
     * @return array<string, mixed>
     */
    public function registrationOptions(
        string $userHandle,
        string $userName,
        string $userDisplayName,
        string $challenge,
        array $excludeCredentials = [],
    ): array {
        return [
            'challenge' => $challenge,
            'rp' => ['name' => $this->rpName(), 'id' => $this->rpId()],
            'user' => [
                'id' => $userHandle,
                'name' => $userName,
                'displayName' => $userDisplayName,
            ],
            'pubKeyCredParams' => [
                ['type' => 'public-key', 'alg' => -7],
                ['type' => 'public-key', 'alg' => -257],
            ],
            'timeout' => 60000,
            'attestation' => 'none',
            'excludeCredentials' => array_map(
                static fn (array $cred) => ['type' => 'public-key', 'id' => $cred['id'], 'transports' => $cred['transports'] ?? []],
                $excludeCredentials
            ),
            'authenticatorSelection' => [
                'residentKey' => 'preferred',
                'userVerification' => 'required',
            ],
        ];
    }

    /**
     * @param list<array{id: string, transports?: list<string>}>|null $allowCredentials
     * @return array<string, mixed>
     */
    public function authenticationOptions(string $challenge, ?array $allowCredentials = null): array
    {
        $options = [
            'challenge' => $challenge,
            'rpId' => $this->rpId(),
            'timeout' => 60000,
            'userVerification' => 'required',
        ];
        if ($allowCredentials !== null) {
            $options['allowCredentials'] = array_map(
                static fn (array $cred) => ['type' => 'public-key', 'id' => $cred['id'], 'transports' => $cred['transports'] ?? []],
                $allowCredentials
            );
        }

        return $options;
    }

    /**
     * Vérifie une attestation « none » et extrait le credential.
     *
     * @return array{credentialId: string, publicKeyPem: string, signCount: int, transports: list<string>, deviceType: ?string, backedUp: bool}
     */
    public function verifyRegistration(mixed $response, string $expectedChallenge): array
    {
        if (!is_array($response)) {
            throw new \RuntimeException('Réponse WebAuthn invalide.');
        }
        $rawId = $response['rawId'] ?? $response['id'] ?? null;
        $clientData = Base64Url::decode($this->stringField($response, 'response', 'clientDataJSON'));
        $attestationObject = Base64Url::decode($this->stringField($response, 'response', 'attestationObject'));
        if (!is_string($rawId) || $clientData === null || $attestationObject === null) {
            throw new \RuntimeException('Réponse WebAuthn incomplète.');
        }

        $client = $this->verifyClientData($clientData, 'webauthn.create', $expectedChallenge);

        try {
            $attestation = CborDecoder::decode($attestationObject);
        } catch (\Throwable) {
            throw new \RuntimeException('Attestation illisible.');
        }
        if (!is_array($attestation)) {
            throw new \RuntimeException('Attestation illisible.');
        }
        $fmt = $attestation['fmt'] ?? null;
        if ($fmt !== 'none') {
            throw new \RuntimeException('Le format d\'attestation doit être « none ».');
        }
        $authDataRaw = $attestation['authData'] ?? null;
        if (!is_string($authDataRaw)) {
            throw new \RuntimeException('AuthenticatorData manquant.');
        }

        $parsed = $this->parseAuthenticatorData($authDataRaw);
        $this->requireUserFlags($parsed['flags']);

        if (!isset($parsed['credentialId'], $parsed['credentialPublicKey']) || $parsed['credentialId'] === null) {
            throw new \RuntimeException('Aucune donnée de credential dans l\'attestation.');
        }
        if (!hash_equals($rawId, $parsed['credentialId'])) {
            throw new \RuntimeException('Identifiant de credential incohérent.');
        }

        $publicKeyPem = $this->coseToPem($parsed['credentialPublicKey']);

        $transports = [];
        $responseTransports = $response['response']['transports'] ?? ($response['transports'] ?? null);
        if (is_array($responseTransports)) {
            foreach ($responseTransports as $transport) {
                if (is_string($transport) && preg_match('/^[a-z-]{1,20}$/', $transport)) {
                    $transports[] = $transport;
                }
            }
        }

        return [
            'credentialId' => $parsed['credentialId'],
            'publicKeyPem' => $publicKeyPem,
            'signCount' => $parsed['signCount'],
            'transports' => $transports,
            'deviceType' => null,
            'backedUp' => ($parsed['flags'] & self::FLAG_BS) !== 0,
        ];
    }

    /**
     * Vérifie une assertion (webauthn.get) pour un credential enregistré.
     *
     * @return array{newSignCount: int}
     */
    public function verifyAuthentication(mixed $response, string $expectedChallenge, string $expectedCredentialId, string $publicKeyPem, int $storedSignCount): array
    {
        if (!is_array($response)) {
            throw new \RuntimeException('Réponse WebAuthn invalide.');
        }
        $clientData = Base64Url::decode($this->stringField($response, 'response', 'clientDataJSON'));
        $authenticatorData = Base64Url::decode($this->stringField($response, 'response', 'authenticatorData'));
        $signature = Base64Url::decode($this->stringField($response, 'response', 'signature'));
        $credentialId = is_string($response['rawId'] ?? null) ? (string) $response['rawId'] : (is_string($response['id'] ?? null) ? (string) $response['id'] : null);
        if ($clientData === null || $authenticatorData === null || $signature === null || !is_string($credentialId)) {
            throw new \RuntimeException('Réponse WebAuthn incomplète.');
        }
        if (!hash_equals($expectedCredentialId, $credentialId)) {
            throw new \RuntimeException('Credential inattendu.');
        }

        $this->verifyClientData($clientData, 'webauthn.get', $expectedChallenge);

        $parsed = $this->parseAuthenticatorData($authenticatorData);
        $this->requireUserFlags($parsed['flags']);

        $signedData = $authenticatorData . hash('sha256', $clientData, true);
        $verified = openssl_verify($signedData, $signature, $publicKeyPem, OPENSSL_ALGO_SHA256);
        if ($verified !== 1) {
            throw new \RuntimeException('Signature de la clé d\'accès invalide.');
        }

        $newCount = $parsed['signCount'];
        if (($newCount !== 0 || $storedSignCount !== 0) && $newCount <= $storedSignCount) {
            throw new \RuntimeException('Compteur de la clé d\'accès anormal. Clé peut-être clonée.');
        }

        return ['newSignCount' => $newCount];
    }

    /** @return array{type: string, challenge: string, origin: string} */
    private function verifyClientData(string $clientDataJson, string $expectedType, string $expectedChallenge): array
    {
        $client = json_decode($clientDataJson, true);
        if (!is_array($client)) {
            throw new \RuntimeException('clientDataJSON illisible.');
        }
        $type = is_string($client['type'] ?? null) ? $client['type'] : '';
        $challenge = is_string($client['challenge'] ?? null) ? $client['challenge'] : '';
        $origin = is_string($client['origin'] ?? null) ? $client['origin'] : '';

        if ($type !== $expectedType) {
            throw new \RuntimeException('Type de clientDataWeb inattendu.');
        }
        if (!hash_equals($expectedChallenge, $challenge)) {
            throw new \RuntimeException('Défi WebAuthn incorrect ou expiré.');
        }
        if (!in_array($origin, $this->allowedOrigins(), true)) {
            throw new \RuntimeException('Origine non autorisée.');
        }

        return ['type' => $type, 'challenge' => $challenge, 'origin' => $origin];
    }

    /**
     * @return array{flags: int, signCount: int, credentialId: ?string, credentialPublicKey: mixed}
     */
    private function parseAuthenticatorData(string $authData): array
    {
        if (strlen($authData) < 37) {
            throw new \RuntimeException('AuthenticatorData tronqué.');
        }
        $rpIdHash = substr($authData, 0, 32);
        if (!hash_equals(hash('sha256', $this->rpId(), true), $rpIdHash)) {
            throw new \RuntimeException('RP ID incohérent.');
        }
        $flags = ord($authData[32]);
        $signCount = unpack('N', substr($authData, 33, 4))[1];

        $result = ['flags' => $flags, 'signCount' => $signCount, 'credentialId' => null, 'credentialPublicKey' => null];

        if (($flags & 0x40) !== 0) {
            // AT bit : données de credential présentes (enregistrement uniquement)
            $offset = 37;
            if (strlen($authData) < $offset + 18) {
                throw new \RuntimeException('AttestedCredentialData tronqué.');
            }
            $credentialIdLength = unpack('n', substr($authData, $offset + 16, 2))[1];
            $offset += 18;
            if (strlen($authData) < $offset + $credentialIdLength) {
                throw new \RuntimeException('CredentialId tronqué.');
            }
            $result['credentialId'] = Base64Url::encode(substr($authData, $offset, $credentialIdLength));
            try {
                $result['credentialPublicKey'] = $this->decodeCoseAt($authData, $offset + $credentialIdLength);
            } catch (\Throwable) {
                // Le CBOR décodeur travaillera sur le préfixe exact
                throw new \RuntimeException('Clé publique COSE illisible.');
            }
        }

        return $result;
    }

    private function decodeCoseAt(string $authData, int $offset): mixed
    {
        // CborDecoder attend une chaîne exacte : on extrait le CBOR de la clé
        // publique en laissant le décodeur s'arrêter à la fin de la map.
        $tail = substr($authData, $offset);
        try {
            return CborDecoder::decode($tail);
        } catch (\Throwable) {
            // Des données d'extension peuvent suivre ; décoder un préfixe suffisant.
            return $this->decodeCosePrefix($tail);
        }
    }

    private function decodeCosePrefix(string $tail): mixed
    {
        $decoder = new class($tail) {
            private int $offset = 0;

            public function __construct(private readonly string $data)
            {
            }

            public function decodePrefix(): mixed
            {
                return $this->decodeItem();
            }

            private function readByte(): int
            {
                return ord($this->data[$this->offset++]);
            }

            private function readBytes(int $length): string
            {
                $chunk = substr($this->data, $this->offset, $length);
                $this->offset += $length;

                return $chunk;
            }

            private function readUnsigned(int $additional): int
            {
                if ($additional < 24) {
                    return $additional;
                }
                if ($additional === 24) {
                    return $this->readByte();
                }
                if ($additional === 25) {
                    return unpack('n', $this->readBytes(2))[1];
                }
                if ($additional === 26) {
                    return unpack('N', $this->readBytes(4))[1];
                }
                if ($additional === 27) {
                    $parts = unpack('N2', $this->readBytes(8));
                    $high = $parts[1];
                    $low = $parts[2];
                    if ($high > 0x1FFFFF) {
                        throw new \RuntimeException('Entier CBOR trop grand.');
                    }

                    return ($high << 32) | $low;
                }
                throw new \RuntimeException('Argument CBOR non supporté.');
            }

            private function decodeItem(): mixed
            {
                $initial = $this->readByte();
                $major = $initial >> 5;
                $additional = $initial & 0x1F;

                switch ($major) {
                    case 0:
                        return $this->readUnsigned($additional);
                    case 1:
                        return -1 - $this->readUnsigned($additional);
                    case 2:
                        return $this->readBytes($this->readUnsigned($additional));
                    case 3:
                        return $this->readBytes($this->readUnsigned($additional));
                    case 4:
                        $length = $this->readUnsigned($additional);
                        $items = [];
                        for ($i = 0; $i < $length; $i++) {
                            $items[] = $this->decodeItem();
                        }

                        return $items;
                    case 5:
                        $length = $this->readUnsigned($additional);
                        $map = [];
                        for ($i = 0; $i < $length; $i++) {
                            $key = $this->decodeItem();
                            $value = $this->decodeItem();
                            $map[is_int($key) ? (string) $key : (string) $key] = $value;
                        }

                        return $map;
                    case 6:
                        $this->readUnsigned($additional);

                        return $this->decodeItem();
                    case 7:
                        return null;
                    default:
                        throw new \RuntimeException('Type CBOR majeur inconnu : ' . $major);
                }
            }
        };

        return $decoder->decodePrefix();
    }

    private function requireUserFlags(int $flags): void
    {
        if (($flags & self::FLAG_UP) === 0) {
            throw new \RuntimeException('Présence utilisateur non confirmée.');
        }
        if (($flags & self::FLAG_UV) === 0) {
            throw new \RuntimeException('Vérification utilisateur requise (biométrie ou code local).');
        }
    }

    private function stringField(array $payload, string ...$path): ?string
    {
        $current = $payload;
        foreach ($path as $segment) {
            if (!is_array($current) || !array_key_exists($segment, $current)) {
                return null;
            }
            $current = $current[$segment];
        }

        return is_string($current) ? $current : null;
    }

    private function coseToPem(mixed $cose): string
    {
        if (!is_array($cose)) {
            throw new \RuntimeException('Clé COSE illisible.');
        }
        $kty = $cose['1'] ?? null;
        $alg = $cose['3'] ?? null;

        if ($kty === 2 && ($alg === -7 || $alg === null)) {
            $crv = $cose['-1'] ?? null;
            $x = $cose['-2'] ?? null;
            $y = $cose['-3'] ?? null;
            if ($crv !== 1 || !is_string($x) || !is_string($y) || strlen($x) !== 32 || strlen($y) !== 32) {
                throw new \RuntimeException('Courbe de la clé non supportée (P-256 attendu).');
            }
            $spki = $this->derWrap(0x30,
                $this->derWrap(0x30, $this->derOid('1.2.840.10045.2.1') . $this->derOid('1.2.840.10045.3.1.7'))
                . $this->derBitString("\x04" . $x . $y)
            );

            return $this->pemEncode('PUBLIC KEY', $spki);
        }

        if ($kty === 3 && ($alg === -257 || $alg === null)) {
            $n = $cose['-1'] ?? null;
            $e = $cose['-2'] ?? null;
            if (!is_string($n) || !is_string($e) || $n === '' || $e === '') {
                throw new \RuntimeException('Clé RSA incomplète.');
            }
            $rsaPublicKey = $this->derWrap(0x30, $this->derInteger($n) . $this->derInteger($e));
            $spki = $this->derWrap(0x30,
                $this->derWrap(0x30, $this->derOid('1.2.840.113549.1.1.1') . "\x05\x00")
                . $this->derBitString($rsaPublicKey)
            );

            return $this->pemEncode('PUBLIC KEY', $spki);
        }

        throw new \RuntimeException('Algorithme de clé non supporté (ES256 ou RS256 attendus).');
    }

    private function pemEncode(string $label, string $der): string
    {
        return "-----BEGIN {$label}-----\n" . chunk_split(base64_encode($der), 64, "\n") . "-----END {$label}-----\n";
    }

    private function derWrap(int $tag, string $contents): string
    {
        return chr($tag) . $this->derLength(strlen($contents)) . $contents;
    }

    private function derLength(int $length): string
    {
        if ($length < 0x80) {
            return chr($length);
        }
        $bytes = '';
        while ($length > 0) {
            $bytes = chr($length & 0xFF) . $bytes;
            $length >>= 8;
        }

        return chr(0x80 | strlen($bytes)) . $bytes;
    }

    private function derBitString(string $bytes): string
    {
        return $this->derWrap(0x03, "\x00" . $bytes);
    }

    private function derInteger(string $unsignedBigEndian): string
    {
        $bytes = ltrim($unsignedBigEndian, "\x00");
        if ($bytes === '') {
            $bytes = "\x00";
        }
        if ((ord($bytes[0]) & 0x80) !== 0) {
            $bytes = "\x00" . $bytes;
        }

        return $this->derWrap(0x02, $bytes);
    }

    private function derOid(string $dotted): string
    {
        $parts = array_map('intval', explode('.', $dotted));
        if (count($parts) < 2) {
            throw new \RuntimeException('OID invalide.');
        }
        $first = 40 * $parts[0] + $parts[1];
        $body = $this->derBase128($first);
        foreach (array_slice($parts, 2) as $part) {
            $body .= $this->derBase128($part);
        }

        return $this->derWrap(0x06, $body);
    }

    private function derBase128(int $value): string
    {
        if ($value === 0) {
            return "\x00";
        }
        $bytes = '';
        while ($value > 0) {
            $bytes = chr($value & 0x7F) . $bytes;
            $value >>= 7;
        }
        $length = strlen($bytes);
        $out = '';
        for ($i = 0; $i < $length; $i++) {
            $byte = ord($bytes[$i]);
            $out .= $i < $length - 1 ? chr($byte | 0x80) : chr($byte);
        }

        return $out;
    }
}
