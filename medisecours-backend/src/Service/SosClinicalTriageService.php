<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\DemandeSos;
use App\Entity\SosTrace;
use App\Entity\User;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Triage clinique rapide et réaliste d'une alerte SOS.
 *
 * Le triage ne remplace pas le jugement du médecin : il classe l'incident,
 * propose une conduite à tenir et déclenche les renforts quand la situation
 * ne peut pas attendre l'ambulance.
 */
final class SosClinicalTriageService
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly SosEmergencyService $emergency,
    ) {
    }

    /** @return array{niveau: string, recommandations: list<string>, gravite: string} */
    public function evaluate(DemandeSos $sos, array $signes): array
    {
        $conscience = strtoupper((string) ($signes['conscience'] ?? ''));
        $respiration = strtoupper((string) ($signes['respiration'] ?? ''));
        $saignement = strtoupper((string) ($signes['saignement'] ?? ''));
        $douleur = strtoupper((string) ($signes['douleur'] ?? ''));
        $mobilisation = strtoupper((string) ($signes['mobilisation'] ?? ''));
        $age = $sos->getAgePatient();
        $personneAgee = $age !== null && $age >= 65;
        $enfant = $age !== null && $age < 6;

        $recommandations = [];
        $niveau = DemandeSos::TRIAGE_VERT;

        $critiques = ['INCONSCIENT', 'ARRET_RESPIRATOIRE', 'HEMORRAGIE_MAJEURE'];
        if (in_array($conscience, $critiques, true)
            || $respiration === 'ARRET'
            || $saignement === 'HEMORRAGIE'
            || ($respiration === 'DIFFICILE' && $personneAgee)) {
            $niveau = DemandeSos::TRIAGE_ROUGE;
            $recommandations[] = 'Prise en charge médicale immédiate sur place avant tout transport.';
            $recommandations[] = 'Demander une équipe de réanimation et prévenir l’établissement le plus proche.';
        } elseif ($respiration === 'DIFFICILE' || $douleur === 'SEVERE' || $mobilisation === 'IMPOSSIBLE'
            || $sos->isUrgenceVitale() || $sos->isEnceinte() || $personneAgee || $enfant) {
            $niveau = DemandeSos::TRIAGE_ORANGE;
            $recommandations[] = 'Transporter sous surveillance médicale, avec monitorage pendant le trajet.';
            if ($personneAgee) {
                $recommandations[] = 'Patient âgé : risque de détérioration rapide, pré-alerter l’établissement receveur.';
            }
            if ($sos->isEnceinte()) {
                $recommandations[] = 'Grossesse : avis obstétrical rapide, prévoir une structure avec maternité.';
            }
        } elseif ($douleur === 'MODEREE' || $mobilisation === 'DOULOUREUSE') {
            $niveau = DemandeSos::TRIAGE_JAUNE;
            $recommandations[] = 'Transport sans délai, réévaluation à l’arrivée.';
        } else {
            $recommandations[] = 'Transport ambulance, surveillance simple.';
        }

        $description = mb_strtolower((string) $sos->getDescription());
        $specialiteConseillee = null;
        $motifsUrgents = [
            'garrot' => DemandeSos::SPECIALITE_CHIRURGIE,
            'amputation' => DemandeSos::SPECIALITE_CHIRURGIE,
            'chirurgie' => DemandeSos::SPECIALITE_CHIRURGIE,
            'greffe' => DemandeSos::SPECIALITE_CHIRURGIE,
            'brûlure' => DemandeSos::SPECIALITE_CHIRURGIE,
            'brulure' => DemandeSos::SPECIALITE_CHIRURGIE,
            'hémorragie' => DemandeSos::SPECIALITE_REANIMATION,
            'hemorragie' => DemandeSos::SPECIALITE_REANIMATION,
            'avc' => DemandeSos::SPECIALITE_NEUROLOGIE,
            'paralysie' => DemandeSos::SPECIALITE_NEUROLOGIE,
            'parole' => DemandeSos::SPECIALITE_NEUROLOGIE,
            'convulsion' => DemandeSos::SPECIALITE_REANIMATION,
            'paludisme' => DemandeSos::SPECIALITE_REANIMATION,
            'palu' => DemandeSos::SPECIALITE_REANIMATION,
            'diabète' => DemandeSos::SPECIALITE_REANIMATION,
            'diabete' => DemandeSos::SPECIALITE_REANIMATION,
            'coma' => DemandeSos::SPECIALITE_REANIMATION,
            'thoracique' => DemandeSos::SPECIALITE_CARDIOLOGIE,
            'prééclampsie' => DemandeSos::SPECIALITE_OBSTETRIQUE,
            'preeclampsie' => DemandeSos::SPECIALITE_OBSTETRIQUE,
            'grossesse' => DemandeSos::SPECIALITE_OBSTETRIQUE,
        ];
        foreach ($motifsUrgents as $mot => $specialite) {
            if (str_contains($description, $mot)) {
                $specialiteConseillee = $specialite;
                $recommandations[] = 'Déclarer une équipe ' . $specialite . ' : situation nécessitant un geste ou un avis spécialisé avant le transport.';
                if ($niveau !== DemandeSos::TRIAGE_ROUGE) {
                    $niveau = DemandeSos::TRIAGE_ROUGE;
                }
                break;
            }
        }

        if ($age === null) {
            $recommandations[] = 'Confirmer l’âge du patient : le triage est moins fiable sans cette information.';
        }
        if ($enfant && $specialiteConseillee === DemandeSos::SPECIALITE_REANIMATION) {
            $recommandations[] = 'Enfant : paludisme grave ou convulsion possible, avis pédiatrique et réanimation prioritaires.';
        }
        if ($sos->isEnceinte() && $specialiteConseillee === DemandeSos::SPECIALITE_OBSTETRIQUE) {
            $recommandations[] = 'Urgence obstétricale : prévoir une structure avec bloc et maternité.';
        }

        $gravite = $niveau === DemandeSos::TRIAGE_ROUGE ? DemandeSos::GRAVITE_CRITIQUE
            : ($niveau === DemandeSos::TRIAGE_ORANGE ? DemandeSos::GRAVITE_URGENTE : DemandeSos::GRAVITE_LEGERE);

        return [
            'niveau' => $niveau,
            'recommandations' => array_values(array_unique($recommandations)),
            'gravite' => $gravite,
            'specialiteConseillee' => $specialiteConseillee,
        ];
    }

    public function recordTriage(DemandeSos $sos, User $actor, array $signes): array
    {
        $resultat = $this->evaluate($sos, $signes);
        $sos->setSignesVitaux($signes)
            ->setRecommandations($resultat['recommandations'])
            ->setTriageNiveau($resultat['niveau'])
            ->setTriagePar($actor)
            ->setTriageAt(new \DateTimeImmutable())
            ->setTriageSource('HUMAIN')
            ->setGravite($resultat['gravite']);
        $this->em->persist((new SosTrace())
            ->setSos($sos)
            ->setAction(SosTrace::ACTION_TRIAGE)
            ->setAuteur($actor)
            ->setDetails([
                'niveau' => $resultat['niveau'], 'signes' => $signes,
                'recommandations' => $resultat['recommandations'],
            ]));
        $this->em->flush();
        $this->emergency->notifyTriage($sos, $actor);

        return $resultat;
    }

    public function requestSpecializedTeam(DemandeSos $sos, User $actor, string $specialite, string $motif): void
    {
        if (!in_array($specialite, DemandeSos::SPECIALITES, true)) {
            $specialite = DemandeSos::SPECIALITE_REANIMATION;
        }
        $sos->setBesoinEquipeSpecialisee(true)
            ->setSpecialiteRequise($specialite)
            ->setMotifSpecialisation(mb_substr($motif, 0, 1000))
            ->setEquipeSpecialiseeDemandeeAt(new \DateTimeImmutable())
            ->setTriageNiveau(DemandeSos::TRIAGE_ROUGE)
            ->setGravite(DemandeSos::GRAVITE_CRITIQUE);
        $this->em->persist((new SosTrace())
            ->setSos($sos)
            ->setAction(SosTrace::ACTION_EQUIPE_SPECIALISEE)
            ->setAuteur($actor)
            ->setDetails(['specialite' => $specialite, 'motif' => mb_substr($motif, 0, 1000)]));
        $this->em->flush();
        $this->emergency->notifySpecializedTeam($sos, $actor);
        $this->emergency->notifySpecialists($sos, $specialite, $actor);
        $this->emergency->sendItinerary($sos, $actor);
    }

    public function markTeamOnSite(DemandeSos $sos, User $actor): void
    {
        $sos->setEquipeSpecialiseeSurPlaceAt($sos->getEquipeSpecialiseeSurPlaceAt() ?? new \DateTimeImmutable());
        $this->em->persist((new SosTrace())
            ->setSos($sos)
            ->setAction(SosTrace::ACTION_EQUIPE_SUR_PLACE)
            ->setAuteur($actor));
        $this->em->flush();
        $this->emergency->notifyHandover($sos, $actor);
    }

    public function reportDeterioration(DemandeSos $sos, User $actor, array $signes, string $note): void
    {
        $deterioration = [
            'date' => (new \DateTimeImmutable())->format('c'),
            'etape' => 'TRANSPORT',
            'signes' => $signes,
            'note' => mb_substr($note, 0, 1000),
            'auteur' => trim($actor->getPrenom() . ' ' . $actor->getNom()),
        ];
        $sos->setDeterioration($deterioration)
            ->setTriageNiveau(DemandeSos::TRIAGE_ROUGE)
            ->setGravite(DemandeSos::GRAVITE_CRITIQUE);
        $this->em->persist((new SosTrace())
            ->setSos($sos)
            ->setAction(SosTrace::ACTION_DETERIORATION)
            ->setAuteur($actor)
            ->setDetails($deterioration));
        $this->em->flush();
        $this->emergency->notifyDeterioration($sos, $actor);
    }

    public function handoverToAmbulance(DemandeSos $sos, User $actor, string $note): void
    {
        $sos->setRemiseAmbulanceAt($sos->getRemiseAmbulanceAt() ?? new \DateTimeImmutable())
            ->setNoteIntervention(mb_substr($note, 0, 1000));
        $this->em->persist((new SosTrace())
            ->setSos($sos)
            ->setAction(SosTrace::ACTION_REMISE_AMBULANCE)
            ->setAuteur($actor)
            ->setDetails(['note' => mb_substr($note, 0, 1000)]));
        $this->em->flush();
        $this->emergency->notifyHandover($sos, $actor);
    }
}
