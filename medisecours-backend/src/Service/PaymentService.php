<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\PaymentTransaction;
use Psr\Log\LoggerInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/**
 * Deux fournisseurs FCFA. Les clés arrivent uniquement de l'environnement
 * serveur, ne sont jamais journalisées et ne quittent jamais le backend.
 *
 * Règle commune : le webhook déclenche la vérification, la réponse du
 * fournisseur fait foi, et la transaction n'est validée qu'après contrôle du
 * montant, de la devise et de la référence locale.
 */
final class PaymentService
{
    private const FLW_URL = 'https://api.flutterwave.com/v3';
    private const MTN_SANDBOX = 'https://sandbox.momodeveloper.mtn.com';
    private const MTN_PRODUCTION = 'https://api.mtn.com';

    public function __construct(
        private readonly HttpClientInterface $http,
        private readonly LoggerInterface $logger,
        private readonly string $flutterwaveSecretKey = '',
        private readonly string $flutterwaveWebhookHash = '',
        private readonly string $flutterwaveMode = 'sandbox',
        private readonly string $mtnApiUser = '',
        private readonly string $mtnApiKey = '',
        private readonly string $mtnSubscriptionKey = '',
        private readonly string $mtnCallbackHost = '',
        private readonly string $mtnMode = 'sandbox',
        private readonly string $paymentSecret = '',
    ) {
    }

    public function isConfigured(string $provider): bool
    {
        if ($provider === PaymentTransaction::PROVIDER_FLUTTERWAVE) {
            return $this->flutterwaveSecretKey !== '' && $this->flutterwaveWebhookHash !== '';
        }

        return $this->mtnApiUser !== '' && $this->mtnApiKey !== '' && $this->mtnSubscriptionKey !== '';
    }

    /** @return array{reference: string, url: ?string, statut: string} */
    public function initiate(PaymentTransaction $transaction, string $numeroPayeur, string $email, string $callbackUrl): array
    {
        $reference = $transaction->getReference();
        if ($reference === '') {
            throw new \RuntimeException('Référence de paiement absente.');
        }

        return $transaction->getProvider() === PaymentTransaction::PROVIDER_MTN_MOMO
            ? $this->initiateMtn($transaction, $numeroPayeur, $reference, $callbackUrl)
            : $this->initiateFlutterwave($transaction, $numeroPayeur, $email, $reference, $callbackUrl);
    }

    private function initiateFlutterwave(PaymentTransaction $t, string $phone, string $email, string $reference, string $callbackUrl): array
    {
        $payload = [
            'tx_ref' => $reference,
            'amount' => $t->getMontant(),
            'currency' => 'XAF',
            'country' => 'CM',
            'email' => $email,
            'phone_number' => $this->msisdn($phone),
            'network' => $this->network($phone),
            'fullname' => $email,
            'redirect_url' => $callbackUrl,
            'meta' => ['consultation_id' => $t->getConsultation()?->getId()],
        ];

        $response = $this->http->request('POST', self::FLW_URL . '/charges?type=mobile_money_franco', [
            'headers' => [
                'Authorization' => 'Bearer ' . $this->flutterwaveSecretKey,
                'Content-Type' => 'application/json',
                'Accept' => 'application/json',
            ],
            'json' => $payload,
            'timeout' => 12,
        ]);
        $data = $response->toArray(false);
        if ($response->getStatusCode() >= 400 || ($data['status'] ?? '') !== 'success') {
            throw new \RuntimeException('Le paiement n\'a pas pu être initié.');
        }

        $authorization = $data['meta']['authorization'] ?? [];

        return [
            'reference' => $reference,
            'url' => $authorization['redirect_url'] ?? null,
            'statut' => 'EN_ATTENTE',
        ];
    }

    private function initiateMtn(PaymentTransaction $t, string $phone, string $reference, string $callbackUrl): array
    {
        $token = $this->mtnToken();
        $headers = [
            'Authorization' => 'Bearer ' . $token,
            'X-Reference-Id' => $reference,
            'X-Target-Environment' => $this->mtnMode === 'production' ? 'mtncameroon' : 'sandbox',
            'Ocp-Apim-Subscription-Key' => $this->mtnSubscriptionKey,
            'Content-Type' => 'application/json',
        ];
        if ($this->mtnCallbackHost !== '') {
            $headers['X-Callback-Url'] = rtrim($this->mtnCallbackHost, '/') . '/api/teleconsultation/webhooks/payment/MTN_MOMO?secret=' . rawurlencode($this->paymentSecret);
        }

        $response = $this->http->request('POST', $this->mtnBase() . '/collection/v1_0/requesttopay', [
            'headers' => $headers,
            'json' => [
                'amount' => (string) (int) $t->getMontant(),
                'currency' => 'XAF',
                'externalId' => (string) $t->getConsultation()?->getId(),
                'payer' => ['partyIdType' => 'MSISDN', 'partyId' => $this->msisdn($phone)],
                'payerMessage' => 'Consultation MediSecours+',
                'payeeNote' => 'Consultation MediSecours+',
            ],
            'timeout' => 12,
        ]);
        if (!in_array($response->getStatusCode(), [200, 202], true)) {
            throw new \RuntimeException('Le paiement Mobile Money n\'a pas pu être initié.');
        }

        return ['reference' => $reference, 'url' => null, 'statut' => 'EN_ATTENTE'];
    }

