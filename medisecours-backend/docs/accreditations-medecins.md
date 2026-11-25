# Accréditations médicales multi-spécialités

Ce circuit remplace la validation d'un compte médecin limitée à une seule
spécialité. Un médecin conserve **un seul profil**, quelle que soit sa
spécialité ou son établissement. Chaque spécialité possède sa propre fiche
d'accréditation, ses propres pièces et sa propre décision.

## Principe

- Le profil du médecin n'est jamais dupliqué.
- Les affiliations multiples restent gérées par `affiliation_medecin`.
- `Medecin.etablissementActif` désigne simplement l'établissement courant.
  Le changement de contexte ne modifie ni les statuts d'affiliation, ni les
  accréditations, ni les données médicales.
- Les contrôles automatiques préparent la décision. Ils ne certifient jamais
  l'authenticité d'un numéro auprès de l'Ordre.

## Vérification auprès de l'Ordre

Il n'existe pas d'API officielle de vérification de l'Ordre des médecins du
Cameroun. Le registre public est consultable à l'adresse :
`https://onmc.app/tableau_de_lordre`.

La consultation est donc **manuelle et tracée** :

1. L'administrateur ouvre le registre public.
2. Il recherche le numéro déclaré.
3. Il enregistre le résultat observé et la référence de sa recherche via
   `POST /api/admin/accreditations/{id}/onmc`.
4. La validation finale n'est possible qu'après cette trace. Les libellés
   parlent de « consultation du registre tracée », jamais de « vérifié par
   l'Ordre ».

Le format accepté pour un numéro est `^(?:P)?[0-9 -]{1,8}/(?:19[5-9]\d|20\d{2})$`.
Un préfixe `P` ou la présence de tirets déclenche un avertissement de
confirmation humaine. La normalisation utilisée pour détecter les doublons
supprime les espaces et les tirets tout en conservant le préfixe `P`.

## Statuts

| Statut      | Signification |
|-------------|---------------|
| `BROUILLON` | Fiche en cours de constitution, modifiable. |
| `SOUMIS`    | Dossier transmis, en attente d'instruction. |
| `EN_REVUE`  | Complément demandé, le médecin peut déposer de nouvelles pièces. |
| `VALIDE`    | Spécialité active sur le profil du médecin. |
| `REJETE`    | Dossier refusé avec motif obligatoire. |
| `SUSPENDU`  | Spécialité suspendue. |

Une décision `VALIDE` recalcule automatiquement `Medecin.specialites`. Le champ
historique `Medecin.specialite` reste renseigné avec la première spécialité
validée pour ne pas casser les écrans existants.

`Medecin.estValide` reste la validation du compte, gérée par
`AdminMedecinController`. Une spécialité en attente n'empêche donc pas un
médecin de se connecter pour compléter son dossier.

## Pièces exigées

Quatre pièces sont requises pour chaque spécialité :

- `DIPLOME`
- `ATTESTATION_ORDRE`
- `CNI` (contrôle de la plateforme, pas une exigence de l'Ordre)
- `PHOTO`

Types complémentaires acceptés : `CARTE_PROFESSIONNELLE`, `EQUIVALENCE`,
`CASIER_JUDICIAIRE`, `ATTESTATION_FORMATION`, `AUTRE`.

Chaque fichier fait l'objet d'un contrôle de taille (5 Mo maximum), de type
MIME et d'octets magiques. Une empreinte SHA-256 est conservée. Le contenu est
stocké en base dans `accreditation_document.contenu` en base64, avec accès
restreint au médecin propriétaire, aux administrateurs et aux managers d'un
établissement auquel le médecin est affilié.

## Routes

### Médecin

- `GET /api/medecin/accreditations`
- `POST /api/medecin/accreditations`
- `PATCH /api/medecin/accreditations/{id}`
- `DELETE /api/medecin/accreditations/{id}`
- `POST /api/medecin/accreditations/{id}/documents` (multipart `type`, `file`)
- `DELETE /api/medecin/accreditations/documents/{id}`
- `POST /api/medecin/accreditations/{id}/submit`
- `GET /api/medecin/contexte`
- `PATCH /api/medecin/affiliations/{id}/actif`

### Partagé

- `GET /api/accreditations/documents/{id}` : téléchargement contrôlé.

### Administration

- `GET /api/admin/accreditations?statut=&q=`
- `GET /api/admin/accreditations/{id}`
- `POST /api/admin/accreditations/{id}/onmc`
- `POST /api/admin/accreditations/{id}/decision`

Les réponses de détail contiennent `contexte` : toutes les fiches du médecin,
ses spécialités validées et toutes ses structures d'affiliation. La décision
accepte `VALIDE`, `REJETE`, `EN_REVUE` ou `SUSPENDU`, avec un `motif` et un
`commentaire` facultatif ; l'auteur et la décision sont tracés dans
`verification_event`.

### Établissement

Un directeur ou gestionnaire actif peut instruire les dossiers des médecins
affiliés à son établissement. Un administrateur peut préciser `?centre=`.

- `GET /api/etablissement/accreditations?centre=&statut=&q=`
- `GET /api/etablissement/accreditations/{id}?centre=`
- `POST /api/etablissement/accreditations/{id}/onmc?centre=`
- `POST /api/etablissement/accreditations/{id}/decision?centre=`

L'accès est refusé si le médecin n'a pas d'affiliation `ACCEPTEE` avec
l'établissement.

## Interfaces

- `/medecin/verification` : constitution des dossiers, dépôt par glisser-déposer,
  aperçu avant envoi, contrôles et soumission.
- `/admin/verification` : file d'instruction, aperçu/téléchargement des pièces,
  trace du registre public et décision.
- `/espace-etablissement/verification` : même circuit pour les médecins affiliés.

Les anciennes routes `/medecin/accreditations` et `/admin/accreditations`
rendent le même espace pour ne pas casser les favoris.

## Notifications

À chaque étape, le médecin reçoit une notification in-app, un Web Push avec
lien profond vers son dossier et un email brandé : création et modification de
fiche, ajout ou retrait d'une pièce, soumission, consultation du registre,
décision de validation, refus, complément ou suspension. Les administrateurs
sont notifiés sur les trois canaux à la soumission et à chaque décision.
L'échec du transport email ne bloque jamais le circuit.

## Données de test

Création :

```bash
php tools/ensure-test-users.php
php tools/seed_accreditations_test.php
```

Suppression après la mise en production :

```bash
php tools/remove_accreditations_test.php
```

| Compte | Spécialités | Établissements |
|--------|-------------|----------------|
| `accredit.test1@medisecours.local` | Médecine générale, validée | 1 |
| `accredit.test2@medisecours.local` | Cardiologie, transmise | 1 |
| `accredit.test3@medisecours.local` | Pédiatrie et gynécologie, validées | 2 |
| `accredit.test4@medisecours.local` | Chirurgie validée, dermatologie en complément | 2 |

Mot de passe des quatre comptes : `Accredit@2026!`.

## Schéma

La migration `Version20261124000000` crée les tables
`accreditation_medecin`, `accreditation_document`, `verification_event` et les
colonnes `specialites` / `etablissement_actif_id` de `user`. Le même DDL
idempotent est rejoué par `app:repair-schema` et par le mécanisme de
réparation à l'exécution, afin qu'un déploiement partiel ne laisse pas le
circuit indisponible.
