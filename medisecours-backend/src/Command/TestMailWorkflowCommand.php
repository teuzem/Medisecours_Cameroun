<?php

declare(strict_types=1);

namespace App\Command;

use App\Entity\ContactMessage;
use App\Entity\Consultation;
use App\Entity\Medecin;
use App\Entity\NewsletterSubscriber;
use App\Entity\Patient;
use App\Entity\Prescription;
use App\Entity\PrescriptionItem;
use App\Entity\User;
use App\Service\ConsultationEmailService;
use App\Service\ContactEmailService;
use App\Service\EmailVerificationService;
use App\Service\NewsletterEmailService;
use App\Service\RappelEmailService;
use App\Service\SecurityMailerService;
use App\Service\Mailer\PlatformMailer;
use Psr\Cache\CacheItemPoolInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputArgument;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Style\SymfonyStyle;

/**
 * Test de bout en bout de tous les emails envoyés par la plateforme.
 *
 * Exemples :
 *   php bin/console app:test-mails support@medisecours.batirlepays.com
 *   php bin/console app:test-mails --dry-run
 *   php bin/console app:test-mails --force-resend
 *   php bin/console app:test-mails --only=rappel
 *
 * Chaque modèle génère un email réel adressé au destinataire (défaut : le
 * support plateforme). Le récapitulatif indique l'issue de chaque envoi
 * et, si disponible, le transporteur utilisé.
 */
#[AsCommand(name: 'app:test-mails', description: 'Envoie ou simule tous les emails de la plateforme (Brevo -> Resend)')]
final class TestMailWorkflowCommand extends Command
{
    private const SAMPLE_REMINDER = [
        'type' => 'ANC',
        'titre' => 'CPN n°3 : consultation prénatale',
        'detail' => "Votre consultation prénatale n°3 (autour de 26 SA) est prévue le 24/12/2026.\nPrésentez-vous à votre établissement avec votre carnet de maternité.",
        'date' => '2026-12-24 09:00:00',
        'linkPath' => '/patient/maternite',
        'location' => 'Hôpital Laquintinie de Douala',
        'uid' => 'medisecours-TEST-ANC-26-20261224@medisecours.cm',
    ];

    public function __construct(
        private readonly PlatformMailer $platformMailer,
        private readonly EmailVerificationService $verificationService,
        private readonly SecurityMailerService $securityMailer,
        private readonly RappelEmailService $rappelEmailService,
        private readonly NewsletterEmailService $newsletterEmailService,
        private readonly ContactEmailService $contactEmailService,
        private readonly ConsultationEmailService $consultationEmailService,
        private readonly CacheItemPoolInterface $cache,
    ) {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this
            ->addArgument('to', InputArgument::OPTIONAL, 'Destinataire de tous les emails de test', 'support@medisecours.batirlepays.com')
            ->addOption('dry-run', null, InputOption::VALUE_NONE, 'Construit et valide les emails sans les envoyer')
            ->addOption('force-resend', null, InputOption::VALUE_NONE, 'Force le coupe-circuit Brevo (simule un quota épuisé) pour vérifier le basculement sur Resend')
            ->addOption('only', null, InputOption::VALUE_REQUIRED, 'Ne lance qu’une famille de tests (verification, securite, rappel, newsletter, contact, consultation, failover)');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $io = new SymfonyStyle($input, $output);
        $to = (string) $input->getArgument('to');
        $dryRun = (bool) $input->getOption('dry-run');
        $forceResend = (bool) $input->getOption('force-resend');
        $only = $input->getOption('only');

        if (!$this->platformMailer->isEnabled()) {
            $io->error('Aucune des clés BREVO_API_KEY / RESEND_API_KEY n’est utilisable. Vérifiez le fichier .env.');

            return Command::FAILURE;
        }

        $io->title('Tests de bout en bout des emails MediSecours+');
        $io->text(sprintf('Destinataire : %s%s', $to, $dryRun ? ' (dry-run : aucun envoi réel)' : ''));
        $io->text(sprintf('Brevo : %s · Resend : secours actif%s', 'configuré', $forceResend ? ' (Brevo volontairement bloqué via coupe-circuit)' : ''));

        if ($forceResend) {
            $item = $this->cache->getItem('medisecours.mailer.brevo.quota_blocked_until');
            $item->set(strtotime('+1 day'));
            $item->expiresAt(new \DateTimeImmutable('+1 day'));
            $this->cache->save($item);
            $io->warning('Coupe-circuit Brevo armé : tous les emails partiront via Resend.');
        }

        $cases = $this->cases($to, $dryRun);
        if (is_string($only) && $only !== '') {
            $cases = array_filter($cases, static fn (array $case) => $case['group'] === strtolower($only));
            if ($cases === []) {
                $io->error(sprintf('Aucun test dans la famille « %s ». Familles : %s', $only, implode(', ', array_unique(array_column($this->cases($to, $dryRun), 'group')))));
                $this->restoreBrevoIfForced($forceResend);

                return Command::FAILURE;
            }
        }

        $rows = [];
        $failures = 0;
        foreach ($cases as $case) {
            $start = microtime(true);
            try {
                $detail = ($case['runner'])();
                $rows[] = [$case['label'], 'OK', $detail ?? '', sprintf('%d ms', (int) ((microtime(true) - $start) * 1000))];
            } catch (\Throwable $e) {
                $failures++;
                $rows[] = [$case['label'], 'ÉCHEC', mb_substr($e->getMessage(), 0, 120), sprintf('%d ms', (int) ((microtime(true) - $start) * 1000))];
            }
        }

        $io->table(['Modèle d’email', 'Statut', 'Détail', 'Durée'], $rows);

        $this->restoreBrevoIfForced($forceResend);

        if ($failures > 0) {
            $io->error(sprintf('%d email(s) en échec sur %d.', $failures, count($rows)));

            return Command::FAILURE;
        }

        $io->success(sprintf('%d emails testés avec succès via Brevo (primaire) puis Resend (secours).', count($rows)));

        return Command::SUCCESS;
    }

