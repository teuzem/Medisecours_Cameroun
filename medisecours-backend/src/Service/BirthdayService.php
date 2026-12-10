<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\Conversation;
use App\Entity\EvenementPartage;
use App\Entity\Medecin;
use App\Entity\Message;
use App\Entity\Patient;
use App\Entity\PersonnelSante;
use App\Entity\User;
use App\Message\WebSocketNotification;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Messenger\MessageBusInterface;

/**
 * Souhaits d'anniversaire automatiques dans la messagerie.
 *
 * Chaque jour, pour chaque utilisateur connecté, on cherche parmi ses
 * contacts (discussions directes existantes) celles et ceux dont c'est
 * l'anniversaire aujourd'hui, on crée un événement d'anniversaire dans la
 * discussion et on envoie un message personnalisé, rédigé humainement,
 * avec la formule de politesse adaptée au sexe et au rôle du contact
 * (Madame, Monsieur, Dr…), sans aucun effort pour l'expéditeur.
 *
 * Idempotent : un même anniversaire n'est souhaité qu'une seule fois par
 * jour et par conversation.
 */
final class BirthdayService
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly MessageBusInterface $bus,
        private readonly MessagingNotificationService $alerts,
    ) {
    }

    /** Envoie les souhaits du jour pour un utilisateur. Retourne le nombre de souhaits envoyés. */
    public function sendTodaysWishesFor(User $user, ?\DateTimeImmutable $today = null): int
    {
        $today ??= new \DateTimeImmutable('now', new \DateTimeZone('Africa/Douala'));
        $month = (int) $today->format('m');
        $day = (int) $today->format('d');
        $startOfDay = $today->setTime(0, 0, 0);
        $endOfDay = $today->setTime(23, 59, 59);

        $conversations = $this->em->getRepository(Conversation::class)->createQueryBuilder('c')
            ->innerJoin('c.participants', 'p')
            ->where('p = :user')
            ->andWhere('c.type = :type')
            ->setParameter('user', $user)
            ->setParameter('type', Conversation::TYPE_DIRECT_SOINS)
            ->getQuery()
            ->getResult();

        $sent = 0;
        foreach ($conversations as $conversation) {
            if (!$conversation instanceof Conversation) continue;
            $contact = null;
            foreach ($conversation->getParticipants() as $participant) {
                if ($participant instanceof User && (string) $participant->getId() !== (string) $user->getId()) {
                    $contact = $participant;
                    break;
                }
            }
            if (!$contact instanceof User || !$contact->isActif()) continue;
            $birth = $contact->getDateNaissance();
            if ($birth === null) continue;
            if ((int) $birth->format('m') !== $month || (int) $birth->format('d') !== $day) continue;
            if ($this->alreadySent($conversation, $contact, $startOfDay, $endOfDay)) continue;

            $content = $this->messageFor($user, $contact);
            $event = (new EvenementPartage())
                ->setOrganisateur($user)
                ->setConversation($conversation)
                ->setTitre('🎂 Anniversaire de ' . $this->fullName($contact))
                ->setDescription($content)
                ->setDateDebut($startOfDay->setTime(9, 0, 0))
                ->setDateFin($endOfDay);
            $this->em->persist($event);
            $this->em->flush();

            $message = (new Message())
                ->setConversation($conversation)
                ->setExpediteur($user)
                ->setContenu($content)
                ->setStatut(Message::STATUT_ENVOYE)
                ->setTypeMessage(Message::TYPE_TEXTE)
                ->setPayload([
                    'kind' => 'birthday',
                    'eventId' => $event->getId(),
                    'birthdayUserId' => (string) $contact->getId(),
                    'birthdayEvent' => true,
                ]);
            $this->em->persist($message);
            $conversation->setDernierMessage($message)->setUpdatedAt(new \DateTimeImmutable());
            $this->em->flush();

            try { $this->alerts->messageReceived($message, $contact); } catch (\Throwable) {}
            try {
                $this->bus->dispatch(new WebSocketNotification(
                    event: 'new_message',
                    payload: [
                        'id' => $message->getId(),
                        'uuid' => $message->getUuid(),
                        'contenu' => $message->getContenu(),
                        'typeMessage' => $message->getTypeMessage(),
                        'statut' => $message->getStatut(),
                        'payload' => $message->getPayload(),
                        'createdAt' => $message->getCreatedAt()?->format('c'),
                        'expediteur' => [
                            'id' => (string) $user->getId(),
                            'nom' => $user->getNom(),
                            'prenom' => $user->getPrenom(),
                            'photoProfil' => $user->getPhotoProfil(),
                            'telephone' => $user->getTelephone(),
                        ],
                        'conversation' => '/api/conversations/' . $conversation->getId(),
                        'conversationId' => (string) $conversation->getId(),
                        'media' => null,
                        'dureeVoix' => null,
                    ],
                    targetUserIds: [(string) $contact->getId()],
                ));
            } catch (\Throwable) {
            }
            $sent++;
        }

        return $sent;
    }

    private function alreadySent(Conversation $conversation, User $contact, \DateTimeImmutable $start, \DateTimeImmutable $end): bool
    {
        // Les timestamps sont stockés en UTC : convertir les bornes (jour de
        // Douala) en UTC avant comparaison, sinon la fenêtre est décalée.
        $utc = new \DateTimeZone('UTC');
        $messages = $this->em->getRepository(Message::class)->createQueryBuilder('m')
            ->where('m.conversation = :conv')
            ->andWhere('m.createdAt >= :start')
            ->andWhere('m.createdAt <= :end')
            ->setParameter('conv', $conversation)
            ->setParameter('start', (clone $start)->setTimezone($utc))
            ->setParameter('end', (clone $end)->setTimezone($utc))
            ->getQuery()
            ->getResult();
        foreach ($messages as $message) {
            if (!$message instanceof Message) continue;
            $payload = $message->getPayload() ?? [];
            if (($payload['kind'] ?? null) === 'birthday'
                && (string) ($payload['birthdayUserId'] ?? '') === (string) $contact->getId()) {
                return true;
            }
        }

        return false;
    }

    private function titleFor(User $user): string
    {
        if ($user instanceof Medecin) return 'Dr';
        return match ($user->getSexe()) {
            'F' => 'Madame',
            'M' => 'Monsieur',
            default => '',
        };
    }

    private function fullName(User $user): string
    {
        return trim((string) $user->getPrenom() . ' ' . (string) $user->getNom());
    }

    private function politeName(User $user): string
    {
        $title = $this->titleFor($user);
        if ($title !== '') {
            $nom = trim((string) $user->getNom());
            return trim($title . ' ' . ($nom !== '' ? $nom : $this->fullName($user)));
        }
        $prenom = trim((string) $user->getPrenom());
        return $prenom !== '' ? $prenom : $this->fullName($user);
    }

    private function messageFor(User $sender, User $contact): string
    {
        $name = $this->politeName($contact);
        $senderFirst = trim((string) $sender->getPrenom()) ?: 'Votre contact MediSecours+';

        if ($contact instanceof Medecin) {
            $body = "En ce jour qui vous appartient, je tenais à vous souhaiter une année pleine de santé, de réussites et de beaux moments. Merci pour votre dévouement quotidien auprès de vos patients : votre présence et votre humanité font une vraie différence, chaque jour.\n\nProfitez pleinement de votre journée, vous le méritez tellement ! 💐";
        } elseif ($contact instanceof PersonnelSante) {
            $body = "En ce jour qui vous appartient, je tenais à vous souhaiter une année pleine de santé, de joie et de réussites. Merci pour votre engagement de chaque jour au service des patients et des familles : votre travail compte énormément.\n\nProfitez pleinement de votre journée, elle est pour vous ! 💐";
        } elseif ($contact instanceof Patient) {
            $body = "En ce jour spécial, je tenais à vous souhaiter une nouvelle année pleine de santé, de joie et de sérénité. Prenez bien soin de vous : vous comptez beaucoup pour nous, et pour toute l'équipe MediSecours+. 💙\n\nTrès beau anniversaire, profitez bien de votre journée !";
        } else {
            $body = "En ce jour spécial, je tenais à vous souhaiter une année pleine de santé, de joie et de réussites. Merci pour votre présence et votre confiance au quotidien.\n\nProfitez pleinement de votre journée ! 💐";
        }

        return "Joyeux anniversaire, {$name} ! 🎂🎉\n\n{$body}\n— {$senderFirst}";
    }
}
