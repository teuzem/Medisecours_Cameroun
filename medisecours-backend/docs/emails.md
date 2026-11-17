# Emails transactionnels MediSecours+ : cartographie complète

Tous les emails partent de `support@medisecours.batirlepays.com` via
`App\Service\Mailer\PlatformMailer` (Brevo en primaire, Resend en secours
automatique sur quota épuisé). Les gabarits utilisent le design system
`App\Service\Mailer\EmailBrand` (en-tête bleu nuit avec logo officiel,
pas de pied de page décoratif, salutation adaptée au moment de la journée,
informations clés en gras).

Salutations (Africa/Douala) : **05:00–11:59** « Bonjour », **12:00–17:59**
« Bon après-midi », **18:00–04:59** « Bonsoir », suivies de « Madame » /
« Monsieur » et du nom lorsque le sexe est renseigné sur le compte.

## Compte et vérification (EmailVerificationService)

| Déclencheur | Destinataire | Modèle |
|---|---|---|
| Inscription patient / médecin / établissement | Le nouvel utilisateur | `sendVerificationEmail` |
| Réinitialisation du mot de passe | L'utilisateur | `sendPasswordResetEmail` |
| Changement d'email (profil) | Le titulaire | `sendVerificationEmail` |
| Compte médecin validé (admin) | Le médecin | `sendMedecinValidatedEmail` |
| Compte médecin refusé (admin, motif) | Le médecin | `sendMedecinRejectedEmail` |
| Compte personnel validé (manager) | Le personnel | `sendPersonnelValidatedEmail` |
| Compte personnel refusé (manager, motif) | Le personnel | `sendPersonnelRejectedEmail` |
| Compte suspendu par un admin | Le titulaire | `sendAccountBannedEmail` (manuel) |
| Compte suspendu par la règle de note moyenne | Le personnel | `sendAccountBannedEmail` (auto) |
| Compte réactivé | Le titulaire | `sendAccountUnbannedEmail` |
| Compte désactivé par un admin | Le titulaire | `sendAccountDeactivatedEmail` |
| Médecin en attente de validation | Les admins | `notifyAdminsPendingValidationEmail` |
| Signalement d'un médecin | Les admins | `notifyAdminsPendingValidationEmail` (lien `/admin/signalements`) |
| Avis signalé par un médecin | Les admins | `notifyAdminsPendingValidationEmail` (lien `/admin/avis`) |
| Demande de prise de poste (personnel) | Les managers de l'établissement | `sendManagerNotificationEmail` |
| Nouvelle candidature (personnel) | Les managers de l'établissement | `notifyManagersPersonnelRequestEmail` |
| Demande d'affiliation médecin → établissement | Les managers de l'établissement | `notifyAffiliationRequestEmail` |
| Décision d'affiliation (acceptée / refusée) | Le médecin | `sendAffiliationDecisionEmail` |
| Inscription médecin avec affiliation | Les managers de l'établissement | `notifyAffiliationRequestEmail` |
| Article de la lettre santé confirmé | L'abonné | `sendConfirmation` (double opt-in) + `sendWelcome` |

## Sécurité du compte (SecurityMailerService)

| Déclencheur | Modèle |
|---|---|
| Code OTP (MFA, action sensible, email de récupération) | `sendEmailOtp` |
| Connexion depuis un appareil inconnu | `alertNewDevice` (onlyNewDevice=true) |
| Connexion depuis un appareil connu | `alertNewDevice` (onlyNewDevice=false) |
| Mot de passe modifié | `notifyPasswordChanged` |
| Double authentification activée | `notifyMfaEnabled` |
| Double authentification désactivée | `notifyMfaDisabled` |
| Clé d'accès (passkey) enregistrée | `notifyPasskeyRegistered` |
| Clé d'accès retirée | `notifyPasskeyRemoved` |
| Codes de récupération régénérés | `notifyRecoveryCodesGenerated` |
| Compte temporairement verrouillé | `notifyAccountLocked` |
| Toutes les autres sessions fermées | `notifySessionsRevokedOthers` |
| Protection avancée activée ou désactivée | `notifyAdvancedProtectionChanged` |
| Email de récupération défini | `notifyRecoveryEmailChanged` |
| Email de récupération retiré | `notifyRecoveryEmailChanged(null)` |
| Code de vérification de l'email de récupération | `sendRecoveryEmailCode` |
| Email de récupération vérifié | `notifyRecoveryEmailVerified` |

## Soins et clinique (ClinicalMailerService)

| Déclencheur | Modèle |
|---|---|
| Examen programmé au créneau (imagerie) | `sendAppointmentScheduledEmail` |
| Résultat de laboratoire publié | `sendResultsAvailableEmail` |
| Compte rendu d'imagerie publié | `sendResultsAvailableEmail` |
| Ordonnance transmise par le médecin | `sendOrdonnanceTransmittedEmail` |
| Ordonnance réglée, prête à retirer | `sendOrdonnanceReadyEmail` |
| Naissance enregistrée (+ calendrier vaccinal) | `sendBirthRegisteredEmail` |
| Dose de vaccin administrée | `sendDoseAdministeredEmail` |
| Alerte SOS urgente (établissement ciblé) | `sendSosAlertEmail` (etablissement) |
| Alerte SOS urgente (canal national admins) | `sendSosAlertEmail` (admin) |

## Rappels de suivi (RappelEmailService)

CPN prénatals, date prévue d'accouchement, visite postnatale, vaccins EPI,
ornonnances en attente en pharmacie. Envoi par `app:send-rappels`
(idempotent, une fois par palier), avec fichier `.ics` et lien Google Agenda.

## Contact et support

Formulaire de contact du site : notification immédiate au support
`support@medisecours.batirlepays.com` (`ContactEmailService`).

## Vérification de bout en bout

```bash
php bin/console app:test-mails support@medisecours.batirlepays.com
php bin/console app:test-mails --dry-run        # construit et valide tous les gabarits sans envoyer
php bin/console app:test-mails --force-resend   # force le basculement Brevo -> Resend
php bin/console app:test-mails --only=clinique  # liste : verification, securite, rappel, newsletter, contact, consultation, moderation, clinique
```
