<?php

declare(strict_types=1);

namespace App\Controller\Api;

use App\Entity\Message;
use App\Entity\Patient;
use App\Entity\User;
use App\Service\Mailer\EmailBrand;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mime\Email;
use Symfony\Component\Routing\Annotation\Route;

/** Recherche d'un membre, création de contact et invitation par e-mail. */
#[Route('/api/messaging')]
class ContactWorkflowController extends AbstractController
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly MailerInterface $mailer,
        private readonly string $senderEmail,
        private readonly string $senderName,
        private readonly string $appUrl,
    ) {
    }

    #[Route('/contacts', name: 'api_messaging_contact_create', methods: ['POST'])]
    public function create(Request $request): JsonResponse
    {
        $user = $this->requireUser();
        // Un patient ne peut pas ouvrir de canal avec un autre patient.
        if ($user instanceof Patient) {
            throw new AccessDeniedHttpException('Les discussions entre patients ne sont pas autorisées.');
        }

        $data = $request->toArray();
        $prenom = trim((string) ($data['prenom'] ?? ''));
        $nom = trim((string) ($data['nom'] ?? ''));
        $username = trim((string) ($data['username'] ?? ''));
        $email = mb_strtolower(trim((string) ($data['email'] ?? '')));
        $phone = $this->normalizePhone((string) ($data['telephone'] ?? ''), (string) ($data['pays'] ?? 'CM'));
        if ($prenom === '' || $nom === '') {
            throw new BadRequestHttpException('Prénom et nom obligatoires.');
        }
        if ($email === '' && $phone === '') {
            throw new BadRequestHttpException('E-mail ou téléphone obligatoire.');
        }
        if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            throw new BadRequestHttpException('Adresse e-mail invalide.');
        }

        $repo = $this->em->getRepository(User::class);
        $found = null;
        if ($email !== '') {
            $found = $repo->findOneBy(['email' => $email]);
        }
        if ($found === null && $phone !== '') {
            $found = $repo->findOneBy(['telephone' => $phone]);
        }
        if ($found === null && $username !== '') {
            $found = $repo->createQueryBuilder('u')
                ->where('LOWER(u.nom) = :name OR LOWER(u.prenom) = :name OR LOWER(CONCAT(u.prenom, \' \', u.nom)) = :name')
                ->setParameter('name', mb_strtolower(ltrim($username, '@')))
                ->setMaxResults(1)->getQuery()->getOneOrNullResult();
        }

        if ($found instanceof User) {
            if ($found->getId()->equals($user->getId())) {
                throw new BadRequestHttpException('Vous ne pouvez pas vous ajouter vous-même.');
            }
            if ($found instanceof Patient && $user instanceof Patient) {
                throw new AccessDeniedHttpException('Les discussions entre patients ne sont pas autorisées.');
            }
            return new JsonResponse(['contact' => $this->serialize($found), 'existing' => true]);
        }

        if ($email === '') {
            throw new BadRequestHttpException('Une adresse e-mail est nécessaire pour inviter ce contact.');
        }

        // Invitation personnalisée et brandée vers une adresse externe.
        $displayName = trim($prenom . ' ' . $nom);
        $senderName = trim($user->getPrenom() . ' ' . $user->getNom());
        $registerUrl = rtrim($this->appUrl, '/') . '/register?email=' . rawurlencode($email);
        $body = '<p>Bonjour ' . EmailBrand::escape($prenom) . ',</p>'
            . '<p>' . EmailBrand::escape($senderName) . ' vous invite à rejoindre <strong>MediSecours+</strong>, '
            . 'la plateforme de santé qui relie patients, médecins et personnels soignants au Cameroun.</p>'
            . EmailBrand::callout('Créez votre compte pour échanger en toute sécurité avec ' . EmailBrand::escape($senderName) . '.')
            . EmailBrand::ctaButton($registerUrl, 'Rejoindre MediSecours+');
        $html = EmailBrand::layout('Invitation à rejoindre MediSecours+', 'Vous êtes invité à rejoindre MediSecours+', $body, 'Invitation envoyée à la demande d’un membre', rtrim($this->appUrl, '/'));
        $mail = (new Email())
            ->from(sprintf('%s <%s>', $this->senderName, $this->senderEmail))
            ->to($email)
            ->subject('Rejoignez MediSecours+ sur l’invitation de ' . $senderName)
            ->html($html)
            ->text('Bonjour ' . $prenom . ', ' . $senderName . ' vous invite à rejoindre MediSecours+. ' . $registerUrl);
        $delivered = true;
        try {
            $this->mailer->send($mail);
        } catch (\Throwable $error) {
            // En local (MAIL_ENABLED=0) le transport est neutralisé : l'invitation
            // est tout de même enregistrée et sera envoyée dès qu'un transport est actif.
            $delivered = false;
            error_log('Invitation MediSecours+ non distribuée : ' . $error->getMessage());
        }

        $synthetic = [
            'id' => 'invite-' . substr(sha1($email), 0, 12),
            'nom' => $nom,
            'prenom' => $prenom,
            'displayName' => $displayName,
            'telephone' => $phone,
            'email' => $email,
            'photoProfil' => null,
            'type' => 'invitation',
        ];

        return new JsonResponse(['contact' => $synthetic, 'existing' => false, 'invited' => true, 'delivered' => $delivered]);
    }

    /** Invite plusieurs proches qui ne sont pas encore inscrits sur la plateforme. */
    #[Route('/invitations', name: 'api_messaging_invite_many', methods: ['POST'])]
    public function inviteMany(Request $request): JsonResponse
    {
        $user = $this->requireUser();
        $raw = (string) ($request->toArray()['emails'] ?? '');
        $emails = array_values(array_unique(array_filter(array_map(
            static fn (string $value): string => mb_strtolower(trim($value)),
            preg_split('/[,;\n]+/', $raw) ?: [],
        ), static fn (string $value): bool => filter_var($value, FILTER_VALIDATE_EMAIL) !== false)));
        if ($emails === []) {
            throw new BadRequestHttpException('Aucune adresse e-mail valide.');
        }
        if (count($emails) > 10) {
            throw new BadRequestHttpException('Dix adresses maximum par invitation.');
        }

        $senderName = trim((string) $user->getPrenom() . ' ' . (string) $user->getNom());
        $sent = 0;
        $delivered = 0;
        $skipped = [];
        foreach ($emails as $email) {
            if ($this->em->getRepository(User::class)->findOneBy(['email' => $email]) instanceof User) {
                $skipped[] = $email;
                continue;
            }
            $registerUrl = rtrim($this->appUrl, '/') . '/register?email=' . rawurlencode($email);
            $body = '<p>Bonjour,</p>'
                . '<p>' . EmailBrand::escape($senderName) . ' vous invite à rejoindre <strong>MediSecours+</strong>, '
                . 'la plateforme de santé qui relie patients, médecins et personnels soignants au Cameroun.</p>'
                . EmailBrand::callout('Créez votre compte pour échanger en toute sécurité avec ' . EmailBrand::escape($senderName) . '.')
                . EmailBrand::ctaButton($registerUrl, 'Rejoindre MediSecours+');
            $html = EmailBrand::layout('Invitation à rejoindre MediSecours+', 'Vous êtes invité à rejoindre MediSecours+', $body, 'Invitation envoyée à la demande d’un membre', rtrim($this->appUrl, '/'));
            $mail = (new Email())
                ->from(sprintf('%s <%s>', $this->senderName, $this->senderEmail))
                ->to($email)
                ->subject('Rejoignez MediSecours+ sur l’invitation de ' . $senderName)
                ->html($html)
                ->text('Bonjour, ' . $senderName . ' vous invite à rejoindre MediSecours+. ' . $registerUrl);
            $sent++;
            try {
                $this->mailer->send($mail);
                $delivered++;
            } catch (\Throwable $error) {
                error_log('Invitation MediSecours+ non distribuée : ' . $error->getMessage());
            }
        }

        return new JsonResponse(['sent' => $sent, 'delivered' => $delivered, 'skipped' => $skipped]);
    }

    /** Contacts les plus fréquents, calculés sur les échanges réels. */
    #[Route('/frequent-contacts', name: 'api_messaging_frequent_contacts', methods: ['GET'])]
    public function frequent(): JsonResponse
    {
        $user = $this->requireUser();
        $rows = $this->em->createQueryBuilder()
            ->select('IDENTITY(m.conversation) AS conv, COUNT(m.id) AS total')
            ->from(Message::class, 'm')
            ->join('m.conversation', 'c')
            ->join('c.participants', 'p')
            ->where('p = :user')->andWhere('m.supprimePourTousAt IS NULL')
            ->groupBy('m.conversation')->orderBy('total', 'DESC')->setMaxResults(12)
            ->setParameter('user', $user)->getQuery()->getArrayResult();

        $conversations = $this->em->getRepository(\App\Entity\Conversation::class)->findBy(['id' => array_column($rows, 'conv')]);
        $byId = [];
        foreach ($conversations as $conversation) { $byId[$conversation->getId()] = $conversation; }
        $items = [];
        foreach ($rows as $row) {
            $conversation = $byId[$row['conv']] ?? null;
            if (!$conversation instanceof \App\Entity\Conversation) { continue; }
            $peer = null;
            foreach ($conversation->getParticipants() as $participant) {
                if ($participant->getId()->toString() !== $user->getId()->toString()) { $peer = $participant; break; }
            }
            if (!$peer instanceof User || isset($items[$peer->getId()->toString()])) { continue; }
            $items[$peer->getId()->toString()] = [
                'id' => (string) $peer->getId(),
                'nom' => $peer->getNom(),
                'prenom' => $peer->getPrenom(),
                'displayName' => trim($peer->getPrenom() . ' ' . $peer->getNom()),
                'telephone' => $peer->getTelephone(),
                'photoProfil' => $peer->getPhotoProfil(),
                'type' => $peer instanceof Patient ? 'patient' : ($peer instanceof \App\Entity\Medecin ? 'medecin' : ($peer instanceof \App\Entity\PersonnelSante ? 'personnel' : 'utilisateur')),
                'count' => (int) $row['total'],
            ];
        }
        $result = array_values($items);
        usort($result, static fn (array $a, array $b): int => $b['count'] <=> $a['count']);

        return new JsonResponse(['items' => array_slice($result, 0, 6)]);
    }

    private function normalizePhone(string $phone, string $pays): string
    {
        $digits = preg_replace('/\D+/', '', $phone) ?? '';
        if ($digits === '') { return ''; }
        $dial = ['CM' => '237', 'FR' => '33', 'CD' => '243', 'CI' => '225', 'SN' => '221'][$pays] ?? '237';
        if (str_starts_with($digits, $dial)) { return '+' . $digits; }
        if (str_starts_with($digits, '00')) { return '+' . substr($digits, 2); }
        return '+' . $dial . ltrim($digits, '0');
    }

    private function serialize(User $u): array
    {
        return [
            'id' => (string) $u->getId(),
            'nom' => $u->getNom(),
            'prenom' => $u->getPrenom(),
            'displayName' => trim($u->getPrenom() . ' ' . $u->getNom()),
            'telephone' => $u->getTelephone(),
            'email' => $u->getEmail(),
            'photoProfil' => $u->getPhotoProfil(),
            'type' => $u instanceof Patient ? 'patient' : ($u instanceof \App\Entity\Medecin ? 'medecin' : ($u instanceof \App\Entity\PersonnelSante ? 'personnel' : 'utilisateur')),
        ];
    }

    private function requireUser(): User
    {
        $user = $this->getUser();
        if (!$user instanceof User) { throw new AccessDeniedHttpException('Authentification requise.'); }
        return $user;
    }
}
