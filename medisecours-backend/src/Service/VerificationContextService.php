<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\AccreditationMedecin;
use App\Entity\AffiliationMedecin;
use App\Entity\Medecin;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Contexte complet d'un médecin pour l'instruction : toutes ses spécialités,
 * tous ses dossiers d'accréditation et toutes ses structures d'affiliation.
 *
 * Un même profil peut exercer plusieurs spécialités dans plusieurs
 * établissements : le décideur doit voir l'ensemble avant de statuer.
 */
final class VerificationContextService
{
    public function __construct(private readonly EntityManagerInterface $em)
    {
    }

    /** @return array<string, mixed> */
    public function forMedecin(Medecin $medecin): array
    {
        $dossiers = $this->em->getRepository(AccreditationMedecin::class)->findBy(
            ['medecin' => $medecin],
            ['createdAt' => 'DESC'],
        );
        $affiliations = $this->em->getRepository(AffiliationMedecin::class)->findByMedecin($medecin);

        $comptes = array_fill_keys(AccreditationMedecin::STATUTS, 0);
        $specialites = [];
        foreach ($dossiers as $dossier) {
            if (!$dossier instanceof AccreditationMedecin) {
                continue;
            }
            $statut = $dossier->getStatut();
            $comptes[$statut] = ($comptes[$statut] ?? 0) + 1;
            $specialites[] = [
                'id' => $dossier->getId(),
                'specialite' => $dossier->getSpecialite(),
                'statut' => $statut,
                'numeroOrdre' => $dossier->getNumeroOrdre(),
                'verificationOrdreStatut' => $dossier->getVerificationOrdreStatut(),
                'soumisAt' => $dossier->getSoumisAt()?->format('c'),
                'documents' => count($this->em->getRepository(\App\Entity\AccreditationDocument::class)
                    ->findBy(['accreditation' => $dossier])),
            ];
        }

        $structures = [];
        foreach ($affiliations as $affiliation) {
            if (!$affiliation instanceof AffiliationMedecin) {
                continue;
            }
            $centre = $affiliation->getEtablissement();
            $structures[] = [
                'id' => $affiliation->getId(),
                'statut' => $affiliation->getStatut(),
                'fonction' => $affiliation->getFonction(),
                'salle' => $affiliation->getSalle(),
                'teleconsultation' => $affiliation->isTeleconsultation(),
                'etablissementId' => $centre?->getId(),
                'etablissementNom' => $centre?->getNom(),
                'etablissementVille' => $centre?->getVille(),
                'actif' => $medecin->getEtablissementActif()?->getId() === $centre?->getId(),
            ];
        }

        return [
            'specialites' => $medecin->getSpecialites(),
            'specialite' => $medecin->getSpecialite(),
            'numeroOrdre' => $medecin->getNumeroOrdre(),
            'etablissementActifId' => $medecin->getEtablissementActif()?->getId(),
            'dossiers' => $specialites,
            'structures' => $structures,
            'comptes' => $comptes,
        ];
    }
}