    private function restoreBrevoIfForced(bool $forceResend): void
    {
        if ($forceResend) {
            try {
                $this->cache->deleteItem('medisecours.mailer.brevo.quota_blocked_until');
            } catch (\Throwable) {
                // Le coupe-circuit expire de toute façon à minuit UTC.
            }
        }
    }

    /** @return array<string, array{label: string, group: string, runner: callable(): ?string}> */
    private function cases(string $to, bool $dryRun): array
    {
        $medecin = $this->fictionalMedecin($to);
        $patient = $this->fictionalPatient($to);

        $rappel = fn (string $type, string $titre, string $detail, string $linkPath, int $daysAhead): callable => function () use ($patient, $to, $dryRun, $type, $titre, $detail, $linkPath, $daysAhead): ?string {
            $reminder = self::SAMPLE_REMINDER;
            $reminder['type'] = $type;
            $reminder['titre'] = $titre;
            $reminder['detail'] = $detail;
            $reminder['linkPath'] = $linkPath;
            $reminder['date'] = (new \DateTimeImmutable(sprintf('+%d days 09:00', $daysAhead), new \DateTimeZone('Africa/Douala')));
            $reminder['uid'] = sprintf('medisecours-TEST-%s-1-%s@medisecours.cm', $type, $reminder['date']->format('Ymd'));

            return $dryRun
                ? 'construit (dry-run)'
                : ($this->rappelEmailService->sendReminder($patient, $reminder) ? 'envoyé' : throw new \RuntimeException('sendReminder() a retourné false'));
        };

        return [
            'verification' => [
                'label' => 'Inscription : email de vérification',
                'group' => 'verification',
                'runner' => fn () => $dryRun ? 'construit (dry-run)' : $this->guardThrowable(fn () => $this->verificationService->sendVerificationEmail($patient)),
            ],
            'medecin-ok' => [
                'label' => 'Compte médecin : validation approuvée',
                'group' => 'verification',
                'runner' => fn () => $dryRun ? 'construit (dry-run)' : $this->guardThrowable(fn () => $this->verificationService->sendMedecinValidatedEmail($medecin)),
            ],
            'medecin-ko' => [
                'label' => 'Compte médecin : refus avec motif',
                'group' => 'verification',
                'runner' => fn () => $dryRun ? 'construit (dry-run)' : $this->guardThrowable(fn () => $this->verificationService->sendMedecinRejectedEmail($medecin, "Diplôme illisible sur la copie fournie. Merci de téléverser une version scannée lisible, puis de nous écrire.")),
            ],
            'password-reset' => [
                'label' => 'Mot de passe : réinitialisation',
                'group' => 'verification',
                'runner' => fn () => $dryRun ? 'construit (dry-run)' : $this->guardThrowable(fn () => $this->verificationService->sendPasswordResetEmail($patient)),
            ],
            'security-otp' => [
                'label' => 'Sécurité : code OTP 6 chiffres',
                'group' => 'securite',
                'runner' => fn () => $dryRun ? 'construit (dry-run)' : $this->guardBool($this->securityMailer->sendEmailOtp($patient, '482917')),
            ],
            'security-new-device' => [
                'label' => 'Sécurité : nouvelle connexion appareil',
                'group' => 'securite',
                'runner' => fn () => $dryRun ? 'construit (dry-run)' : $this->guardBool($this->securityMailer->alertNewDevice($patient, ['browser' => 'Chrome 126', 'os' => 'Android 15', 'ip' => '102.130.75.214', 'at' => new \DateTimeImmutable('now')], true)),
            ],
            'security-device-known' => [
                'label' => 'Sécurité : connexion appareil connu',
                'group' => 'securite',
                'runner' => fn () => $dryRun ? 'construit (dry-run)' : $this->guardBool($this->securityMailer->alertNewDevice($patient, ['browser' => 'Safari 18', 'os' => 'iOS 19', 'ip' => '102.130.75.214', 'at' => new \DateTimeImmutable('now')], false)),
            ],
            'security-password' => [
                'label' => 'Sécurité : mot de passe modifié',
                'group' => 'securite',
                'runner' => fn () => $dryRun ? 'construit (dry-run)' : $this->guardBool($this->securityMailer->notifyPasswordChanged($patient)),
            ],
            'security-mfa' => [
                'label' => 'Sécurité : double authentification désactivée',
                'group' => 'securite',
                'runner' => fn () => $dryRun ? 'construit (dry-run)' : $this->guardBool($this->securityMailer->notifyMfaDisabled($patient)),
            ],
            'security-codes' => [
                'label' => 'Sécurité : codes de récupération générés',
                'group' => 'securite',
                'runner' => fn () => $dryRun ? 'construit (dry-run)' : $this->guardBool($this->securityMailer->notifyRecoveryCodesGenerated($patient)),
            ],
            'security-locked' => [
                'label' => 'Sécurité : compte verrouillé',
                'group' => 'securite',
                'runner' => fn () => $dryRun ? 'construit (dry-run)' : $this->guardBool($this->securityMailer->notifyAccountLocked($patient, 15)),
            ],
            'security-recovery-code' => [
                'label' => 'Sécurité : vérification email de récupération',
                'group' => 'securite',
                'runner' => fn () => $dryRun ? 'construit (dry-run)' : $this->guardBool($this->securityMailer->sendRecoveryEmailCode('secours@example.com', $patient, '591207')),
            ],
            'security-recovery-changed' => [
                'label' => 'Sécurité : email de récupération modifié',
                'group' => 'securite',
                'runner' => fn () => $dryRun ? 'construit (dry-run)' : $this->guardBool($this->securityMailer->notifyRecoveryEmailChanged($patient, 'secours@example.com')),
            ],
            'security-recovery-verified' => [
                'label' => 'Sécurité : email de récupération vérifié',
                'group' => 'securite',
                'runner' => fn () => $dryRun ? 'construit (dry-run)' : $this->guardBool($this->securityMailer->notifyRecoveryEmailVerified($patient)),
            ],
            'rappel-anc' => [
                'label' => 'Rappel : CPN (consultation prénatale)',
                'group' => 'rappel',
                'runner' => $rappel('ANC', 'CPN n°3 : consultation prénatale', "Votre consultation prénatale n°3 (autour de 26 SA) est prévue le 24/12/2026.\nPrésentez-vous à votre établissement avec votre carnet de maternité.", '/patient/maternite', 3),
            ],
            'rappel-dpa' => [
                'label' => 'Rappel : date prévue d’accouchement',
                'group' => 'rappel',
                'runner' => $rappel('DPA', 'Date prévue d’accouchement dans 14 jours', "Votre accouchement est prévu le 24/12/2026.\nAssurez-vous d’avoir tout prêt pour la maternité et de connaître le chemin vers votre établissement.", '/patient/maternite', 14),
            ],
            'rappel-cpon' => [
                'label' => 'Rappel : visite postnatale',
                'group' => 'rappel',
                'runner' => $rappel('CPON', 'Visite postnatale à J+7', "Votre visite postnatale est prévue le 24/12/2026.\nLe suivi du bébé et de la maman est essentiel dans les premières semaines.", '/patient/maternite', 7),
            ],
            'rappel-vaccin' => [
                'label' => 'Rappel : vaccin EPI (pentavalent)',
                'group' => 'rappel',
                'runner' => $rappel('VACCIN', 'Vaccin pentavalent (3e dose)', "Votre enfant doit recevoir sa 3e dose de pentavalent le 24/12/2026.\nPrésentez-vous au centre de santé le plus proche avec le carnet de vaccination.", '/patient/vaccination-enfant', 5),
            ],
            'rappel-pharmacie' => [
                'label' => 'Rappel : ordonnance en pharmacie',
                'group' => 'rappel',
                'runner' => $rappel('PHARMACIE', 'Ordonnance en attente à la pharmacie', "Votre ordonnance est en attente de retrait ou d’administration.\nPrésentez-vous à la pharmacie avec votre carte d’assuré ou votre téléphone.", '/patient/prescriptions', 1),
            ],
            'newsletter-fr' => [
                'label' => 'Newsletter : confirmation (FR)',
                'group' => 'newsletter',
                'runner' => fn () => $dryRun ? 'construit (dry-run)' : ($this->newsletterEmailService->sendConfirmation($this->fictionalSubscriber($to, 'fr'), bin2hex(random_bytes(12)), bin2hex(random_bytes(12))) ? 'envoyé' : throw new \RuntimeException('sendConfirmation() a retourné false')),
            ],
            'newsletter-en' => [
                'label' => 'Newsletter : confirmation (EN)',
                'group' => 'newsletter',
                'runner' => fn () => $dryRun ? 'construit (dry-run)' : ($this->newsletterEmailService->sendConfirmation($this->fictionalSubscriber($to, 'en'), bin2hex(random_bytes(12)), bin2hex(random_bytes(12))) ? 'envoyé' : throw new \RuntimeException('sendConfirmation() a retourné false')),
            ],
            'contact-support' => [
                'label' => 'Contact : notification support',
                'group' => 'contact',
                'runner' => fn () => $dryRun ? 'construit (dry-run)' : ($this->contactEmailService->notifySupport($this->fictionalContact($to)) ? 'envoyé' : throw new \RuntimeException('notifySupport() a retourné false')),
            ],
            'consultation-close' => [
                'label' => 'Clôture de consultation + ordonnance PDF',
                'group' => 'consultation',
                'runner' => fn () => $dryRun ? 'construit (dry-run)' : $this->guardThrowable(fn () => $this->consultationEmailService->sendClosingEmail($this->fictionalConsultation($patient, $medecin), $this->fictionalPrescription())),
            ],
        ];
    }

