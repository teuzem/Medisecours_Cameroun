<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\DocumentValidation;
use App\Entity\EtablissementEquipe;
use App\Entity\PersonnelSante;
use App\Entity\PersonnelVerificationEvent;
use App\Entity\User;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;

/**
 * Circuit de vérification des personnels de santé.
 *
 * Le manager de l'établissement est l'autorité qui valide définitivement
 * chaque membre. Les administrateurs disposent du même circuit pour centraliser
 * et reprendre la main. Les contrôles automatiques ne remplacent jamais la
 * consultation manuelle du registre.
 */
final class PersonnelVerificationService
{
    public const REQUIRED_TYPES = [
        DocumentValidation::TYPE_DIPLOME,
        DocumentValidation::TYPE_CARMED,
    ];

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly NotificationService $notifications,
        private readonly EmailVerificationService $emails,
    ) {
    }

    /** @return array{valid: bool, message: string, normalized: ?string, warnings: list<string>} */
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
                $normalized = strtoupper(str_replace([' ', "\t", '-'], '', $saisie));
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

    /** @return array{missing: list<string>, errors: list<string>, warnings: list<string>, ok: bool} */
    public function checks(PersonnelSante $personnel): array
    {
        $documents = $this->em->getRepository(DocumentValidation::class)->findBy(['personnel' => $personnel]);
        $byType = [];
        foreach ($documents as $document) {
            if ($document instanceof DocumentValidation) {
                $byType[$document->getTypeDocument()] = ($byType[$document->getTypeDocument()] ?? 0) + 1;
            }
        }

        $missing = [];
        $errors = [];
        $warnings = [];
        foreach (self::REQUIRED_TYPES as $type) {
            if (empty($byType[$type])) {
                $missing[] = $type;
            }
        }
        if ($documents === []) {
            $missing[] = 'DOCUMENT';
        }
        foreach ($documents as $document) {
            if (!$document instanceof DocumentValidation || $document->getStatut() === DocumentValidation::STATUT_REJETE) {
                continue;
            }
            if (!is_string($document->getFichierData()) || !str_starts_with($document->getFichierData(), 'data:')) {
                $errors[] = ($document->getTitre() ?: $document->getTypeDocument()) . ' : fichier illisible.';
            }
        }

        $number = $personnel->getNumeroOrdre();
        if ($number !== null && trim($number) !== '') {
            $check = $this->checkNumber($number);
            if (!$check['valid']) {
                $errors[] = $check['message'];
            } else {
                $personnel->setNumeroOrdreNormalise($check['normalized']);
                foreach ($check['warnings'] as $warning) {
                    $warnings[] = $warning;
                }
                $duplicate = (int) $this->em->createQueryBuilder()
                    ->select('COUNT(p.id)')
                    ->from(PersonnelSante::class, 'p')
                    ->where('p.numeroOrdreNormalise = :number')
                    ->andWhere('p.id != :id')
                    ->setParameter('number', $check['normalized'])
                    ->setParameter('id', $personnel->getId())
                    ->getQuery()->getSingleScalarResult();
                if ($duplicate > 0) {
                    $warnings[] = 'Ce numéro est déjà déclaré par un autre membre du personnel.';
                }
            }
        } else {
            $warnings[] = 'Numéro d’ordre non renseigné.';
        }

        if ($personnel->getVerificationOrdreStatut() === PersonnelSante::ORDRE_INTROUVABLE) {
            $warnings[] = 'Le numéro n’a pas été retrouvé dans le registre.';
        }

        return [
            'missing' => array_values(array_unique($missing)),
            'errors' => $errors,
            'warnings' => array_values(array_unique($warnings)),
            'ok' => $missing === [] && $errors === [],
        ];
    }

    public function recordOrderCheck(PersonnelSante $personnel, string $resultat, ?string $reference, User $user): void
    {
        if (!in_array($resultat, [PersonnelSante::ORDRE_VERIFIE, PersonnelSante::ORDRE_INTROUVABLE, PersonnelSante::ORDRE_NON_VERIFIE], true)) {
            throw new BadRequestHttpException('Résultat de vérification inconnu.');
        }
        $personnel->setVerificationOrdreStatut($resultat)
            ->setVerificationOrdreReference($reference !== null ? trim(substr($reference, 0, 255)) : null)
            ->setVerificationOrdrePar($user)
            ->setVerificationOrdreAt(new \DateTimeImmutable());
        $this->log($personnel, 'CONTROLE_REGISTRE', 'Consultation du registre enregistrée : ' . $resultat . '.', $user, ['reference' => $reference]);
        $this->em->flush();
    }

    /** Décision finale du manager ou de l'administrateur. */
    public function decide(PersonnelSante $personnel, string $decision, ?string $motif, User $user, ?string $commentaire = null): void
    {
        if (!in_array($decision, ['VALIDE', 'REJETE', 'EN_REVUE', 'SUSPENDU'], true)) {
            throw new BadRequestHttpException('Décision inconnue.');
        }
        if (in_array($decision, ['REJETE', 'EN_REVUE'], true) && ($motif === null || trim($motif) === '')) {
            throw new BadRequestHttpException('Le motif est obligatoire.');
        }
        if ($this->checks($personnel)['ok'] === false && $decision === 'VALIDE') {
            throw new BadRequestHttpException('Dossier incomplet : ' . implode(', ', array_merge(
                $this->checks($personnel)['missing'], $this->checks($personnel)['errors']
            )));
        }

        $statut = match ($decision) {
            'VALIDE' => PersonnelSante::VALIDATION_VALIDE,
            'REJETE' => PersonnelSante::VALIDATION_REJETE,
            'SUSPENDU' => PersonnelSante::VALIDATION_SUSPENDU,
            default => PersonnelSante::VALIDATION_EN_REVUE,
        };
        $personnel->setStatutValidation($statut)
            ->setValidationMotif(in_array($decision, ['REJETE', 'EN_REVUE'], true) ? $motif : null)
            ->setCommentaireAdmin($commentaire !== null && trim($commentaire) !== '' ? trim(substr($commentaire, 0, 2000)) : null)
            ->setValidatedBy($user)
            ->setValidatedAt(new \DateTimeImmutable())
            ->setReviewedAt(new \DateTimeImmutable());

        if ($decision === 'VALIDE') {
            foreach ($this->em->getRepository(DocumentValidation::class)->findBy(['personnel' => $personnel]) as $document) {
                if ($document instanceof DocumentValidation && $document->getStatut() !== DocumentValidation::STATUT_REJETE) {
                    $document->setStatut(DocumentValidation::STATUT_VALIDE)
                        ->setValidatedBy($user)
                        ->setValidatedAt(new \DateTimeImmutable());
                }
            }
        }

        $centre = $personnel->getEtablissement();
        if ($centre !== null) {
            $equipe = $this->em->getRepository(EtablissementEquipe::class)->findOneBy([
                'user' => $personnel, 'etablissement' => $centre,
            ]);
            if (!$equipe instanceof EtablissementEquipe) {
                $equipe = (new EtablissementEquipe())
                    ->setUser($personnel)
                    ->setEtablissement($centre)
                    ->setRole(PersonnelSante::ROLE_EQUIPE_MAP[$personnel->getTypePersonnel()] ?? 'LECTURE');
                $this->em->persist($equipe);
            }
            $equipe->setStatut($decision === 'VALIDE' ? 'ACTIF' : 'REVOQUE')
                ->setUpdatedAt(new \DateTimeImmutable());
        }

        $this->log($personnel, 'DECISION', 'Décision : ' . $decision . ' par ' . trim($user->getPrenom() . ' ' . $user->getNom()) . '.',
            $user, ['motif' => $motif, 'commentaire' => $commentaire]);
        $this->em->flush();

        $titles = [
            'VALIDE' => 'Compte personnel validé',
            'REJETE' => 'Compte personnel refusé',
            'EN_REVUE' => 'Complément demandé sur votre dossier',
            'SUSPENDU' => 'Compte personnel suspendu',
        ];
        $this->notifications->create($personnel, 'PERSONNEL', $titles[$decision],
            $motif ?? $commentaire ?? '', '/personnel');
        try {
            if ($decision === 'VALIDE') {
                $this->emails->sendPersonnelValidatedEmail($personnel, $centre?->getNom() ?? 'votre établissement',
                    $centre, $user, 'VAL-' . $personnel->getId() . '-' . (new \DateTimeImmutable())->format('Ymd'));
            } elseif ($decision === 'REJETE') {
                $this->emails->sendPersonnelRejectedEmail($personnel, $centre?->getNom() ?? 'votre établissement',
                    $motif ?? '', $centre, $user, 'REJ-' . $personnel->getId() . '-' . (new \DateTimeImmutable())->format('Ymd'));
            }
        } catch (\Throwable) {
            // L'email ne bloque jamais la décision.
        }
    }

    public function log(PersonnelSante $personnel, string $action, string $detail, ?User $user = null, array $data = []): PersonnelVerificationEvent
    {
        $event = (new PersonnelVerificationEvent())
            ->setPersonnel($personnel)
            ->setAction($action)
            ->setDetail($detail)
            ->setAuteur($user)
            ->setDonnees($data);
        $this->em->persist($event);

        return $event;
    }

    /** @return array<string, mixed> */
    public function serialize(PersonnelSante $personnel): array
    {
        $documents = $this->em->getRepository(DocumentValidation::class)->findBy(
            ['personnel' => $personnel], ['createdAt' => 'DESC']
        );
        $events = $this->em->getRepository(PersonnelVerificationEvent::class)->findBy(
            ['personnel' => $personnel], ['createdAt' => 'ASC']
        );

        return [
            'id' => (string) $personnel->getId(),
            'nom' => trim($personnel->getPrenom() . ' ' . $personnel->getNom()),
            'prenom' => $personnel->getPrenom(),
            'email' => $personnel->getEmail(),
            'telephone' => $personnel->getTelephone(),
            'typePersonnel' => $personnel->getTypePersonnel(),
            'fonction' => $personnel->getFonction(),
            'numeroOrdre' => $personnel->getNumeroOrdre(),
            'numeroOrdreNormalise' => $personnel->getNumeroOrdreNormalise(),
            'statutValidation' => $personnel->getStatutValidation(),
            'validationMotif' => $personnel->getValidationMotif(),
            'commentaireAdmin' => $personnel->getCommentaireAdmin(),
            'verificationOrdreStatut' => $personnel->getVerificationOrdreStatut(),
            'verificationOrdreReference' => $personnel->getVerificationOrdreReference(),
            'verificationOrdreAt' => $personnel->getVerificationOrdreAt()?->format('c'),
            'validatedAt' => $personnel->getValidatedAt()?->format('c'),
            'soumisAt' => $personnel->getSoumisAt()?->format('c'),
            'reviewedAt' => $personnel->getReviewedAt()?->format('c'),
            'createdAt' => $personnel->getCreatedAt()?->format('c'),
            'controles' => $this->checks($personnel),
            'etablissement' => $personnel->getEtablissement() ? [
                'id' => $personnel->getEtablissement()->getId(),
                'nom' => $personnel->getEtablissement()->getNom(),
                'ville' => $personnel->getEtablissement()->getVille(),
            ] : null,
            'documents' => array_map(static fn (DocumentValidation $document): array => [
                'id' => $document->getId(),
                'type' => $document->getTypeDocument(),
                'titre' => $document->getTitre(),
                'nom' => $document->getOriginalName(),
                'statut' => $document->getStatut(),
                'motif' => $document->getMotif(),
                'creeLe' => $document->getCreatedAt()->format('c'),
                'valideLe' => $document->getValidatedAt()?->format('c'),
                'url' => '/api/personnel/documents/' . $document->getId() . '/file',
            ], $documents),
            'evenements' => array_map(static fn (PersonnelVerificationEvent $event): array => [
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
