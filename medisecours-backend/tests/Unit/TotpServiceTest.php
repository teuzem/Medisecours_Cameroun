<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Service\TotpService;
use PHPUnit\Framework\TestCase;

/**
 * Vecteurs de test TOTP (RFC 6238, SHA-1, secret ASCII « 12345678901234567890 »).
 * Le compteur 1 doit produire le code 287082 (valeur de référence RFC).
 */
class TotpServiceTest extends TestCase
{
    private TotpService $totp;

    protected function setUp(): void
    {
        $this->totp = new TotpService();
    }

    public function testGenerateSecretProducesDecodableBase32(): void
    {
        $secret = $this->totp->generateSecret();

        $this->assertMatchesRegularExpression('/^[A-Z2-7]{32}$/', $secret);

        $decoded = $this->invokePrivate($this->totp, 'base32Decode', [$secret]);
        $this->assertSame(20, strlen($decoded));
    }

    public function testHotpMatchesRfc6238ReferenceVector(): void
    {
        $key = "12345678901234567890";

        $code = $this->invokePrivate($this->totp, 'hotp', [$key, 1]);
        $this->assertSame('287082', $code);

        $codeZero = $this->invokePrivate($this->totp, 'hotp', [$key, 0]);
        $this->assertSame('755224', $codeZero);
    }

    public function testBase32RoundTrip(): void
    {
        $binary = "\xDE\xAD\xBE\xEF\x00\x01\x02\x03\x04\x05";

        $encoded = $this->invokePrivate($this->totp, 'base32Encode', [$binary]);
        $decoded = $this->invokePrivate($this->totp, 'base32Decode', [$encoded]);

        $this->assertSame($binary, $decoded);
    }

    public function testVerifyAcceptsCurrentCounterAndRejectsReplay(): void
    {
        $secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // "12345678901234567890"
        $now = time();
        $currentCounter = intdiv($now, 30);
        $key = "12345678901234567890";
        $code = $this->invokePrivate($this->totp, 'hotp', [$key, $currentCounter]);

        $accepted = $this->totp->verify($secret, $code, 0, null);
        $this->assertSame($currentCounter, $accepted);

        // Rejeu interdit : le même compteur ne doit pas être accepté deux fois
        $rejected = $this->totp->verify($secret, $code, 0, $currentCounter);
        $this->assertNull($rejected);
    }

    public function testVerifyRejectsMalformedCode(): void
    {
        $secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

        $this->assertNull($this->totp->verify($secret, '12345', 1, null));
        $this->assertNull($this->totp->verify($secret, 'ABCDEF', 1, null));
        $this->assertNull($this->totp->verify($secret, '1234567', 1, null));
    }

    public function testProvisioningUriContainsIssuerAndSecret(): void
    {
        $uri = $this->totp->provisioningUri('MediSecours+', 'patient@example.com', 'ABC123');

        $this->assertStringStartsWith('otpauth://totp/MediSecours%2B%3Apatient%40example.com', $uri);
        $this->assertStringContainsString('secret=ABC123', $uri);
        $this->assertStringContainsString('issuer=MediSecours%2B', $uri);
        $this->assertStringContainsString('algorithm=SHA1', $uri);
        $this->assertStringContainsString('digits=6', $uri);
        $this->assertStringContainsString('period=30', $uri);
    }

    /**
     * @param array<int, mixed> $args
     */
    private function invokePrivate(object $object, string $method, array $args): mixed
    {
        $reflection = new \ReflectionMethod($object, $method);
        $reflection->setAccessible(true);

        return $reflection->invokeArgs($object, $args);
    }
}
