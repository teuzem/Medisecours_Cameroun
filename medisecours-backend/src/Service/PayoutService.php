<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\TeleconsultationPayout;
use Psr\Log\LoggerInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/**
 * Décaissements XAF des portefeuilles de télémédecine.
 *
 * Aucun secret n'est stocké en base : chaque provider lit ses credentials
 * dans l'environnement du serveur. Si un provider n'est pas configuré, le
 * retrait reste EN_ATTENTE et aucun montant n'est débité.
 */
final class PayoutService
{
    public const PROVIDERS = ['MTN_MOMO', 'ORANGE_MONEY', 'PAWAPAY', 'FLUTTERWAVE', 'MANUAL'];

    private const MTN_SANDBOX = 'https://sandbox.momodeveloper.mtn.com';
    private const MTN_PROD = 'https://api.mtn.com';
    private const PAWA_SANDBOX = 'https://api.sandbox.pawapay.io';
    private const PAWA_PROD = 'https://api.pawapay.io';
    private const FLW_SANDBOX = 'https://sandboxapiflutterwave.com/v3';
    private const FLW_PROD = 'https://api.flutterwave.com/v3';

    public function __construct(
        private readonly HttpClientInterface $http,
        private readonly LoggerInterface $logger,
    ) {
    }

    private function env(string $key): string
    {
        return (string) (getenv($key) ?: ($_ENV[$key] ?? ''));
    }

    public function isConfigured(string $provider): bool
    {
        return match ($provider) {
            'MTN_MOMO' => $this->env('PAYOUT_MTN_MOMO_API_USER') !== ''
                && $this->env('PAYOUT_MTN_MOMO_API_KEY') !== ''
                && $this->env('PAYOUT_MTN_MOMO_SUBSCRIPTION_KEY') !== '',
            'PAWAPAY', 'ORANGE_MONEY' => $this->env('PAYOUT_PAWA_PAY_API_KEY') !== '',
            'FLUTTERWAVE' => $this->env('PAYOUT_FLUTTERWAVE_SECRET_KEY') !== '',
            'MANUAL' => true,
            default => false,
        };
    }

    /** @return array{status: string, reference: ?string, message: string} */
    public function initiate(TeleconsultationPayout $payout): array
    {
        $provider = $payout->getProvider();
        if (!$this->isConfigured($provider)) {
            return [
                'status' => TeleconsultationPayout::STATUT_EN_ATTENTE,
                'reference' => null,
                'message' => 'Fournisseur de retrait non configuré : aucun débit effectué. Renseignez les variables PAYOUT_* correspondantes.',
            ];
        }

        return match ($provider) {
            'MTN_MOMO' => $this->initiateMtn($payout),
            'PAWAPAY' => $this->initiatePawaPay($payout),
            // Orange Money Cameroun est routé via PawaPay (operatorId ORANGE_CMR).
            'ORANGE_MONEY' => $this->initiatePawaPay($payout, 'ORANGE_CMR'),
            'FLUTTERWAVE' => $this->initiateFlutterwave($payout),
            default => [
                'status' => TeleconsultationPayout::STATUT_ENVOYE,
                'reference' => $payout->getReference(),
                'message' => 'Retrait manuel enregistré, à traiter depuis le tableau de bancaire.',
            ],
        };
    }

    /** @return array{status: string, reference: ?string, message: string} */
    private function initiateMtn(TeleconsultationPayout $payout): array
    {
        $base = $this->env('PAYOUT_MTN_MOMO_MODE') === 'production' ? self::MTN_PROD : self::MTN_SANDBOX;
        try {
            $tokenResponse = $this->http->request('POST', $base . '/disbursement/v1_0/token', [
                'headers' => [
                    'Authorization' => 'Basic ' . base64_encode(
                        $this->env('PAYOUT_MTN_MOMO_API_USER') . ':' . $this->env('PAYOUT_MTN_MOMO_API_KEY')
                    ),
                    'Ocp-Apim-Subscription-Key' => $this->env('PAYOUT_MTN_MOMO_SUBSCRIPTION_KEY'),
                    'Content-Type' => 'application/json',
                ],
                'body' => '{}',
                'timeout' => 20,
            ]);
            $token = (string) ($tokenResponse->toArray(false)['access_token'] ?? '');
            if ($token === '') {
                throw new \RuntimeException('Token de décaissement MTN indisponible.');
            }

            $reference = $payout->getReference();
            $callback = rtrim($this->env('PAYOUT_MTN_MOMO_CALLBACK_HOST'), '/')
                . '/api/teleconsultation/webhooks/payout/MTN_MOMO';
            $response = $this->http->request('POST', $base . '/disbursement/v1_0/transfer', [
                'headers' => [
                    'Authorization' => 'Bearer ' . $token,
                    'X-Reference-Id' => $reference,
                    'X-Target-Environment' => $this->env('PAYOUT_MTN_MOMO_MODE') === 'production' ? 'mtncameroon' : 'sandbox',
                    'Ocp-Apim-Subscription-Key' => $this->env('PAYOUT_MTN_MOMO_SUBSCRIPTION_KEY'),
                    'Callback-Host' => $callback,
                    'Content-Type' => 'application/json',
                ],
                'json' => [
                    'amount' => (string) $payout->getMontant(),
                    'currency' => 'XAF',
                    'externalId' => (string) $payout->getId(),
                    'beneficiary' => ['partyIdType' => 'MSISDN', 'partyIdentifier' => $this->normalizePhone($payout->getBeneficiaire())],
                    'payerMessage' => 'Retrait teleconsultation MediSecours+',
                    'payeeNote' => 'Retrait ' . $payout->getReference(),
                ],
                'timeout' => 20,
            ]);

            return [
                'status' => $response->getStatusCode() < 300
                    ? TeleconsultationPayout::STATUT_ENVOYE : TeleconsultationPayout::STATUT_ECHEC,
                'reference' => $reference,
                'message' => 'Demande de décaissement MTN MoMo transmise.',
            ];
        } catch (\Throwable $e) {
            $this->logger->error('payout_mtn_failed', ['error' => $e->getMessage()]);

            return ['status' => TeleconsultationPayout::STATUT_ECHEC, 'reference' => null, 'message' => 'Décaissement MTN indisponible.'];
        }
    }

