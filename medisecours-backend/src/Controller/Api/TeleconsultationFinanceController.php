<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Entity\CentreDeSante;
use App\Entity\EtablissementManager;
use App\Entity\TeleconsultationLedgerEntry;
use App\Entity\TeleconsultationPayout;
use App\Entity\TeleconsultationPayoutConfig;
use App\Entity\TeleconsultationWallet;
use App\Entity\User;
use App\Repository\EtablissementEquipeRepository;
use App\Service\NotificationService;
use App\Service\PayoutService;
use App\Service\TeleconsultationRevenueService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Annotation\Route;
use Symfony\Component\Security\Http\Attribute\IsGranted;

/** Portefeuilles, retraits et configuration des modes de paiement. */
#[Route('/api/teleconsultation')]
#[IsGranted('ROLE_USER')]
class TeleconsultationFinanceController extends AbstractController
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly TeleconsultationRevenueService $revenue,
        private readonly PayoutService $payouts,
        private readonly EtablissementEquipeRepository $equipeRepository,
        private readonly NotificationService $notifications,
    ) {
    }

    private function currentUser(): User
    {
        $user = $this->getUser();
        if (!$user instanceof User) {
            throw new AccessDeniedHttpException('Authentification requise.');
        }

        return $user;
    }

    private function resolveWallet(Request $request, bool $requireManager = false): TeleconsultationWallet
    {
        $user = $this->currentUser();
        $centreId = $request->query->get('centre');
        if ($user->isPlatformAdmin() && $centreId !== null) {
            $centre = $this->em->getRepository(CentreDeSante::class)->find((int) $centreId);
            if (!$centre instanceof CentreDeSante) {
                throw new NotFoundHttpException('Établissement introuvable.');
            }

            return $this->revenue->walletForCentre($centre);
        }
        if ($user->isPlatformAdmin() && !$requireManager) {
            return $this->revenue->walletForAdmin($user);
        }
        if ($user instanceof EtablissementManager) {
            $centre = $this->equipeRepository->findManagedCentre($user);
            if (!$centre instanceof CentreDeSante) {
                throw new AccessDeniedHttpException('Aucun établissement géré.');
            }

            return $this->revenue->walletForCentre($centre);
        }

        throw new AccessDeniedHttpException('Accès réservé aux administrateurs et managers.');
    }

    #[Route('/wallet', name: 'api_tlc_wallet', methods: ['GET'])]
    public function wallet(Request $request): JsonResponse
    {
        $wallet = $this->resolveWallet($request);

        return $this->json($this->serializeWallet($wallet));
    }

    #[Route('/wallet/ledger', name: 'api_tlc_wallet_ledger', methods: ['GET'])]
    public function ledger(Request $request): JsonResponse
    {
        $wallet = $this->resolveWallet($request);
        $entries = $this->em->getRepository(TeleconsultationLedgerEntry::class)->findBy(
            ['wallet' => $wallet->getId()],
            ['createdAt' => 'DESC'],
            100,
        );

        return $this->json(['items' => array_map(static fn (TeleconsultationLedgerEntry $e): array => [
            'id' => $e->getId(),
            'type' => $e->getType(),
            'montant' => $e->getMontant(),
            'reference' => $e->getReference(),
            'libelle' => $e->getLibelle(),
            'createdAt' => $e->getCreatedAt()->format(DATE_ATOM),
        ], $entries)]);
    }

    #[Route('/wallet/withdraw', name: 'api_tlc_wallet_withdraw', methods: ['POST'])]
    public function withdraw(Request $request): JsonResponse
    {
        $wallet = $this->resolveWallet($request, true);
        $data = $request->toArray();
        $montant = (int) ($data['montant'] ?? 0);
        $provider = strtoupper(trim((string) ($data['provider'] ?? 'MTN_MOMO')));
        $beneficiaire = trim((string) ($data['beneficiaire'] ?? ''));

        if ($montant <= 0) {
            throw new BadRequestHttpException('Montant invalide.');
        }
        if ($montant > $wallet->getSolde()) {
            throw new BadRequestHttpException('Solde insuffisant.');
        }
        if (!in_array($provider, PayoutService::PROVIDERS, true)) {
            throw new BadRequestHttpException('Fournisseur de retrait inconnu.');
        }
        if ($beneficiaire === '') {
            throw new BadRequestHttpException('Bénéficiaire obligatoire.');
        }

        $payout = (new TeleconsultationPayout())
            ->setWallet($wallet)
            ->setDemandePar($this->currentUser())
            ->setMontant($montant)
            ->setProvider($provider)
            ->setBeneficiaire($beneficiaire)
            ->setReference('PAY-' . strtoupper(bin2hex(random_bytes(10))));
        $this->em->persist($payout);
        $this->em->flush();

        $result = $this->payouts->initiate($payout);
        $payout->setStatut($result['status'])
            ->setReferenceExterne($result['reference'])
            ->setMessage($result['message']);
        if (in_array($result['status'], [
            TeleconsultationPayout::STATUT_ENVOYE,
            TeleconsultationPayout::STATUT_SUCCES,
        ], true)) {
            $this->revenue->reserveWithdrawal($payout);
            $payout->setTraiteAt(new \DateTimeImmutable());
        } elseif ($result['status'] === TeleconsultationPayout::STATUT_ECHEC) {
            $payout->setTraiteAt(new \DateTimeImmutable());
        }
        $this->em->flush();
        if ($payout->getDemandePar() !== null) {
            $this->notifications->create(
                $payout->getDemandePar(),
                'payout_' . strtolower($payout->getStatut()),
                'Retrait ' . $payout->getStatut(),
                sprintf('%s FCFA · %s · %s', number_format($payout->getMontant(), 0, ',', ' '), $payout->getProvider(), $payout->getMessage() ?? ''),
                '/admin/teleconsultation/finance',
            );
        }

        return $this->json([
            'id' => $payout->getId(),
            'statut' => $payout->getStatut(),
            'message' => $payout->getMessage(),
            'wallet' => $this->serializeWallet($wallet),
        ], Response::HTTP_CREATED);
    }

    #[Route('/payouts', name: 'api_tlc_payouts', methods: ['GET'])]
    public function payouts(Request $request): JsonResponse
    {
        $wallet = $this->resolveWallet($request);
        $rows = $this->em->getRepository(TeleconsultationPayout::class)->findBy(
            ['wallet' => $wallet->getId()],
            ['createdAt' => 'DESC'],
            100,
        );

        return $this->json(['items' => array_map(static fn (TeleconsultationPayout $p): array => [
            'id' => $p->getId(),
            'montant' => $p->getMontant(),
            'provider' => $p->getProvider(),
            'statut' => $p->getStatut(),
            'reference' => $p->getReference(),
            'message' => $p->getMessage(),
            'createdAt' => $p->getCreatedAt()->format(DATE_ATOM),
        ], $rows)]);
    }

    private function resolveCentre(Request $request): CentreDeSante
    {
        $user = $this->currentUser();
        if ($user instanceof EtablissementManager) {
            $centre = $this->equipeRepository->findManagedCentre($user);
        } elseif ($user->isPlatformAdmin()) {
            $centre = $this->em->getRepository(CentreDeSante::class)->find((int) $request->query->get('centre', 0));
        } else {
            throw new AccessDeniedHttpException('Accès réservé aux managers.');
        }
        if (!$centre instanceof CentreDeSante) {
            throw new AccessDeniedHttpException('Établissement introuvable ou non géré.');
        }

        return $centre;
    }

    #[Route('/payout-config', name: 'api_tlc_payout_config', methods: ['GET', 'PUT'])]
    public function payoutConfig(Request $request): JsonResponse
    {
        $centre = $this->resolveCentre($request);
        $repository = $this->em->getRepository(TeleconsultationPayoutConfig::class);

        if ($request->isMethod('PUT')) {
            $data = $request->toArray();
            $provider = strtoupper(trim((string) ($data['provider'] ?? '')));
            if (!in_array($provider, TeleconsultationPayoutConfig::PROVIDERS, true)) {
                throw new BadRequestHttpException('Fournisseur inconnu.');
            }
            $config = $repository->findOneBy(['centre' => $centre->getId(), 'provider' => $provider]);
            if (!$config instanceof TeleconsultationPayoutConfig) {
                $config = (new TeleconsultationPayoutConfig())->setCentre($centre)->setProvider($provider);
                $this->em->persist($config);
            }
            $config->setBeneficiaire(trim((string) ($data['beneficiaire'] ?? '')))
                ->setEnvProfile(strtoupper(trim((string) ($data['envProfile'] ?? 'DEFAULT'))) ?: 'DEFAULT')
                ->setActif((bool) ($data['actif'] ?? true))
                ->touch();
            $this->em->flush();
        }

        $configs = $repository->findBy(['centre' => $centre->getId()]);

        return $this->json(['items' => array_map(static fn (TeleconsultationPayoutConfig $c): array => [
            'id' => $c->getId(),
            'provider' => $c->getProvider(),
            'beneficiaire' => $c->getBeneficiaire(),
            'envProfile' => $c->getEnvProfile(),
            'actif' => $c->isActif(),
            'configure' => $this->payouts->isConfigured($c->getProvider()),
        ], $configs)]);
    }

    #[Route('/webhooks/payout/{provider}', name: 'api_tlc_payout_webhook', methods: ['POST'])]
    public function payoutWebhook(string $provider, Request $request): JsonResponse
    {
        $raw = $request->getContent();
        $headers = [];
        foreach ($request->headers->all() as $name => $values) {
            $headers[strtolower($name)] = $values;
        }
        if (!$this->payouts->verifyWebhook($provider, $raw, $headers)) {
            throw new AccessDeniedHttpException('Signature de webhook invalide.');
        }

        $payload = json_decode($raw, true);
        if (!is_array($payload)) {
            throw new BadRequestHttpException('Payload invalide.');
        }
        $reference = (string) ($payload['reference'] ?? $payload['externalId'] ?? $payload['payoutId'] ?? '');
        if ($reference === '') {
            throw new BadRequestHttpException('Référence manquante.');
        }
        $payout = $this->em->getRepository(TeleconsultationPayout::class)->findOneBy(['reference' => $reference]);
        if (!$payout instanceof TeleconsultationPayout) {
            throw new NotFoundHttpException('Retrait introuvable.');
        }
        $rawStatus = strtoupper((string) ($payload['status'] ?? $payload['result'] ?? ''));
        $success = in_array($rawStatus, ['SUCCESS', 'SUCCESSFUL', 'COMPLETED', 'SUCCES', 'PAID'], true);
        $failed = in_array($rawStatus, ['FAILED', 'FAILURE', 'ECHEC', 'CANCELLED'], true);

        if ($success) {
            $payout->setStatut(TeleconsultationPayout::STATUT_SUCCES);
        } elseif ($failed) {
            $payout->setStatut(TeleconsultationPayout::STATUT_ECHEC);
            $this->revenue->refundFailedWithdrawal($payout);
        }
        $payout->setTraiteAt(new \DateTimeImmutable())->setMessage('Statut confirmé par ' . $provider);
        $this->em->flush();

        if ($payout->getDemandePar() !== null) {
            $this->notifications->create(
                $payout->getDemandePar(),
                'payout_' . strtolower($payout->getStatut()),
                'Retrait ' . $payout->getStatut(),
                sprintf('Votre retrait de %s FCFA a été confirmé par %s.', number_format($payout->getMontant(), 0, ',', ' '), $provider),
                '/admin/teleconsultation/finance',
            );
        }

        return $this->json(['ok' => true, 'statut' => $payout->getStatut()]);
    }

    private function serializeWallet(TeleconsultationWallet $wallet): array
    {
        return [
            'id' => $wallet->getId(),
            'ownerType' => $wallet->getOwnerType(),
            'solde' => $wallet->getSolde(),
            'devise' => $wallet->getDevise(),
            'updatedAt' => $wallet->getUpdatedAt()?->format(DATE_ATOM),
        ];
    }
}
