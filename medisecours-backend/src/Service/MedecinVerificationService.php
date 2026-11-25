<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\AccreditationDocument;
use App\Entity\AccreditationMedecin;
use App\Entity\Medecin;
use App\Entity\User;
use App\Entity\VerificationEvent;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;

/**
 * Contrôles automatiques et décisions du circuit d'accréditation.
 *
 * Les contrôles automatiques sont un tri : ils préparent la décision mais ne
 * certifient jamais l'authenticité d'un numéro auprès de l'Ordre. Seule une
 * personne habilitée peut confirmer la consultation du registre public, qui
 * reste la source officielle (https://onmc.app/tableau_de_lordre).
 */
final class MedecinVerificationService
{
    public const REQUIRED_DOCUMENTS = [
        AccreditationDocument::TYPE_DIPLOME,
        AccreditationDocument::TYPE_ATTESTATION_ORDRE,
        AccreditationDocument::TYPE_CNI,
        AccreditationDocument::TYPE_PHOTO,
    ];

    public const MAX_FILE_BYTES = 5_242_880;

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly NotificationService $notifications,
        private readonly EmailVerificationService $emails,
    ) {
    }

    /**
     * Normalise un numéro pour détecter les doublons : majuscules, préfixe P
     * conservé, espaces et tirets supprimés. La forme saisie reste intacte dans
     * `numeroOrdre` pour l'archivage et l'affichage.
     */
    public function normalizeNumber(string $value): string
    {
        $value = strtoupper(trim($value));
        $provisoire = str_starts_with($value, 'P');
        $core = $provisoire ? substr($value, 1) : $value;

        return ($provisoire ? 'P' : '') . str_replace([' ', "\t", '-'], '', $core);
    }

    /**
     * @return array{valid: bool, message: string, normalized: ?string, warnings: list<string>}
     */
    public function checkNumber(string $value): array
    {
        $saisie = strtoupper(trim($value));
        $valid = (bool) preg_match('/^(?:P)?[0-9 -]{1,8}\/(?:19[5-9]\d|20\d{2})$/', $saisie);
        $warnings = [];
        $normalized = null;

        if ($valid) {
            $annee = (int) substr($saisie, -4);
            if ($annee > (int) date('Y') + 1) {
                $valid = false;
            } else {
                $normalized = $this->normalizeNumber($saisie);
                if (str_starts_with($saisie, 'P')) {
                    $warnings[] = 'Numéro provisoire : confirmation humaine obligatoire.';
                }
                if (str_contains($saisie, '-')) {
                    $warnings[] = 'Numéro comportant des tirets : confirmation humaine obligatoire.';
                }
            }
        }

        return [
            'valid' => $valid,
            'message' => $valid ? 'Format conforme.' : 'Format attendu : 1234/2024 ou P1234/2024.',
            'normalized' => $normalized,
            'warnings' => $warnings,
        ];
    }

    /**
     * Contrôles automatiques avant soumission. Ne valide jamais l'authenticité
     * du numéro : la vérification auprès du registre public reste manuelle.
     *
     * @return array{missing: list<string>, errors: list<string>, warnings: list<string>, ok: bool}
     */
    public function automaticChecks(AccreditationMedecin $accreditation): array
    {
        $missing = [];
        $errors = [];
        $warnings = [];

        $documents = $this->em->getRepository(AccreditationDocument::class)->findBy(['accreditation' => $accreditation]);
        $byType = [];
        foreach ($documents as $document) {
            if ($document instanceof AccreditationDocument) {
                $byType[$document->getType()] = $document;
            }
        }
        foreach (self::REQUIRED_DOCUMENTS as $type) {
            if (!isset($byType[$type])) {
                $missing[] = $type;
            }
        }
        foreach ($documents as $document) {
            if (!$document instanceof AccreditationDocument) {
                continue;
            }
            if ($document->getStatutControle() !== 'VALIDE') {
                $errors[] = $document->getNomOriginal() . ' : ' . ($document->getNoteControle() ?? 'contrôle automatique échoué');
            }
            if ($document->getTaille() > self::MAX_FILE_BYTES) {
                $errors[] = $document->getNomOriginal() . ' : fichier trop volumineux.';
            }
            if ($document->getHashSha256() === '') {
                $errors[] = $document->getNomOriginal() . ' : empreinte manquante.';
            }
        }

        $number = $accreditation->getNumeroOrdre();
        if ($number === null || trim($number) === '') {
            $missing[] = 'NUMERO_ORDRE';
        } else {
            $check = $this->checkNumber($number);
            if (!$check['valid']) {
                $errors[] = $check['message'];
            } else {
                $accreditation->setNumeroOrdreNormalise($check['normalized']);
                foreach ($check['warnings'] as $warning) {
                    $warnings[] = $warning;
                }
            }
        }

        if ($accreditation->getDateExpiration() !== null && $accreditation->getDateExpiration() < new \DateTimeImmutable()) {
            $warnings[] = 'L’attestation est expirée.';
        }
        if ($accreditation->getVerificationOrdreStatut() === AccreditationMedecin::ORDRE_INTROUVABLE) {
            $warnings[] = 'Le numéro n’a pas été retrouvé dans le registre public.';
        }

        $duplicate = $this->em->createQueryBuilder()
            ->select('COUNT(a.id)')
            ->from(AccreditationMedecin::class, 'a')
            ->where('a.numeroOrdreNormalise = :number')
            ->andWhere('a.medecin != :medecin')
            ->setParameter('number', $accreditation->getNumeroOrdreNormalise() ?? '___')
            ->setParameter('medecin', $accreditation->getMedecin())
            ->getQuery()
            ->getSingleScalarResult();
        if ((int) $duplicate > 0) {
            $warnings[] = 'Ce numéro est déjà déclaré par un autre médecin.';
        }

        return [
            'missing' => array_values(array_unique($missing)),
            'errors' => $errors,
            'warnings' => array_values(array_unique($warnings)),
            'ok' => $missing === [] && $errors === [],
        ];
    }

    /**
     * Soumet un dossier. Les contrôles automatiques bloquent une soumission
     * incomplète, puis les administrateurs sont prévenus (base + email).
     *
     * @return array{missing: list<string>, errors: list<string>, warnings: list<string>, ok: bool}
     */
    public function submit(AccreditationMedecin $accreditation): array
    {
        $checks = $this->automaticChecks($accreditation);
        if (!$checks['ok']) {
            throw new BadRequestHttpException('Dossier incomplet : ' . implode(', ', array_merge($checks['missing'], $checks['errors'])));
        }
        $accreditation->setStatut(AccreditationMedecin::STATUT_SOUMIS)
            ->setSoumisAt(new \DateTimeImmutable())
            ->setMotifRejet(null)
            ->touch();
        $this->log($accreditation, 'SOUMISSION', 'Dossier soumis pour vérification.', null, $checks);
        $this->em->flush();

        $medecin = $accreditation->getMedecin();
        if ($medecin instanceof Medecin) {
            $nom = trim($medecin->getPrenom() . ' ' . $medecin->getNom());
            $this->notifyAdmins('accreditation_a_examiner', 'Nouvelle accréditation à examiner',
                'Dr ' . $nom . ' a soumis une accréditation en ' . $accreditation->getSpecialite() . '.',
                '/admin/accreditations');
            try {
                $this->emails->sendAccreditationSubmittedEmail($medecin, [$accreditation->getSpecialite()]);
            } catch (\Throwable) {
                // L'email ne bloque jamais la soumission.
            }
        }

        return $checks;
    }

    /**
     * Enregistre la consultation du registre public par un administrateur.
     * Aucun appel réseau n'est effectué : l'administrateur consigne la référence
     * de sa recherche et la conclusion de sa vérification manuelle.
     */
    public function recordOrderCheck(AccreditationMedecin $accreditation, string $resultat, ?string $reference, User $admin): void
    {
        if (!in_array($resultat, [AccreditationMedecin::ORDRE_VERIFIE, AccreditationMedecin::ORDRE_INTROUVABLE, AccreditationMedecin::ORDRE_NON_VERIFIE], true)) {
            throw new BadRequestHttpException('Résultat de vérification inconnu.');
        }
        $accreditation->setVerificationOrdreStatut($resultat)
            ->setVerificationOrdreReference($reference !== null ? trim(substr($reference, 0, 255)) : null)
            ->setVerificationOrdrePar($admin)
            ->setVerificationOrdreAt(new \DateTimeImmutable())
            ->touch();
        $this->log($accreditation, 'CONTROLE_REGISTRE',
            'Consultation du registre public enregistrée : ' . $resultat . '.', $admin, ['reference' => $reference]);
        $this->em->flush();
    }

    /**
     * Décision finale : validation, rejet, demande de complément ou suspension.
     * `$admin` est l'administrateur OU le manager d'établissement habilité :
     * l'auteur est tracé dans l'audit et dans l'historique du dossier.
     */
    public function decide(
        AccreditationMedecin $accreditation,
        string $decision,
        ?string $motif,
        User $admin,
        ?string $commentaire = null,
    ): void {
        if (!in_array($decision, ['VALIDE', 'REJETE', 'EN_REVUE', 'SUSPENDU'], true)) {
            throw new BadRequestHttpException('Décision inconnue.');
        }
        if ($decision === 'REJETE' && ($motif === null || trim($motif) === '')) {
            throw new BadRequestHttpException('Le motif du rejet est obligatoire.');
        }
        if ($decision === 'VALIDE' && $accreditation->getVerificationOrdreStatut() !== AccreditationMedecin::ORDRE_VERIFIE) {
            throw new BadRequestHttpException('La consultation du registre public doit être enregistrée avant la validation.');
        }

        $statut = match ($decision) {
            'VALIDE' => AccreditationMedecin::STATUT_VALIDE,
            'REJETE' => AccreditationMedecin::STATUT_REJETE,
            'SUSPENDU' => AccreditationMedecin::STATUT_SUSPENDU,
            default => AccreditationMedecin::STATUT_EN_REVUE,
        };
        $commentairePropre = $commentaire !== null && trim($commentaire) !== '' ? trim(substr($commentaire, 0, 2000)) : null;

        $accreditation->setStatut($statut)
            ->setMotifRejet($decision === 'REJETE' || $decision === 'EN_REVUE' ? $motif : null)
            ->setCommentaireAdmin($commentairePropre)
            ->setReviewedBy($admin)
            ->setReviewedAt(new \DateTimeImmutable())
            ->touch();
        $this->log($accreditation, 'DECISION', 'Décision : ' . $decision . ' par ' . trim($admin->getPrenom() . ' ' . $admin->getNom()) . '.',
            $admin, ['motif' => $motif, 'commentaire' => $commentairePropre]);
        $this->em->flush();

        if ($decision === 'VALIDE' || $decision === 'SUSPENDU') {
            $this->syncMedecin($accreditation->getMedecin());
        }

        $medecin = $accreditation->getMedecin();
        if ($medecin instanceof Medecin) {
            $titles = [
                'VALIDE' => 'Accréditation validée',
                'REJETE' => 'Accréditation refusée',
                'EN_REVUE' => 'Complément demandé sur votre accréditation',
                'SUSPENDU' => 'Accréditation suspendue',
            ];
            $this->notifications->create($medecin, 'accreditation_decision', $titles[$decision],
                $accreditation->getSpecialite() . ($motif !== null && trim($motif) !== '' ? ' : ' . $motif : null),
                '/medecin/accreditations');
            try {
                $this->emails->sendAccreditationDecisionEmail($medecin, $accreditation->getSpecialite(), $decision, $motif);
            } catch (\Throwable) {
                // L'email ne bloque jamais la décision.
            }
        }
    }

    /** Recalcule les spécialités actives et le drapeau de validation du médecin. */
    public function syncMedecin(?Medecin $medecin): void
    {
        if (!$medecin instanceof Medecin) {
            return;
        }
        $validated = $this->em->getRepository(AccreditationMedecin::class)->findBy([
            'medecin' => $medecin,
            'statut' => AccreditationMedecin::STATUT_VALIDE,
        ]);
        $specialites = [];
        foreach ($validated as $row) {
            if ($row instanceof AccreditationMedecin) {
                $specialites[] = $row->getSpecialite();
            }
        }
        $medecin->setSpecialites($specialites);
        if ($specialites !== [] && ($medecin->getSpecialite() === null || $medecin->getSpecialite() === '')) {
            $medecin->setSpecialite($specialites[0]);
        }
        // estValide reste la validation du compte (identité, contrôle administratif),
        // gérée par AdminMedecinController. Une spécialité en attente ne doit pas
        // empêcher le médecin de se connecter pour compléter son dossier.
        $this->em->flush();
    }

    public function log(AccreditationMedecin $accreditation, string $action, string $detail, ?User $user = null, array $data = []): VerificationEvent
    {
        $event = (new VerificationEvent())
            ->setAccreditation($accreditation)
            ->setAction($action)
            ->setDetail($detail)
            ->setAuteur($user)
            ->setDonnees($data);
        $this->em->persist($event);

        return $event;
    }

    /** Notifie tous les administrateurs actifs dans l'application (base + push). */
    private function notifyAdmins(string $type, string $title, string $body, string $link): void
    {
        try {
            $ids = $this->em->getConnection()->executeQuery(
                'SELECT id FROM "user" WHERE roles::text LIKE :role AND actif = true AND banni = false',
                ['role' => '%ROLE_ADMIN%'],
            )->fetchFirstColumn();
        } catch (\Throwable) {
            return;
        }
        foreach ($ids as $id) {
            try {
                $admin = $this->em->getRepository(User::class)->find($id);
                if ($admin instanceof User) {
                    $this->notifications->create($admin, $type, $title, $body, $link);
                }
            } catch (\Throwable) {
                // Une notification manquée ne bloque pas le circuit.
            }
        }
    }

    /** @return array<string, mixed> */
    public function serialize(AccreditationMedecin $accreditation): array
    {
        $documents = $this->em->getRepository(AccreditationDocument::class)->findBy(['accreditation' => $accreditation]);
        $events = $this->em->getRepository(VerificationEvent::class)->findBy(
            ['accreditation' => $accreditation],
            ['createdAt' => 'ASC'],
        );

        return [
            'id' => $accreditation->getId(),
            'specialite' => $accreditation->getSpecialite(),
            'numeroOrdre' => $accreditation->getNumeroOrdre(),
            'numeroOrdreNormalise' => $accreditation->getNumeroOrdreNormalise(),
            'typeAttestation' => $accreditation->getTypeAttestation(),
            'dateDelivrance' => $accreditation->getDateDelivrance()?->format('Y-m-d'),
            'dateExpiration' => $accreditation->getDateExpiration()?->format('Y-m-d'),
            'statut' => $accreditation->getStatut(),
            'verificationOrdreStatut' => $accreditation->getVerificationOrdreStatut(),
            'verificationOrdreReference' => $accreditation->getVerificationOrdreReference(),
            'verificationOrdreAt' => $accreditation->getVerificationOrdreAt()?->format('c'),
            'motifRejet' => $accreditation->getMotifRejet(),
            'commentaireAdmin' => $accreditation->getCommentaireAdmin(),
            'soumisAt' => $accreditation->getSoumisAt()?->format('c'),
            'reviewedAt' => $accreditation->getReviewedAt()?->format('c'),
            'createdAt' => $accreditation->getCreatedAt()->format('c'),
            'controles' => $this->automaticChecks($accreditation),
            'documents' => array_map(static fn (AccreditationDocument $document): array => [
                'id' => $document->getId(),
                'type' => $document->getType(),
                'nom' => $document->getNomOriginal(),
                'mime' => $document->getMimeType(),
                'taille' => $document->getTaille(),
                'statut' => $document->getStatutControle(),
                'note' => $document->getNoteControle(),
                'creeLe' => $document->getCreatedAt()->format('c'),
                'url' => '/api/accreditations/documents/' . $document->getId(),
            ], $documents),
            'evenements' => array_map(static fn (VerificationEvent $event): array => [
                'id' => $event->getId(),
                'action' => $event->getAction(),
                'detail' => $event->getDetail(),
                'auteur' => $event->getAuteur() ? trim($event->getAuteur()->getPrenom() . ' ' . $event->getAuteur()->getNom()) : 'Système',
                'date' => $event->getCreatedAt()->format('c'),
                'donnees' => $event->getDonnees(),
            ], $events),
        ];
    }
}
