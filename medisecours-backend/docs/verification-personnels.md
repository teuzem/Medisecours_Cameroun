# Vérification des personnels de santé

Le manager de l'établissement est l'autorité finale : il consulte chaque pièce,
consigne la vérification du registre puis valide, refuse, demande un complément
ou suspend le compte. Les administrateurs disposent du même circuit pour
centraliser l'activité de tous les établissements et reprendre la main.

## Statuts

`EN_ATTENTE`, `EN_REVUE`, `VALIDE`, `REJETE`, `SUSPENDU`.

Le contrôle automatique vérifie la présence d'un diplôme et d'une CARMED, la
lisibilité des fichiers, le format du numéro d'ordre, les doublons et la date.
Il ne certifie jamais l'authenticité : la consultation du registre reste une
action humaine tracée (`VERIFIE`, `INTROUVABLE`, `NON_VERIFIE`).

## Routes

### Établissement

- `GET /api/etablissement/verification-personnel?centre=&statut=&q=`
- `GET /api/etablissement/verification-personnel/{id}?centre=`
- `POST /api/etablissement/verification-personnel/{id}/onmc?centre=`
- `POST /api/etablissement/verification-personnel/{id}/decision?centre=`
- `POST /api/etablissement/verification-personnel/{id}/documents?centre=` (multipart `type`, `titre`, `file`)

### Administration

- `GET /api/admin/verification-personnel?statut=&q=`
- `GET /api/admin/verification-personnel/{id}`
- `POST /api/admin/verification-personnel/{id}/onmc`
- `POST /api/admin/verification-personnel/{id}/decision`

### Personnel

- `GET /api/personnel/verification`
- `POST /api/personnel/verification/documents` (multipart)
- `DELETE /api/personnel/verification/documents/{id}`
- `POST /api/personnel/verification/submit`
- `GET /api/personnel/documents/{id}/file`
- `POST /api/personnel/documents/{id}/decision` (manager ou admin)

Les décisions acceptent `VALIDE`, `REJETE`, `EN_REVUE` et `SUSPENDU`, avec
`motif` et `commentaire`. Chaque étape alimente `personnel_verification_event`.

## Interfaces

- `/personnel/verification` : constitution du dossier et suivi de la décision.
- `/espace-etablissement/verification-personnel` : instruction et validation définitive par le manager.
- `/admin/verification-personnel` : centralisation pour les administrateurs.

## Schéma

La migration `Version20261125110000` ajoute les colonnes de suivi sur `"user"`
et crée la table `personnel_verification_event`.

## Notifications

`VerificationNotificationService` centralise les trois canaux pour chaque
action : notification in-app, Web Push (avec lien profond vers le dossier) et
email brandé `EmailBrand`. Sont notifiés : le personnel, les managers actifs de
son établissement et tous les administrateurs. Cela couvre la création du
dossier, l'ajout/retrait d'une pièce, la soumission, la consultation du registre,
la décision sur chaque pièce et la décision finale, y compris la suspension et
le complément. Les emails de validation/refus restent les modèles dédiés existants.
