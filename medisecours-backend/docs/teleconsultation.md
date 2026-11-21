# Télémédecine et paiement des consultations

## Parcours complet

Le médecin renseigne ses créneaux hebdomadaires dans son espace. Il peut ajouter une date précise pour une exception et déclarer un congé, un jour férié ou une maladie. Les blocs qui se touchent sont fusionnés, et les chevauchements sont interdits à l'enregistrement.

Le patient choisit un médecin, une date et un créneau libre. Le tarif vient de la configuration de l'établissement pour la spécialité, en FCFA. Le montant est enregistré sur la consultation avant tout paiement.

Le paiement utilise Flutterwave ou MTN Mobile Money direct. Les clés ne sont jamais envoyées au navigateur. Le webhook déclenche la vérification, mais seul l'appel de vérification côté serveur fait foi. Le montant, la devise et la référence locale sont contrôlés avant validation. Les événements de webhook sont enregistrés avec une clé unique pour éviter les doublons.

Après validation, le lien de réunion est créé chez le fournisseur choisi par le patient, Google Meet ou Zoom. Le patient et le médecin reçoivent le même email avec le lien, puis une notification sur leurs appareils. Le lien reste dans la fiche de consultation et ne s'ouvre que cinq minutes avant l'heure prévue.

Les rappels sont calculés à la réservation pour les deux participants. Les paliers sont 24 heures, 2 heures, 1 heure, 30 minutes et 15 minutes. Les paliers déjà passés sont écartés. Une consultation dans quarante minutes ne reçoit donc que les rappels de 30 et 15 minutes. Chaque rappel est envoyé une seule fois grâce à une clé unique par consultation, destinataire et palier. La commande `app:send-consultation-reminders` tourne chaque minute dans le conteneur.

## Sécurité

Les secrets de paiement et de Zoom sont lus depuis l'environnement du serveur. Les jetons OAuth stockés en base sont chiffrés en AES-256-GCM par `SecurityCryptoService`. Les webhooks sont vérifiés sur le corps brut avec une comparaison en temps constant. Les transactions sont idempotentes et une vérification de statut est faite côté serveur avant de libérer la consultation. Aucun numéro de carte n'est stocké : le paiement se fait par Mobile Money ou par page hébergée.

## Intégrations

Flutterwave couvre MTN, Orange Money et les cartes en XAF avec un webhook signé. MTN Mobile Money direct couvre le wallet MTN avec un callback non signé, donc la revérification système est obligatoire. Les callbacks sont protégés par un secret partagé en paramètre.

Google Meet est créé par un événement Agenda avec `conferenceDataVersion=1`. Zoom utilise une application Server-to-Server et les webhooks sont signés en HMAC SHA-256 avec horodatage.

## Commandes

```bash
php bin/console doctrine:migrations:migrate
php bin/console app:send-consultation-reminders
php bin/console app:send-consultation-reminders --dry-run
```

## Variables d'environnement

Voir `.env.coolify.example` et `.env.production.example`. Les valeurs vides désactivent proprement le fournisseur correspondant sans empêcher le reste du parcours de fonctionner.
