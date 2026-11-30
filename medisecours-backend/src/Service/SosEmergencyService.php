<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\CentreDeSante;
use App\Entity\Conversation;
use App\Entity\DemandeSos;
use App\Entity\EtablissementEquipe;
use App\Entity\Hospitalisation;
use App\Entity\Message;
use App\Entity\Patient;
use App\Entity\SosTrace;
use App\Entity\User;
use App\Message\WebSocketNotification;
use App\Repository\CentreDeSanteRepository;
use App\Repository\ConversationRepository;
use App\Service\Mailer\EmailBrand;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Messenger\MessageBusInterface;

/**
 * Circuit d'urgence complet : notifications, itinéraires, relais et admission.
 *
 * Une seule alerte SOS reste la source de vérité ; chaque étape est tracée,
 * notifiée (in-app + Web Push + email) et visible dans la conversation SOS.
 */
final class SosEmergencyService
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly NotificationService $notifications,
        private readonly EmailVerificationService $emails,
        private readonly CentreDeSanteRepository $centres,
        private readonly ConversationRepository $conversations,
        private readonly MessageBusInterface $bus,
    ) {
    }

    /** @return list<User> */
    public function audience(DemandeSos $sos): array
    {
        $users = [];
        $add = static function (?User $user) use (&$users): void {
            if ($user instanceof User && !isset($users[(string) $user->getId()])) {
                $users[(string) $user->getId()] = $user;
            }
        };

        $add($sos->getUser());
        $add($sos->getVerifiePar());
        $add($sos->getPrisEnChargePar());

        $centre = $sos->getEtablissement();
        if ($centre !== null) {
            foreach ($this->em->getRepository(EtablissementEquipe::class)->findBy([
                'etablissement' => $centre, 'statut' => 'ACTIF',
            ]) as $member) {
                if ($member instanceof EtablissementEquipe) {
                    $add($member->getUser());
                }
            }
        }

        foreach ($this->admins() as $admin) {
            $add($admin);
        }

        return array_values($users);
    }

    public function notifyCreation(DemandeSos $sos, ?User $actor): void
    {
        // L'email de création est déjà envoyé par DemandeSosProcessor : on ajoute
        // uniquement la notification in-app et le Web Push.
        $this->broadcast($sos, 'sos_creee', 'Alerte SOS reçue',
            $this->summary($sos), '/espace-etablissement', $actor, false);
    }

    public function notifyVerified(DemandeSos $sos, User $actor, string $decision): void
    {
        $title = $decision === 'REEL' ? 'Alerte SOS confirmée · sirène enclenchée' : 'Alerte SOS classée fausse';
        $this->broadcast($sos, 'sos_notification', $title, $this->summary($sos),
            $this->actorLink($actor), $actor, true);
        if ($decision === 'REEL') {
            $this->sendItinerary($sos, $actor);
        }
    }

    public function notifyTakenOver(DemandeSos $sos, User $actor): void
    {
        $this->broadcast($sos, 'sos_notification', 'Alerte SOS prise en charge',
            trim($actor->getPrenom() . ' ' . $actor->getNom()) . ' est en route.', $this->actorLink($actor), $actor, true);
        $this->sendItinerary($sos, $actor);
    }

    public function notifyProgress(DemandeSos $sos, User $actor, string $etape): void
    {
        $labels = ['DEPART' => 'Le secours est parti', 'SUR_PLACE' => 'Le secours est sur place', 'TRANSPORT' => 'Le patient est à bord'];
        $this->broadcast($sos, 'sos_suivi', $labels[$etape] ?? 'Avancement SOS',
            $this->summary($sos), '/sos', $actor, false);
    }

    public function notifyClosed(DemandeSos $sos, User $actor): void
    {
        $this->broadcast($sos, 'sos_notification', 'Alerte SOS terminée',
            $this->summary($sos), '/sos', $actor, true);
    }

    public function notifyRelayed(DemandeSos $sos, User $actor, CentreDeSante $newCentre, ?CentreDeSante $oldCentre = null): void
    {
        $this->broadcast($sos, 'sos_notification', 'Alerte SOS relayée',
            'Nouveau centre : ' . $newCentre->getNom() . '. ' . $this->summary($sos),
            '/espace-etablissement', $actor, true);

        // Ancien poste : on coupe la sirène immédiatement.
        if ($oldCentre !== null) {
            $this->bus->dispatch(new WebSocketNotification(
                event: 'sos_sirene_stop',
                payload: ['sosId' => $sos->getId(), 'etablissementId' => $oldCentre->getId()],
                targetUserIds: $this->teamUserIds($oldCentre),
            ));
        }
        // Nouveau poste : la sirène est réarmée car l'alerte reste vérifiée.
        $this->bus->dispatch(new WebSocketNotification(
            event: 'sos_verifiee',
            payload: [
                'id' => $sos->getId(), 'sosId' => $sos->getId(),
                'sireneActive' => $sos->isSireneActive(),
                'relayee' => true, 'etablissementId' => $newCentre->getId(),
                'description' => $sos->getDescription(),
            ],
            targetUserIds: $this->teamUserIds($newCentre),
        ));
    }

    /** @return list<string> */
    private function teamUserIds(?CentreDeSante $centre): array
    {
        if ($centre === null) {
            return [];
        }
        $ids = [];
        foreach ($this->em->getRepository(EtablissementEquipe::class)->findBy([
            'etablissement' => $centre, 'statut' => 'ACTIF',
        ]) as $member) {
            if ($member instanceof EtablissementEquipe && $member->getUser() !== null) {
                $ids[] = (string) $member->getUser()->getId();
            }
        }

        return array_values(array_unique($ids));
    }

    public function notifyProof(DemandeSos $sos, User $actor): void
    {
        $this->broadcast($sos, 'sos_notification', 'Nouvelle preuve d’incident',
            $this->summary($sos), $this->actorLink($actor), $actor, true);
    }

    public function notifyAdmitted(DemandeSos $sos, User $actor, Hospitalisation $hospitalisation): void
    {
        $this->broadcast($sos, 'sos_notification', 'Patient admis à l’établissement',
            'Référence ' . $hospitalisation->getNumero() . ' · ' . $this->summary($sos),
            '/espace-etablissement', $actor, true);
    }

    public function notifyTriage(DemandeSos $sos, User $actor): void
    {
        $niveau = $sos->getTriageNiveau();
        $this->broadcast($sos, 'sos_notification', 'Triage clinique enregistré · ' . $niveau,
            $this->summary($sos), $this->actorLink($actor), $actor, true);
    }

    public function notifySpecializedTeam(DemandeSos $sos, User $actor): void
    {
        $this->broadcast($sos, 'sos_notification', 'Équipe spécialisée demandée sur place',
            ($sos->getSpecialiteRequise() ?? 'Spécialiste') . ' · ' . $this->summary($sos),
            $this->actorLink($actor), $actor, true);
    }

    public function notifyDeterioration(DemandeSos $sos, User $actor): void
    {
        $this->broadcast($sos, 'sos_notification', 'Détérioration signalée pendant le transport',
            $this->summary($sos), $this->actorLink($actor), $actor, true);
        $this->sendItinerary($sos, $actor);
    }

    public function notifyHandover(DemandeSos $sos, User $actor): void
    {
        $this->broadcast($sos, 'sos_notification', 'Remise du patient à l’ambulance',
            $this->summary($sos), $this->actorLink($actor), $actor, true);
    }

    /** Prévient directement les médecins de la spécialité demandée. */
    public function notifySpecialists(DemandeSos $sos, string $specialite, User $actor): void
    {
        $medecins = $this->em->getRepository(\App\Entity\Medecin::class)->findAll();
        $link = '/medecin/alertes';
        foreach ($medecins as $medecin) {
            if (!$medecin instanceof \App\Entity\Medecin || !$medecin->isEstValide() || !$medecin->isSosAlertesActive()) {
                continue;
            }
            $specialites = array_map('strtoupper', $medecin->getSpecialites() ?? []);
            $principale = strtoupper((string) $medecin->getSpecialite());
            if (!in_array(strtoupper($specialite), $specialites, true) && $principale !== strtoupper($specialite)) {
                continue;
            }
            if ($medecin->getId() === $actor->getId()) {
                continue;
            }
            $this->notifications->create($medecin, 'sos_specialiste', 'renfort ' . $specialite . ' demandé sur place',
                'Alerte SOS #' . $sos->getId() . ' · ' . $this->summary($sos), $link,
                ['tag' => 'sos-specialiste-' . $sos->getId(), 'url' => $link, 'requireInteraction' => true]);
            try {
                $this->emails->sendWorkflowEmail(
                    $medecin,
                    'Renfort ' . $specialite . ' demandé sur place',
                    \App\Service\Mailer\EmailBrand::strong('Votre spécialité est requise sur une alerte SOS.'),
                    $this->summary($sos), $link, 'Voir l’alerte',
                    "Bonjour,\n\nUne équipe " . $specialite . " est demandée sur place pour l'alerte SOS #" . $sos->getId() . ".\n",
                    'warning',
                );
            } catch (\Throwable) {
            }
        }
    }

    public function itineraryUrl(?float $fromLat, ?float $fromLng, float $toLat, float $toLng): string
    {
        $params = [
            'api' => '1',
            'destination' => $toLat . ',' . $toLng,
            'travelmode' => 'driving',
        ];
        if ($fromLat !== null && $fromLng !== null) {
            $params['origin'] = $fromLat . ',' . $fromLng;
        }

        return 'https://www.google.com/maps/dir/?' . http_build_query($params);
    }

    /** @return array{conversationId: int, url: string} */
    public function sendItinerary(DemandeSos $sos, User $actor): array
    {
        $originLat = $actor->getLatitude();
        $originLng = $actor->getLongitude();
        $url = $this->itineraryUrl(
            $originLat !== null && $originLng !== null ? (float) $originLat : null,
            $originLat !== null && $originLng !== null ? (float) $originLng : null,
            (float) $sos->getLatitude(),
            (float) $sos->getLongitude(),
        );

        $conversation = $this->conversations->findOneBy(['sos' => $sos, 'type' => Conversation::TYPE_SOS]);
        if (!$conversation instanceof Conversation) {
            $conversation = (new Conversation())
                ->setType(Conversation::TYPE_SOS)
                ->setTitre('Alerte SOS #' . $sos->getId())
                ->setSos($sos)
                ->setContexteKey('sos|' . $sos->getId())
                ->setShareToken(bin2hex(random_bytes(16)));
            foreach ($this->audience($sos) as $member) {
                $conversation->addParticipant($member);
            }
            $this->em->persist($conversation);
        }

        $message = (new Message())
            ->setUuid(\Symfony\Component\Uid\Uuid::v4()->toRfc4122())
            ->setConversation($conversation)
            ->setExpediteur($actor)
            ->setTypeMessage(Message::TYPE_TEXTE)
            ->setStatut(Message::STATUT_ENVOYE)
            ->setContenu('Itinéraire le plus rapide vers le patient : ' . $url)
            ->setPayload(['kind' => 'sos_itinerary', 'url' => $url, 'sosId' => $sos->getId()]);
        $this->em->persist($message);
        $conversation->setUpdatedAt(new \DateTimeImmutable())->setDernierMessage($message);
        $this->em->persist((new SosTrace())
            ->setSos($sos)
            ->setAction(SosTrace::ACTION_ITINERAIRE)
            ->setAuteur($actor)
            ->setDetails(['url' => $url, 'conversationId' => $conversation->getId()]));
        $this->em->flush();

        $this->bus->dispatch(new WebSocketNotification(
            event: 'new_message',
            payload: [
                'id' => $message->getId(), 'uuid' => $message->getUuid(),
                'contenu' => $message->getContenu(), 'typeMessage' => $message->getTypeMessage(),
                'conversationId' => (string) $conversation->getId(),
                'expediteur' => ['id' => (string) $actor->getId(), 'nom' => $actor->getNom(), 'prenom' => $actor->getPrenom()],
            ],
            targetUserIds: array_values(array_map(static fn (User $u): string => (string) $u->getId(), $this->audience($sos))),
        ));

        foreach ($this->audience($sos) as $recipient) {
            if ($recipient->getId() === $actor->getId()) {
                continue;
            }
            $this->emails->sendWorkflowEmail(
                $recipient,
                'Itinéraire SOS #' . $sos->getId(),
                EmailBrand::strong('Itinéraire vers le patient') . ' : ' . EmailBrand::escape($sos->getNom() ?? 'Patient'),
                $this->summary($sos),
                '/medecin/messages?conversation=' . $conversation->getId(),
                'Ouvrir la conversation',
                "Bonjour,\n\nVoici l'itinéraire le plus rapide vers le patient :\n{$url}\n",
                'warning',
            );
        }

        return ['conversationId' => (int) $conversation->getId(), 'url' => $url];
    }

    /** @return list<array<string, mixed>> */
    public function nearby(DemandeSos $sos, int $limit = 6, float $rayon = 50): array
    {
        $centres = $this->centres->findProches((float) $sos->getLatitude(), (float) $sos->getLongitude(), $rayon, $limit);
        $rows = [];
        foreach ($centres as $centre) {
            if (!$centre instanceof CentreDeSante) {
                continue;
            }
            $rows[] = [
                'id' => $centre->getId(),
                'nom' => $centre->getNom(),
                'ville' => $centre->getVille(),
                'type' => $centre->getType(),
                'telephone' => $centre->getTelephone(),
                'distanceKm' => $centre->getDistance(),
                'latitude' => $centre->getLatitude(),
                'longitude' => $centre->getLongitude(),
                'itineraire' => $this->itineraryUrl(
                    (float) $sos->getLatitude(), (float) $sos->getLongitude(),
                    (float) $centre->getLatitude(), (float) $centre->getLongitude(),
                ),
            ];
        }

        return $rows;
    }

    public function admit(DemandeSos $sos, User $actor, ?int $centreId, ?string $motif): Hospitalisation
    {
        $centre = $centreId ? $this->em->getRepository(CentreDeSante::class)->find($centreId) : $sos->getEtablissement();
        if (!$centre instanceof CentreDeSante) {
            throw new \InvalidArgumentException('Établissement d’admission introuvable.');
        }

        $patient = $sos->getUser();
        $hospitalisation = (new Hospitalisation())
            ->setCentre($centre)
            ->setNumero('SOS-' . $sos->getId() . '-' . (new \DateTimeImmutable())->format('YmdHis'))
            ->setPatient($patient instanceof Patient ? $patient : null)
            ->setStatut(Hospitalisation::STATUT_ADMIS)
            ->setModeEntree(Hospitalisation::MODE_URGENCE)
            ->setProvenance('Alerte SOS #' . $sos->getId())
            ->setMotif($motif ?: ('SOS ' . $sos->getGravite() . ' · ' . (string) $sos->getDescription()))
            ->setDateAdmission(new \DateTimeImmutable());
        $this->em->persist($hospitalisation);

        $sos->setStatut('TRAITEE')
            ->setSireneActive(false)
            ->setResoluAt(new \DateTimeImmutable());
        $this->em->persist((new SosTrace())
            ->setSos($sos)
            ->setAction(SosTrace::ACTION_ADMIS)
            ->setAuteur($actor)
            ->setDetails(['hospitalisationId' => $hospitalisation->getId(), 'etablissementId' => $centre->getId()]));
        $this->em->flush();
        $this->notifyAdmitted($sos, $actor, $hospitalisation);

        return $hospitalisation;
    }

    // ---------- Helpers ----------

    private function broadcast(DemandeSos $sos, string $type, string $title, string $body, string $link, ?User $actor, bool $email): void
    {
        foreach ($this->audience($sos) as $recipient) {
            if ($actor !== null && $recipient->getId() === $actor->getId()) {
                continue;
            }
            $this->notifications->create($recipient, $type, $title, $body, $link,
                ['tag' => 'sos-' . $sos->getId() . '-' . $type, 'url' => $link, 'requireInteraction' => true]);
            if ($email) {
                $this->emails->sendWorkflowEmail(
                    $recipient, $title, EmailBrand::strong($title), $body, $link, 'Ouvrir le suivi',
                    "Bonjour,\n\n{$title}\n{$body}", 'warning',
                );
            }
        }
    }

    private function summary(DemandeSos $sos): string
    {
        return 'Réf. #' . $sos->getId() . ' · ' . $sos->getGravite()
            . ' · ' . ($sos->getNom() ?? 'Patient')
            . ' · ' . round((float) $sos->getLatitude(), 5) . ',' . round((float) $sos->getLongitude(), 5);
    }

    private function actorLink(User $actor): string
    {
        if (in_array('ROLE_ADMIN', $actor->getRoles(), true)) return '/admin/sos';
        if (in_array('ROLE_ETABLISSEMENT', $actor->getRoles(), true)) return '/espace-etablissement';
        if (in_array('ROLE_PERSONNEL', $actor->getRoles(), true)) return '/personnel/ambulance';
        if (in_array('ROLE_MEDECIN', $actor->getRoles(), true)) return '/medecin/alertes';
        return '/sos';
    }

    /** @return list<User> */
    private function admins(): array
    {
        $ids = $this->em->getConnection()->executeQuery(
            'SELECT id FROM "user" WHERE roles::text LIKE :role AND actif = true AND banni = false',
            ['role' => '%ROLE_ADMIN%'],
        )->fetchFirstColumn();
        $users = [];
        foreach ($ids as $id) {
            $user = $this->em->getRepository(User::class)->find($id);
            if ($user instanceof User) {
                $users[] = $user;
            }
        }
        return $users;
    }
}