    /** @return array{status: string, reference: ?string, message: string} */
    private function initiatePawaPay(TeleconsultationPayout $payout, ?string $forcedOperator = null): array
    {
        $base = $this->env('PAYOUT_PAWA_PAY_MODE') === 'production' ? self::PAWA_PROD : self::PAWA_SANDBOX;
        try {
            $reference = sprintf('%04x%04x-%04x-4%03x-%04x-%04x%04x%04x',
                random_int(0, 0xffff), random_int(0, 0xffff), random_int(0, 0xffff),
                random_int(0, 0x0fff), random_int(0, 0x3fff) | 0x8000,
                random_int(0, 0xffff), random_int(0, 0xffff), random_int(0, 0xffff));
            $response = $this->http->request('POST', $base . '/v2/payouts', [
                'headers' => [
                    'Authorization' => 'Bearer ' . $this->env('PAYOUT_PAWA_PAY_API_KEY'),
                    'Content-Type' => 'application/json',
                ],
                'json' => [
                    'payoutId' => $reference,
                    'amount' => $payout->getMontant(),
                    'currency' => 'XAF',
                    'beneficiary' => [
                        'accountNumber' => $this->normalizePhone($payout->getBeneficiaire()),
                        'operatorId' => $forcedOperator ?? (str_starts_with($this->normalizePhone($payout->getBeneficiaire()), '65') ? 'ORANGE_CMR' : 'MTN_MOMO_CMR'),
                    ],
                ],
                'timeout' => 20,
            ]);

            return [
                'status' => $response->getStatusCode() < 300
                    ? TeleconsultationPayout::STATUT_ENVOYE : TeleconsultationPayout::STATUT_ECHEC,
                'reference' => $reference,
                'message' => 'Demande de décaissement PawaPay transmise.',
            ];
        } catch (\Throwable $e) {
            $this->logger->error('payout_pawapay_failed', ['error' => $e->getMessage()]);

            return ['status' => TeleconsultationPayout::STATUT_ECHEC, 'reference' => null, 'message' => 'Décaissement PawaPay indisponible.'];
        }
    }

    /** @return array{status: string, reference: ?string, message: string} */
    private function initiateFlutterwave(TeleconsultationPayout $payout): array
    {
        $base = $this->env('PAYOUT_FLUTTERWAVE_MODE') === 'production' ? self::FLW_PROD : self::FLW_SANDBOX;
        try {
            $response = $this->http->request('POST', $base . '/transfers', [
                'headers' => [
                    'Authorization' => 'Bearer ' . $this->env('PAYOUT_FLUTTERWAVE_SECRET_KEY'),
                    'Content-Type' => 'application/json',
                ],
                'json' => [
                    'account_bank' => 'MPS',
                    'account_number' => $this->normalizePhone($payout->getBeneficiaire()),
                    'amount' => $payout->getMontant(),
                    'currency' => 'XAF',
                    'reference' => $payout->getReference(),
                    'narration' => 'Retrait teleconsultation MediSecours+',
                ],
                'timeout' => 20,
            ]);

            return [
                'status' => $response->getStatusCode() < 300
                    ? TeleconsultationPayout::STATUT_ENVOYE : TeleconsultationPayout::STATUT_ECHEC,
                'reference' => $payout->getReference(),
                'message' => 'Demande de transfert Flutterwave transmise.',
            ];
        } catch (\Throwable $e) {
            $this->logger->error('payout_flutterwave_failed', ['error' => $e->getMessage()]);

            return ['status' => TeleconsultationPayout::STATUT_ECHEC, 'reference' => null, 'message' => 'Transfert Flutterwave indisponible.'];
        }
    }

    public function verifyWebhook(string $provider, string $rawBody, array $headers): bool
    {
        $secret = $this->env('PAYOUT_WEBHOOK_SECRET');
        if ($secret === '') {
            return false;
        }
        $provided = (string) ($headers['x-payout-secret'][0] ?? $headers['secret'][0] ?? '');
        $signature = (string) ($headers['x-payout-signature'][0] ?? '');

        if ($provided !== '' && hash_equals($secret, $provided)) {
            return true;
        }

        return $signature !== '' && hash_equals(
            hash_hmac('sha256', $rawBody, $secret),
            $signature,
        );
    }

    private function normalizePhone(string $value): string
    {
        $digits = preg_replace('/\D+/', '', $value) ?? '';
        if (str_starts_with($digits, '237') && strlen($digits) === 12) {
            return substr($digits, 3);
        }

        return $digits;
    }
}
