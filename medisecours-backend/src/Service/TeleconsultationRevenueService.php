<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\CentreDeSante;
use App\Entity\Consultation;
use App\Entity\TeleconsultationLedgerEntry;
use App\Entity\TeleconsultationPayout;
use App\Entity\TeleconsultationWallet;
use App\Entity\User;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Répartition des revenus de télémédecine.
 *
 * Le tarif fixé par l'établissement lui revient intégralement ; la marge de
 * 20% ajoutée au prix payé par le patient revient à l'administration. Chaque
 * mouvement passe par un ledger à référence unique, donc rejouer un webhook
 * de paiement ne crédite jamais deux fois.
 */
final class TeleconsultationRevenueService
{
    /**
     * Marge par défaut : 10%, plafonnée à 1 000 FCFA.
     *
     * Au Cameroun, une consultation est généralement comprise entre 5 000 et
     * 25 000 FCFA et une téléconsultation autour de 3 000-5 000 FCFA. Une
     * marge de 20% représentait 1 000 FCFA sur une consultation à 5 000 FCFA,
     * soit l'équivalent d'une consultation supplémentaire pour beaucoup de
     * patients. 10% plafonné reste acceptable et compétitif.
     */
    public const MARGE_ADMIN = 0.10;
    public const MARGE_CAP_XAF = 1000;

    public function __construct(private readonly EntityManagerInterface $em)
    {
    }

    public static function margeFrom(int $montantBase): int
    {
        $percent = (int) (getenv('TELECONSULTATION_MARGIN_PERCENT') ?: ($_ENV['TELECONSULTATION_MARGIN_PERCENT'] ?? 10));
        $percent = max(0, min(50, $percent));
        $cap = (int) (getenv('TELECONSULTATION_MARGIN_CAP_XAF') ?: ($_ENV['TELECONSULTATION_MARGIN_CAP_XAF'] ?? self::MARGE_CAP_XAF));
        $cap = max(0, $cap);

        return min((int) round($montantBase * $percent / 100), $cap);
    }

    public function walletForAdmin(User $admin): TeleconsultationWallet
    {
        $wallet = $this->em->getRepository(TeleconsultationWallet::class)->findOneBy([
            'ownerType' => TeleconsultationWallet::OWNER_ADMIN,
            'admin' => $admin->getId(),
        ]);
        if (!$wallet instanceof TeleconsultationWallet) {
            $wallet = (new TeleconsultationWallet())
                ->setOwnerType(TeleconsultationWallet::OWNER_ADMIN)
                ->setAdmin($admin);
            $this->em->persist($wallet);
            $this->em->flush();
        }

        return $wallet;
    }

    public function walletForCentre(CentreDeSante $centre): TeleconsultationWallet
    {
        $wallet = $this->em->getRepository(TeleconsultationWallet::class)->findOneBy([
            'ownerType' => TeleconsultationWallet::OWNER_ETABLISSEMENT,
            'centre' => $centre->getId(),
        ]);
        if (!$wallet instanceof TeleconsultationWallet) {
            $wallet = (new TeleconsultationWallet())
                ->setOwnerType(TeleconsultationWallet::OWNER_ETABLISSEMENT)
                ->setCentre($centre);
            $this->em->persist($wallet);
            $this->em->flush();
        }

        return $wallet;
    }

    /** Crédite les deux portefeuilles après un paiement confirmé. */
    public function creditConsultation(Consultation $consultation): void
    {
        if ($consultation->getPaymentStatus() !== 'PAYE') {
            return;
        }
        $base = (int) round($consultation->getMontant());
        if ($base <= 0) {
            return;
        }
        $marge = $consultation->getMontantMarge() > 0
            ? $consultation->getMontantMarge()
            : self::margeFrom($base);
        $consultation->setMontantMarge($marge)->setMontantTotal($base + $marge);

        // Un seul wallet "trésorerie plateforme" reçoit la marge : la répartir
        // entre tous les comptes admin ferait apparaître un solde inexact.
        $admins = array_values(array_filter(
            $this->em->getRepository(User::class)->findAll(),
            static fn (User $u): bool => $u->isPlatformAdmin(),
        ));
        usort($admins, static fn (User $a, User $b): int =>
            (int) (in_array('ROLE_SUPER_ADMIN', $b->getRoles(), true))
            <=> (int) (in_array('ROLE_SUPER_ADMIN', $a->getRoles(), true)));
        if ($admins !== []) {
            $this->credit(
                $this->walletForAdmin($admins[0]),
                $marge,
                sprintf('TLC-%d-ADMIN', $consultation->getId()),
                sprintf('Marge télémédecine — consultation #%d', $consultation->getId()),
                $consultation,
            );
        }

        $centre = $consultation->getEtablissement();
        if ($centre instanceof CentreDeSante) {
            $this->credit(
                $this->walletForCentre($centre),
                $base,
                sprintf('TLC-%d-ETAB', $consultation->getId()),
                sprintf('Honoraires télémédecine — consultation #%d', $consultation->getId()),
                $consultation,
            );
        }
        $this->em->flush();
    }

    private function credit(
        TeleconsultationWallet $wallet,
        int $montant,
        string $reference,
        string $libelle,
        Consultation $consultation,
    ): void {
        if ($montant <= 0) {
            return;
        }
        $exists = $this->em->getRepository(TeleconsultationLedgerEntry::class)->findOneBy(['reference' => $reference]);
        if ($exists instanceof TeleconsultationLedgerEntry) {
            return;
        }
        $entry = (new TeleconsultationLedgerEntry())
            ->setWallet($wallet)
            ->setConsultation($consultation)
            ->setType(TeleconsultationLedgerEntry::TYPE_CREDIT)
            ->setMontant($montant)
            ->setReference($reference)
            ->setLibelle($libelle);
        $wallet->setSolde($wallet->getSolde() + $montant)->touch();
        $this->em->persist($entry);
    }

    /** Réserve le montant d'un retrait : débit immédiat, régularisable si échec. */
    public function reserveWithdrawal(TeleconsultationPayout $payout): void
    {
        $wallet = $payout->getWallet();
        if (!$wallet instanceof TeleconsultationWallet) {
            return;
        }
        $entry = (new TeleconsultationLedgerEntry())
            ->setWallet($wallet)
            ->setType(TeleconsultationLedgerEntry::TYPE_DEBIT)
            ->setMontant($payout->getMontant())
            ->setReference('RETRAIT-' . $payout->getReference())
            ->setLibelle('Retrait ' . $payout->getProvider());
        $wallet->setSolde(max(0, $wallet->getSolde() - $payout->getMontant()))->touch();
        $this->em->persist($entry);
        $this->em->flush();
    }

    /** Rembourse le portefeuille si le provider a refusé le décaissement. */
    public function refundFailedWithdrawal(TeleconsultationPayout $payout): void
    {
        $wallet = $payout->getWallet();
        if (!$wallet instanceof TeleconsultationWallet) {
            return;
        }
        $reference = 'REMBOURSEMENT-' . $payout->getReference();
        if ($this->em->getRepository(TeleconsultationLedgerEntry::class)->findOneBy(['reference' => $reference])) {
            return;
        }
        $entry = (new TeleconsultationLedgerEntry())
            ->setWallet($wallet)
            ->setType(TeleconsultationLedgerEntry::TYPE_CREDIT)
            ->setMontant($payout->getMontant())
            ->setReference($reference)
            ->setLibelle('Remboursement retrait échoué ' . $payout->getProvider());
        $wallet->setSolde($wallet->getSolde() + $payout->getMontant())->touch();
        $this->em->persist($entry);
        $this->em->flush();
    }
}
