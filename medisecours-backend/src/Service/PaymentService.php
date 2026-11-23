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
    private const PAWAPAY_SANDBOX = 'https://api.sandbox.pawapay.io';
    private const PAWAPAY_PRODUCTION = 'https://api.pawapay.io';
    private const PAYSTACK_URL = 'https://api.paystack.co';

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
        private readonly string $pawapayApiKey = '',
        private readonly string $pawapayWebhookSecret = '',
        private readonly string $pawapayMode = 'sandbox',
        private readonly string $paystackSecretKey = '',
        private readonly string $paystackWebhookSecret = '',
        private readonly string $paystackCurrency = '',
        private readonly string $paystackMode = 'sandbox',
    ) {
    }

    public function isConfigured(string $provider): bool
    {
        if ($provider === PaymentTransaction::PROVIDER_FLUTTERWAVE) {
            return $this->flutterwaveSecretKey !== '' && $this->flutterwaveWebhookHash !== '';
        }

        if ($provider === PaymentTransaction::PROVIDER_MTN_MOMO) {
            return $this->mtnApiUser !== '' && $this->mtnApiKey !== '' && $this->mtnSubscriptionKey !== '';
        }
        if ($provider === PaymentTransaction::PROVIDER_PAWAPAY) {
            return $this->pawapayApiKey !== '';
        }
        if ($provider === PaymentTransaction::PROVIDER_PAYSTACK) {
            // Paystack ne règle pas en XAF et ne couvre pas le Cameroun. Le
            // fournisseur reste désactivé tant qu'une devise supportée n'est
            // pas explicitement configurée pour une entité éligible.
            return $this->paystackSecretKey !== '' && $this->paystackCurrency !== '';
        }

        return false;
    }

    /** @return array{reference: string, url: ?string, statut: string} */
    public function initiate(PaymentTransaction $transaction, string $numeroPayeur, string $email, string $callbackUrl): array
    {
        $reference = $transaction->getReference();
        if ($reference === '') {
            throw new \RuntimeException('Référence de paiement absente.');
        }

        return match ($transaction->getProvider()) {
            PaymentTransaction::PROVIDER_MTN_MOMO => $this->initiateMtn($transaction, $numeroPayeur, $reference, $callbackUrl),
            PaymentTransaction::PROVIDER_PAWAPAY => $this->initiatePawaPay($transaction, $numeroPayeur, $reference),
            PaymentTransaction::PROVIDER_PAYSTACK => $this->initiatePaystack($transaction, $email, $reference, $callbackUrl),
            default => $this->initiateFlutterwave($transaction, $numeroPayeur, $email, $reference, $callbackUrl),
        };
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

    /** PawaPay v2 : dépôt Mobile Money en XAF, depositId UUID comme clé d'idempotence. */
    private function initiatePawaPay(PaymentTransaction $t, string $phone, string $reference): array
    {
        $digits = $this->msisdn($phone);
        $prefix = substr($digits, 3, 2);
        $provider = in_array($prefix, ['65', '66', '67', '68', '69'], true) ? 'ORANGE_CMR' : 'MTN_MOMO_CMR';
        $payload = [
            'depositId' => $reference,
            'amount' => (string) (int) $t->getMontant(),
            'currency' => 'XAF',
            'payer' => [
                'type' => 'MMO',
                'accountDetails' => [
                    'phoneNumber' => $digits,
                    'provider' => $provider,
                ],
            ],
            'customerMessage' => 'Consultation MediSecours+',
            'clientReferenceId' => (string) $t->getConsultation()?->getId(),
            'metadata' => [['medisecoursRef' => $reference]],
        ];

        $response = $this->http->request('POST', $this->pawapayBase() . '/v2/deposits', [
            'headers' => [
                'Authorization' => 'Bearer ' . $this->pawapayApiKey,
                'Content-Type' => 'application/json',
                'Accept' => 'application/json',
            ],
            'json' => $payload,
            'timeout' => 12,
        ]);
        $data = $response->toArray(false);
        if ($response->getStatusCode() >= 400) {
            throw new \RuntimeException('Le dépôt PawaPay n\'a pas pu être initié.');
        }
        if (strtoupper((string) ($data['status'] ?? '')) === 'REJECTED') {
            throw new \RuntimeException((string) ($data['failureReason']['failureCode'] ?? 'Dépôt refusé.'));
        }

        return ['reference' => $reference, 'url' => null, 'statut' => 'EN_ATTENTE'];
    }

    /** Paystack : page hébergée, clé secrète serveur uniquement. */
    private function initiatePaystack(PaymentTransaction $t, string $email, string $reference, string $callbackUrl): array
    {
        $response = $this->http->request('POST', self::PAYSTACK_URL . '/transaction/initialize', [
            'headers' => [
                'Authorization' => 'Bearer ' . $this->paystackSecretKey,
                'Content-Type' => 'application/json',
                'Accept' => 'application/json',
            ],
            'json' => [
                'email' => $email,
                'amount' => (string) ((int) round($t->getMontant() * 100)),
                'currency' => $this->paystackCurrency,
                'reference' => $reference,
                'callback_url' => $callbackUrl,
                'channels' => ['card'],
                'metadata' => json_encode(['consultation_id' => $t->getConsultation()?->getId()], JSON_THROW_ON_ERROR),
            ],
            'timeout' => 12,
        ]);
        $data = $response->toArray(false);
        if ($response->getStatusCode() >= 400 || ($data['status'] ?? false) !== true) {
            throw new \RuntimeException('Le paiement Paystack n\'a pas pu être initié.');
        }

        return [
            'reference' => $reference,
            'url' => (string) ($data['data']['authorization_url'] ?? ''),
            'statut' => 'EN_ATTENTE',
        ];
    }

    /**
     * Vérification serveur. Ne jamais considérer le retour navigateur comme
     * une preuve de paiement.
     *
     * @return array{succes: bool, statut: string, message: string}
     */
    public function verify(PaymentTransaction $transaction): array
    {
        if ($transaction->getProvider() === PaymentTransaction::PROVIDER_PAWAPAY) {
            $response = $this->http->request('GET', $this->pawapayBase() . '/v2/deposits/' . rawurlencode($transaction->getReference()), [
                'headers' => [
                    'Authorization' => 'Bearer ' . $this->pawapayApiKey,
                    'Accept' => 'application/json',
                ],
                'timeout' => 12,
            ]);
            $data = $response->toArray(false);
            $status = strtoupper((string) ($data['data']['status'] ?? $data['status'] ?? 'PENDING'));

            return [
                'succes' => $status === 'COMPLETED',
                'statut' => $status,
                'message' => (string) ($data['data']['failureReason']['failureCode'] ?? ''),
            ];
        }
        if ($transaction->getProvider() === PaymentTransaction::PROVIDER_PAYSTACK) {
            $response = $this->http->request('GET', self::PAYSTACK_URL . '/transaction/verify/' . rawurlencode($transaction->getReference()), [
                'headers' => [
                    'Authorization' => 'Bearer ' . $this->paystackSecretKey,
                    'Accept' => 'application/json',
                ],
                'timeout' => 12,
            ]);
            $data = $response->toArray(false);
            $payload = is_array($data['data'] ?? null) ? $data['data'] : [];
            $status = strtolower((string) ($payload['status'] ?? 'pending'));
            $amountOk = abs(((float) ($payload['amount'] ?? 0) / 100) - $transaction->getMontant()) < 0.5;

            return [
                'succes' => $status === 'success' && $amountOk,
                'statut' => $status,
                'message' => (string) ($payload['gateway_response'] ?? ''),
            ];
        }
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

    /**
     * Vérifie la signature brute du webhook avant tout parsing JSON.
     *
     * @param array<string, array<int, string>> $headers
     * @param array<string, mixed>              $query
     */
    public function verifyWebhook(string $provider, string $rawBody, array $headers, array $query = []): bool
    {
        $header = static fn (string $name): string => (string) ($headers[$name][0] ?? '');

        // MTN transmet le secret partagé en paramètre de l'URL de callback.
        // Les autres fournisseurs peuvent le transmettre en en-tête.
        $querySecret = isset($query['secret']) && is_string($query['secret']) ? $query['secret'] : '';
        $sharedSecret = $header('secret') !== '' ? $header('secret') : $header('x-webhook-secret');
        if ($sharedSecret === '') {
            $sharedSecret = $querySecret;
        }
        if ($this->paymentSecret === '' || $sharedSecret === '' || !hash_equals($this->paymentSecret, $sharedSecret)) {
            $sharedSecretOk = false;
        } else {
            $sharedSecretOk = true;
        }

        if ($provider === PaymentTransaction::PROVIDER_FLUTTERWAVE) {
            $received = $header('verif-hash') !== '' ? $header('verif-hash') : $header('VERIF-HASH');

            return $received !== '' && $this->flutterwaveWebhookHash !== ''
                && hash_equals($this->flutterwaveWebhookHash, $received);
        }

        if ($provider === PaymentTransaction::PROVIDER_PAYSTACK) {
            // Paystack envoie x-paystack-signature : HMAC-SHA512 du corps brut
            // avec la clé secrète du compte. C'est le chemin principal.
            $paystackSignature = $header('x-paystack-signature');
            if ($paystackSignature !== '' && $this->paystackSecretKey !== '') {
                return hash_equals(hash_hmac('sha512', $rawBody, $this->paystackSecretKey), $paystackSignature);
            }

            // Ancien format de type Stripe, conservé pour les configurations
            // qui utilisent PAYSTACK_WEBHOOK_SECRET.
            $signature = $header('paystack-signature');
            if ($signature !== '' && $this->paystackWebhookSecret !== '') {
                $parts = [];
                foreach (explode(',', $signature) as $part) {
                    $kv = explode('=', trim($part), 2);
                    if (count($kv) === 2) {
                        $parts[$kv[0]] = trim($kv[1], '"');
                    }
                }
                $timestamp = (string) ($parts['t'] ?? '');
                if ($timestamp === '' || abs(time() - (int) $timestamp) > 300) {
                    return false;
                }
                $expected = hash_hmac('sha512', $timestamp . '.' . $rawBody, $this->paystackWebhookSecret);
                foreach (explode(',', (string) ($parts['v1'] ?? '')) as $candidate) {
                    if (hash_equals($expected, trim($candidate))) {
                        return true;
                    }
                }

                return false;
            }

            return false;
        }

        if ($provider === PaymentTransaction::PROVIDER_PAWAPAY) {
            // Le digest HTTP message n'est pas signé : sans secret partagé, un
            // tiers pourrait fabriquer un événement. Le secret est donc exigé
            // dans tous les cas, le digest servant de contrôle d'intégrité.
            if (!$sharedSecretOk) {
                return false;
            }
            $digest = $header('content-digest');
            if ($digest === '') {
                return true;
            }
            $expected = 'sha-512=:' . base64_encode(hash('sha512', $rawBody, true)) . ':';
            if (!hash_equals($expected, $digest)) {
                return false;
            }
            $input = $header('signature-input');
            if (preg_match('/expires="?(\d+)"?/', $input, $m) && (int) $m[1] < time()) {
                return false;
            }

            return true;
        }

        // MTN MoMo et les autres rails utilisent le secret partagé.
        return $sharedSecretOk;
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

        if ($provider === PaymentTransaction::PROVIDER_PAWAPAY) {
            $body = is_array($data['data'] ?? null) ? $data['data'] : $data;

            return [
                'eventId' => 'deposit:' . (string) ($body['depositId'] ?? '') . ':' . (string) ($body['status'] ?? ''),
                'reference' => (string) ($body['depositId'] ?? ''),
                'statut' => strtolower((string) ($body['status'] ?? '')),
                'montant' => (float) ($body['amount'] ?? 0),
            ];
        }
        if ($provider === PaymentTransaction::PROVIDER_PAYSTACK) {
            $body = is_array($data['data'] ?? null) ? $data['data'] : [];

            return [
                'eventId' => (string) ($data['event'] ?? '') . ':' . (string) ($body['reference'] ?? '') . ':' . (string) ($body['id'] ?? ''),
                'reference' => (string) ($body['reference'] ?? ''),
                'statut' => (string) ($data['event'] ?? '') === 'charge.success' ? 'success' : strtolower((string) ($body['status'] ?? '')),
                'montant' => (float) ($body['amount'] ?? 0) / 100,
            ];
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

    private function pawapayBase(): string
    {
        return $this->pawapayMode === 'production' ? self::PAWAPAY_PRODUCTION : self::PAWAPAY_SANDBOX;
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
