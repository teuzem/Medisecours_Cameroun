# Emails transactionnels MediSecours+ : cartographie complète

Tous les emails partent de `support@medisecours.batirlepays.com` (expéditeur validé Brevo) via
`App\Service\Mailer\PlatformMailer` (Brevo en primaire, Resend en secours
automatique sur quota épuisé). Les gabarits utilisent le design system
`App\Service\Mailer\EmailBrand` (en-tête bleu nuit avec logo officiel,
pas de pied de page décoratif, salutation adaptée au moment de la journée,
informations clés en gras).

Salutations (Africa/Douala) : **05:00-11:59** « Bonjour », **12:00-17:59**
« Bon après-midi », **18:00-04:59** « Bonsoir », suivies de « Madame » /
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
ordonnances en attente en pharmacie. Envoi par `app:send-rappels`
(idempotent, une fois par palier), avec fichier `.ics` et lien Google Agenda.

## Contact et support

Formulaire de contact du site : notification immédiate au support
`support@medisecours.batirlepays.com` (`ContactEmailService`).

## Identité établissement et signature officielle

Tous les emails envoyés **au nom d'un établissement** portent dans l'en-tête
le logo officiel MediSecours+ à gauche et le logo de l'établissement à
droite, et en pied de page l'identité juridique et institutionnelle complète
(nom, statut public/privé, adresse, quartier, ville, région, téléphone,
email, site web, RCCM, NIU, agrément, « Dirigé par … »). Cela concerne :
rappels de suivi, convocation d'examen, résultats labo/imagerie, ordonnances
(transmise / prête en pharmacie), accouchement enregistré, dose de vaccin
enregistrée, alertes SOS vers l'établissement, clôture de consultation avec
ordonnance PDF, notifications aux managers (candidatures, pharmacie,
réclamations), nouvelles demandes d'affiliation, demande de rattachement
personnel.

Les emails les plus officiels affichent en bas à droite, juste avant le pied
de page, le **cachet officiel de l'établissement** et la **signature du
responsable** (bureau du dirigeant, ou l'auteur de la décision s'il a signé) :

| Email | Référence |
| --- | --- |
| Compte personnel validé | `VAL-<id>-<YYYYMMDD>` |
| Candidature refusée | `REJ-<id>-<YYYYMMDD>` |
| Décision d'affiliation médecin (acceptée / refusée) | `AFF-<id>-<YYYYMMDD>` |

Les images (cachet, signature) sont servies par
`/api/public/assets/cachet/{centreId}.png` et
`/api/public/assets/signature/{hashSha256}.png`, protégées par un jeton
HMAC-SHA256 déterministe lié à l'actif (stables dans les anciens emails,
non énumérables). Sans cachet ni signature enregistrés, le bloc est omis.
Les documents officiels PDF (arrêt de travail, certificat, attestation…)
embarquent eux-mêmes cachet et signatures via `PdfGeneratorService`.

## Miroir in-app et notification push (à la manière de Gmail)

Chaque email envoyé par la plateforme (`PlatformMailer`) est également :

1. enregistré dans la boîte de notifications in-app de chaque destinataire
   (`/api/notifications`, type `email`, lien `/notifications`, le titre
   reprend l'objet du mail) ;
2. poussé sur les appareils abonnés via Web Push (notification persistante,
   `requireInteraction`, `renotify`, tag `medisecours-email-<md5(objet)>`) ;
   un appui ouvre directement le centre de notifications ;
3. diffusé en temps réel sur le canal WebSocket ciblé (`notification`), ce
   qui met à jour instantanément le compteur global et le centre de
   notifications, sans attendre le rafraîchissement périodique.

L'abonnement push est demandé lors de la première visite (composant
`PushPermissionGate`) et persiste jusqu'à désabonnement explicite depuis le
profil Sécurité (carte « Notifications push sur cet appareil », partagée par
tous les rôles). Après un désabonnement, la prochaine visite re-propose
l'activation.

## Vérification de bout en bout

```bash
php bin/console app:test-mails support@medisecours.batirlepays.com
php bin/console app:test-mails --dry-run        # construit et valide tous les gabarits sans envoyer
php bin/console app:test-mails --force-resend   # force le basculement Brevo -> Resend
php bin/console app:test-mails --only=clinique  # liste : verification, securite, rappel, newsletter, contact, consultation, moderation, clinique
```
