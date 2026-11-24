# Configuration des intégrations de télémédecine

Toutes les clés ci-dessous restent côté serveur. Aucune clé secrète ne doit être placée dans une variable `NEXT_PUBLIC_`, ni écrite dans un fichier client, ni journalisée. Les noms sont déjà présents dans `.env.production.example` et `medisecours-backend/.env.coolify.example`.

## Google Meet

1. Ouvrir la console Google Cloud et créer ou choisir un projet.
2. Activer l'API Google Calendar.
3. Créer un identifiant OAuth de type « Application Web » avec deux URI de redirection autorisées :
   - `https://medisecours.batirlepays.com/api/teleconsultation/meeting/callback`
   - `https://medisecours.batirlepays.com/api/agenda/google/callback`
4. Copier l'ID client et le secret client dans `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET`. Le service `MeetingService`, qui crée les liens Meet pour la téléconsultation, lit ces deux variables ainsi que `GOOGLE_REDIRECT_URI` (dont la valeur par défaut est la première URI ci-dessus).
5. Le même ID client doit être repris dans `GOOGLE_CALENDAR_CLIENT_ID` et `GOOGLE_CALENDAR_CLIENT_SECRET`, avec `GOOGLE_CALENDAR_REDIRECT_URI` pointant vers la deuxième URI. Ces variables alimentent `GoogleCalendarService`, qui synchronise les rappels de santé vers l'agenda de l'utilisateur.
6. Déclarer `NEXT_PUBLIC_GOOGLE_CLIENT_ID` côté frontend avec le même ID client : cette valeur est gravée dans le bundle au build et commande l'affichage du bouton « Continuer avec Google ».
7. La portée demandée est `openid email https://www.googleapis.com/auth/calendar.events`. Le lien Meet est créé par `conferenceDataVersion=1` lors de l'insertion de l'événement.
8. `calendar.events` est une portée sensible : la mise en production externe exige la vérification de la marque puis de l'accès aux données dans le centre de vérification Google. La politique de confidentialité publiée doit décrire les données transmises à Google et les moyens de révoquer l'accès.

Le logo utilisé est l'asset officiel 2026 servi par Google :
`https://www.gstatic.com/images/branding/productlogos/meet_2026/v2/web/192px.svg`
Google demande une autorisation via le Partner Marketing Hub pour un usage dans une interface produit. Si vous publiez commercialement, faites la demande sur `https://partnermarketinghub.withgoogle.com/` et générez la mention légale avec l'outil officiel.

## Zoom

1. Créer une application « Server-to-Server OAuth » dans le marketplace Zoom.
2. Ajouter les portées `meeting:write`, `meeting:read` et `user:read:admin`.
3. Relever l'Account ID, le Client ID et le Client Secret.
4. Les renseigner dans `ZOOM_ACCOUNT_ID`, `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET`.
5. Dans l'onglet Event Subscriptions, ajouter l'URL :
   `https://api.medisecours.batirlepays.com/api/teleconsultation/webhooks/meeting/zoom`
   et copier le secret de webhook dans `ZOOM_WEBHOOK_SECRET`.

Le logo est le fichier officiel du media kit Zoom, téléchargé depuis `https://www.zoom.com/en/about/media-kit/`. Mention à afficher : « Zoom and the Zoom logo are trademarks of Zoom Video Communications, Inc. »

## Flutterwave

1. Créer un compte marchand, récupérer la clé secrète de test puis de production.
2. La placer dans `FLUTTERWAVE_SECRET_KEY`.
3. Dans Settings → Webhooks, déclarer :
   `https://api.medisecours.batirlepays.com/api/teleconsultation/webhooks/payment/FLUTTERWAVE`
   et mettre le hash dans `FLUTTERWAVE_WEBHOOK_HASH`.
4. `FLUTTERWAVE_MODE` vaut `sandbox` puis `production`.

Paiement FCFA avec MTN, Orange Money et cartes. Le webhook est vérifié par `verif-hash` en comparaison constante, puis le statut est revérifié par l'API avant validation.

## MTN Mobile Money direct

1. Créer un utilisateur API sur le portail MTN MoMo Developer.
2. Générer la clé API et la clé d'abonnement.
3. Renseigner `MTN_MOMO_API_USER`, `MTN_MOMO_API_KEY`, `MTN_MOMO_SUBSCRIPTION_KEY`.
4. `MTN_MOMO_CALLBACK_HOST` doit être l'hôte public de l'API.
5. `X-Target-Environment` devient `mtncameroon` en production.

Les callbacks MTN ne sont pas signés : la route accepte un secret partagé, puis le statut est toujours revérifié côté serveur.

## PawaPay

1. Créer un compte sandbox sur `https://dashboard.sandbox.pawapay.io/`, configurer une URL de callback, puis générer un token dans Technical Administration.
2. Mettre ce token dans `PAWAPAY_API_KEY` et `PAWAPAY_MODE=sandbox`.
3. Numéros de test Cameroun : `237653456789` pour MTN et `237693456789` pour Orange, dépôt complété. Les autres numéros de test simulent des échecs.
4. Passer en production après onboarding : générer un nouveau token sur `https://dashboard.pawapay.io/`, changer le mode en `production`, configurer les URLs de callback et autoriser les IP officielles.
5. Le webhook est `https://api.medisecours.batirlepays.com/api/teleconsultation/webhooks/payment/PAWAPAY`.

PawaPay utilise des signatures HTTP RFC 9421 asymétriques, pas un HMAC. Notre route vérifie le `Content-Digest` sur le corps brut et l'expiration de la signature quand elle est présente, puis revérifie toujours le dépôt avec notre propre token. Le `depositId` est un UUID v4 généré par notre backend : c'est la clé d'idempotence.

Documentation officielle : `https://docs.pawapay.io/v2/docs/how_to_start`.

## Paystack

Paystack ne prend pas en charge le Cameroun ni le FCFA selon ses listes officielles de pays et devises. Le fournisseur reste donc désactivé tant que `PAYSTACK_CURRENCY` est vide. Il ne peut servir qu'une entité enregistrée dans un pays éligible, pour des paiements par carte dans une devise supportée.

1. Récupérer la clé secrète dans le tableau de bord Paystack et la mettre dans `PAYSTACK_SECRET_KEY`.
2. Ajouter le webhook `https://api.medisecours.batirlepays.com/api/teleconsultation/webhooks/payment/PAYSTACK` et son secret dans `PAYSTACK_WEBHOOK_SECRET`.
3. Renseigner une devise supportée uniquement si une entité éligible existe, par exemple `NGN`, `GHS`, `KES`, `ZAR` ou `XOF`.
4. La clé publique n'est jamais utilisée : l'initialisation et la vérification se font côté serveur.

La vérification accepte l'en-tête timestampé `Paystack-Signature` et l'en-tête historique `x-paystack-signature`. Dans les deux cas le corps brut est comparé en temps constant, puis le montant et le statut sont revérifiés par l'API de transaction.

Documentation officielle : `https://paystack.com/docs/payments/webhooks/`.

## Rappels

Les rappels partent aux paliers 24 heures, 2 heures, 1 heure, 30 minutes et 15 minutes. La commande `app:send-consultation-reminders` doit tourner chaque minute. Les paliers déjà dépassés sont ignorés, et chaque envoi est unique par consultation, destinataire et palier.

## Vérification finale

Après configuration, tester dans cet ordre : connexion du médecin, activation de Google Meet ou Zoom, création d'un tarif, réservation d'un créneau, paiement sandbox, réception des deux emails, réception des notifications push, ouverture du lien à l'heure prévue, génération de la facture jointe, clôture de la consultation par le médecin.
