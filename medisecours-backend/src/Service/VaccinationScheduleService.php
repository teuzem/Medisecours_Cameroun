<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\Grossesse;
use App\Entity\VaccinationEnfant;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Génération et administration du calendrier vaccinal EPI Cameroun d'un
 * nouveau-né.
 *
 * Le calendrier est matérialisé en base (table vaccination_enfant) dès
 * l'enregistrement de l'accouchement : une ligne par dose attendue du
 * catalogue (VaccinationSchedule::CATALOGUE), avec la date prévue calculée
 * depuis la date de naissance. Les doses données à la naissance (BCG, OPV-0,
 * hépatite B) sont marquées administrées si la sage-femme les a cochées
 * pendant l'accouchement.
 */
final class VaccinationScheduleService
{
    public function __construct(private readonly EntityManagerInterface $em)
    {
    }

    /**
     * Crée les doses manquantes du calendrier pour la grossesse donnée.
     * Idempotent : rejouable sans créer de doublon.
     *
     * @return int nombre de doses créées
     */
    public function generateForGrossesse(Grossesse $grossesse): int
    {
        $dateNaissance = $grossesse->getDateAccouchement();
        if ($dateNaissance === null) {
            return 0;
        }
        $dateNaissanceJour = $dateNaissance->setTime(0, 0, 0);

        $existantes = $this->em->getRepository(VaccinationEnfant::class)->findBy(['grossesse' => $grossesse]);
        $codesExistants = [];
        foreach ($existantes as $existante) {
            $codesExistants[$existante->getVaccinCode()] = true;
        }

        $centre = $grossesse->getCentre();
        $creees = 0;

        foreach (VaccinationSchedule::CATALOGUE as $entree) {
            if (isset($codesExistants[$entree['code']])) {
                continue;
            }

            $dose = (new VaccinationEnfant())
                ->setGrossesse($grossesse)
                ->setVaccinCode($entree['code'])
                ->setVaccinLabel($entree['label'])
                ->setAgeJours($entree['ageJours'])
                ->setAgeLabel($entree['ageLabel'])
                ->setDatePrevue(VaccinationSchedule::datePrevue($dateNaissanceJour, $entree['ageJours']))
                ->setStatut(VaccinationEnfant::STATUT_PREVUE);

            if ($centre !== null) {
                $dose->setCentre($centre);
            }

            $this->em->persist($dose);
            $creees++;
        }

        return $creees;
    }

    /**
     * Marque comme administrées les doses de naissance cochées (BCG, OPV-0,
     * hépatite B) lors de l'accouchement.
     */
    public function markBirthDoses(Grossesse $grossesse, ?\DateTimeImmutable $dateAdministration = null): int
    {
        $dateAccouchement = $dateAdministration ?? $grossesse->getDateAccouchement();
        if ($dateAccouchement === null) {
            return 0;
        }
        $jour = $dateAccouchement->setTime(0, 0, 0);

        $mapping = [
            'BCG' => $grossesse->isVaccinBcg(),
            'OPV0' => $grossesse->isVaccinPolioZero(),
            'HEPB0' => $grossesse->isVaccinHepatiteB(),
        ];

        $marquees = 0;
        foreach ($mapping as $code => $administre) {
            if ($administre !== true) {
                continue;
            }
            $dose = $this->em->getRepository(VaccinationEnfant::class)->findOneBy([
                'grossesse' => $grossesse,
                'vaccinCode' => $code,
            ]);
            if ($dose === null || $dose->isAdministree()) {
                continue;
            }
            $dose->setStatut(VaccinationEnfant::STATUT_ADMINISTREE)
                ->setDateAdministration($jour);
            $marquees++;
        }

        return $marquees;
    }
}