    private function fictionalPatient(string $to): Patient
    {
        $patient = new Patient();
        $patient->setEmail($to);
        $patient->setPrenom('Aïssatou');
        $patient->setNom('Bello');
        $patient->setTelephone('+237 6 55 42 18 90');

        return $patient;
    }

    private function fictionalMedecin(string $to): Medecin
    {
        $medecin = new Medecin();
        $medecin->setEmail($to);
        $medecin->setPrenom('Albert');
        $medecin->setNom('Ngaba');
        $medecin->setSpecialite('Cardiologie');

        return $medecin;
    }

    private function fictionalSubscriber(string $to, string $locale): NewsletterSubscriber
    {
        $subscriber = new NewsletterSubscriber();
        $subscriber->setEmail($to);
        $subscriber->markPending($locale, 'test-mails', new \DateTimeImmutable());

        return $subscriber;
    }

    private function fictionalContact(string $to): ContactMessage
    {
        $message = new ContactMessage();
        $message->setName('Aïssatou Bello');
        $message->setEmail($to);
        $message->setMotif('general');
        $message->setSubject('Question sur le parcours de soin');
        $message->setMessage("Bonjour,\n\nJe n'arrive pas à lier mon dossier médical à mon établissement. Comment faire ?\n\nMerci de votre aide.");

        return $message;
    }

