# Jeu de données complet de messagerie MediSecours+

Seed réaliste pour tester de bout en bout la messagerie, les rôles, les canaux de soin, les sondages, les réactions, les appels, la recherche et les notifications Push.

## Commandes (depuis `medisecours-backend/`)

```bash
php bin/console app:repair-schema --no-interaction
php bin/console app:seed-messaging-full --no-interaction
php bin/console app:seed-messaging-full --skip-messages --no-interaction   # profils et soins uniquement
php bin/console app:seed-messaging-full --purge --no-interaction           # AVANT la mise en production
```

En `prod`, ajouter `--force`. Le seed est idempotent (upsert par e-mail / nom de centre / contexteKey).

Le centre « Centre Pasteur du Cameroun » est créé avec les données publiques vérifiées (site officiel + Google Maps, novembre 2026) : 451 rue 2005, Yaoundé 2 (Messa), 3.87213 / 11.51142, +237 691 819 685, cpc@pasteur-yaounde.org, https://www.pasteur-yaounde.org/, ouvert 24 h/24, laboratoire public, vérification `VERIFIE`, source `google_places`, `lastSyncedAt` renseigné.

## Identifiants

**Mot de passe commun : `Seed@2026!`**

| Profil | E-mail |
|---|---|
| Admin plateforme (portail d'administration) | `admin.platforme@seed.medisecours.local` |
| Directrice du Centre Pasteur | `manager.pasteur@seed.medisecours.local` |
| Médecin généraliste | `dr.medecine@seed.medisecours.local` |
| Pédiatre | `dr.pediatrie@seed.medisecours.local` |
| Biologiste | `dr.biologie@seed.medisecours.local` |
| Infirmière | `staff.infirmier@seed.medisecours.local` |
| Sage-femme | `staff.sage_femme@seed.medisecours.local` |
| Technicien laboratoire | `staff.technicien_labo@seed.medisecours.local` |
| Manipulateur radio | `staff.manipulateur_radio@seed.medisecours.local` |
| Pharmacien | `staff.pharmacien@seed.medisecours.local` |
| Réceptionniste | `staff.receptionniste@seed.medisecours.local` |
| Aide-soignante | `staff.aide_soignant@seed.medisecours.local` |
| Ambulancier | `staff.ambulancier@seed.medisecours.local` |
| Archiviste | `staff.archiviste@seed.medisecours.local` |
| Patients (30) | `patient1-1@seed.medisecours.local` … `patient3-10@seed.medisecours.local` |

Chaque médecin a 10 patients, un dossier médical au Centre Pasteur, deux consultations terminées et un événement de dossier. Les personnels sont tous validés et rattachés au centre.

## Scénarios créés

- 30 conversations directes médecin ↔ patient (messages lus et non lus pour les compteurs)
- Groupe « Équipe soins Pasteur » avec message épinglé 7 jours, réactions et mention @membre
- Sondage santé Oui/Non avec 4 votes Oui et 2 votes Non
- Communauté du manager avec les patients, médecins et personnels du centre
- Liste de diffusion du médecin en lecture seule
- Historique d'appels (vidéo manqué + audio terminé) avec une ligne `Call` pour le compteur
- Messages avec `payload.mentions` pour le surlignage et les notifications
- Tous les messages portent `payload.kind = 'seed'` et un UUID

## Purge sécurisée

La purge cible uniquement les e-mails se terminant par `@seed.medisecours.local`, les conversations associées et le centre marqué `SEED-MSG-2026`. Les comptes réels et les autres centres sont conservés. Suppression dans l'ordre des clés étrangères, dans une transaction unique.