    /**
     * Vérification serveur. Ne jamais considérer le retour navigateur comme
     * une preuve de paiement.
     *
     * @return array{succes: bool, statut: string, message: string}
     */
    public function verify(PaymentTransaction $transaction): array
    {
        if ($transaction->getProvider() === PaymentTransaction::PROVIDER_MTN_MOMO) {
            $response = $this->http->request('GET', $this->mtnBase() . '/collection/v1_0/requesttopay/' . $transaction->getReference(), [
                'headers' => [
                    'Authorization' => 'Bearer ' . $this->mtnToken(),
                    'X-Target-Environment' => $this->mtnMode === 'production' ? 'mtncameroon' : 'sandbox',
                    'Ocp-Apim-Subscription-Key' => $this->mtnSubscriptionKey,
                ],
                'timeout' => 12,
            ]);
            $data = $response->toArray(false);
            $status = strtoupper((string) ($data['status'] ?? 'PENDING'));

            return [
                'succes' => $status === 'SUCCESSFUL',
                'statut' => $status,
                'message' => (string) ($data['reason'] ?? ''),
            ];
        }

        $response = $this->http->request('GET', self::FLW_URL . '/transactions/' . rawurlencode($transaction->getReference()) . '/verify', [
            'headers' => [
                'Authorization' => 'Bearer ' . $this->flutterwaveSecretKey,
                'Accept' => 'application/json',
            ],
            'timeout' => 12,
        ]);
        $data = $response->toArray(false);
        $payload = is_array($data['data'] ?? null) ? $data['data'] : [];
        $status = strtolower((string) ($payload['status'] ?? 'pending'));

        return [
            'succes' => $status === 'successful' && $this->matches($transaction, $payload),
            'statut' => $status,
            'message' => (string) ($payload['processor_response'] ?? ''),
        ];
    }

    /** Vérifie la signature brute du webhook avant tout parsing JSON. */
    public function verifyWebhook(string $provider, string $rawBody, array $headers): bool
    {
        if ($provider === PaymentTransaction::PROVIDER_FLUTTERWAVE) {
            $received = $headers['verif-hash'][0] ?? $headers['VERIF-HASH'][0] ?? '';
            if ($received === '' || $this->flutterwaveWebhookHash === '') {
                return false;
            }

            return hash_equals($this->flutterwaveWebhookHash, $received);
        }

        $secret = $headers['secret'][0] ?? '';
        if ($secret === '' || $this->paymentSecret === '') {
            return false;
        }

        return hash_equals($this->paymentSecret, $secret);
    }

    /**
     * @return array{eventId: string, reference: string, statut: string, montant: float}
     */
    public function parseWebhook(string $provider, string $rawBody): array
    {
        $data = json_decode($rawBody, true);
        if (!is_array($data)) {
            throw new \RuntimeException('Webhook illisible.');
        }

        if ($provider === PaymentTransaction::PROVIDER_FLUTTERWAVE) {
            $body = is_array($data['data'] ?? null) ? $data['data'] : [];

            return [
                'eventId' => (string) ($data['event'] ?? '') . ':' . (string) ($body['id'] ?? '') . ':' . (string) ($body['status'] ?? ''),
                'reference' => (string) ($body['tx_ref'] ?? ''),
                'statut' => strtolower((string) ($body['status'] ?? '')),
                'montant' => (float) ($body['amount'] ?? 0),
            ];
        }

        return [
            'eventId' => (string) ($data['externalId'] ?? '') . ':' . (string) ($data['status'] ?? ''),
            'reference' => (string) ($data['externalId'] ?? ''),
            'statut' => strtoupper((string) ($data['status'] ?? '')),
            'montant' => (float) ($data['amount'] ?? 0),
        ];
    }

    private function matches(PaymentTransaction $transaction, array $payload): bool
    {
        $amount = (float) ($payload['amount'] ?? $payload['charged_amount'] ?? 0);
        $currency = strtoupper((string) ($payload['currency'] ?? ''));

        return $amount > 0
            && abs($amount - $transaction->getMontant()) < 0.5
            && $currency === $transaction->getDevise();
    }

    private function msisdn(string $phone): string
    {
        $digits = preg_replace('/\D+/', '', $phone) ?? '';
        if (str_starts_with($digits, '237')) {
            return $digits;
        }
        if (str_starts_with($digits, '6') && strlen($digits) === 9) {
            return '237' . $digits;
        }

        return $digits;
    }

    private function network(string $phone): string
    {
        $digits = $this->msisdn($phone);
        $prefix = substr($digits, 3, 2);

        return in_array($prefix, ['65', '66', '67', '68'], true) ? 'ORANGEMONEY' : 'MTN';
    }

    private function mtnBase(): string
    {
        return $this->mtnMode === 'production' ? self::MTN_PRODUCTION : self::MTN_SANDBOX;
    }

    private function mtnToken(): string
    {
        $response = $this->http->request('POST', $this->mtnBase() . '/v1_0/apiuser/' . $this->mtnApiUser . '/token', [
            'auth_basic' => $this->mtnApiUser . ':' . $this->mtnApiKey,
            'headers' => ['Content-Type' => 'application/x-www-form-urlencoded'],
            'body' => ['grant_type' => 'client_credentials'],
            'timeout' => 12,
        ]);
        $data = $response->toArray(false);
        $token = (string) ($data['access_token'] ?? '');
        if ($token === '') {
            throw new \RuntimeException('Jetons Mobile Money indisponibles.');
        }

        return $token;
    }
}