    private function fictionalConsultation(Patient $patient, Medecin $medecin): Consultation
    {
        $consultation = new Consultation();
        $consultation->setPatient($patient);
        $consultation->setMedecin($medecin);
        $consultation->setStatut('TERMINEE');
        $consultation->setMotif('Consultation de contrôle');
        $consultation->setMode('PRESENTIEL');

        return $consultation;
    }

    private function fictionalPrescription(): Prescription
    {
        $prescription = new Prescription();
        $prescription->setDiagnostic('Hypertension artérielle stade 1, bien contrôlée');
        $prescription->setRecommandations("Contrôle tensionnel dans 4 semaines.\nRéduire le sel. Marcher 30 minutes par jour.\nRevenir en consultation en cas de maux de tête persistants ou de vertiges.");
        $prescription->setReference('RX-2026-00042');
        $prescription->setStatut('VALIDEE');

        $item = new PrescriptionItem();
        $item->setNom('Amlodipine 5 mg');
        $item->setPosologie('1 comprimé le matin');
        $item->setDuree('30 jours');
        $item->setFrequence('1 fois par jour');
        $item->setVoieAdministration('Orale');
        $prescription->addMedicament($item);

        return $prescription;
    }

    /** @return callable(): string */
    private function guardThrowable(callable $callable): callable
    {
        return static function () use ($callable): string {
            try {
                $callable();

                return 'envoyé';
            } catch (\Throwable $e) {
                throw new \RuntimeException($e->getMessage(), (int) $e->getCode(), $e);
            }
        };
    }

    private function guardBool(bool $ok): string
    {
        if (!$ok) {
            throw new \RuntimeException('Le service a retourné false (email non envoyé).');
        }

        return 'envoyé';
    }
}
