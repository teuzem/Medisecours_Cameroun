# Circuit consultation présentielle — complet

## Principe

Le parcours reste dans le cycle du dossier médical : accueil, soins, orientation
vers un spécialiste, consultation, compte rendu, clôture du dossier. La
consultation présentielle n’est pas un parcours parallèle.

## Étapes

1. **Accueil** : `POST /api/personnel/dossiers` crée ou rouvre le dossier et écrit
   les événements `ACCUEIL` et `SIGNE_VITAUX`.
2. **Orientation** : `POST /api/personnel/dossiers/{id}/orienter-consultation`
   crée une `Consultation` en `PRESENTIEL`, `OUVERTE`, liée au dossier, et écrit
   l’événement `CONSULTATION`. Les médecins de la spécialité, les managers, les
   admins et le patient sont notifiés (in-app, Push, email).
3. **Liste** : `GET /api/consultations-presentielles` avec filtres `statut` et
   `dossier`, filtrée selon le rôle.
4. **Prise en charge** : `POST /api/consultations-presentielles/{id}/prendre`
   par un médecin habilité dans son établissement actif. Le patient est notifié.
5. **Compte rendu** : `POST /api/consultations-presentielles/{id}/terminer`
   avec `compteRendu`. `ConsultationClosureService` rattache la consultation au
   dossier, incrémente les visites et publie l’événement de fin.
6. **Absence** : `POST /api/consultations-presentielles/{id}/absent` clôture en
   `ANNULEE` et notifie le patient.

## Contexte d’exercice

`GET /api/medecin/contexte` renvoie l’établissement actif, le service actif, la
liste des affiliations acceptées avec leur service, les services médicaux de
l’établissement et les spécialités validées.

`PATCH /api/medecin/affiliations/{id}/actif` accepte optionnellement
`{"service": "..."}` : il change l’établissement courant et enregistre le
service dans l’affiliation et sur le médecin. Un médecin qui exerce plusieurs
fonctions change ainsi de contexte en un seul geste.

Les colonnes `service_actif` (user) et `service_medical` (affiliation_medecin)
sont ajoutées par la migration `Version20261125140000`.

## Interfaces

- `/medecin/consultations-presentielles` — bascule établissement/service, file,
  prise en charge, compte rendu, absence, dossier du patient.
- `/patient/consultations-presentielles` — suivi et compte rendu.
- `/personnel/orientations` — recherche de dossier, spécialité, priorité, motif.
- `/espace-etablissement/consultations` — suivi des demandes et interventions.
- `/admin/consultations` — vue nationale.

Toutes les interfaces utilisent le même système de composants que les workspaces
de vérification et de SOS : pleine largeur, cartes à rayons fins, statistiques,
journal et notifications.

## Suivi hospitalier et contextes réels

- `POST /api/consultations-presentielles/{id}/arrivee` enregistre l’arrivée du
  patient, horodate `dateConsultation` et écrit l’événement dans le dossier.
- `POST /api/consultations-presentielles/{id}/hospitaliser` crée une
  `Hospitalisation` en mode `CONSULTATION`, avec service, diagnostic et motif,
  rattache sa référence à la consultation et notifie le patient et l’établissement.
- L’orientation enregistre le service médical et l’origine (`ACCUEIL` ou `SOINS`).
- Les consultations affichent ces informations et la référence d’hospitalisation.
- Les migrations `Version20261125140000` et `Version20261127100000` ajoutent les
  colonnes de contexte et de suivi hospitalier.

## Vérifications

- Accueil `201`, orientation `201`, liste `200`, prise en charge `200`,
  compte rendu `200`, détail avec 11 événements de dossier.
- Bascule de contexte `200` avec `serviceActif = Urgences`.
- Chaîne étendue vérifiée : accueil `201`, orientation `201` avec service
  `Consultations externes` et origine `SOINS`, arrivée `200`, prise en charge
  `200`, compte rendu `200`, hospitalisation `201` (`HOSP-…`), détail avec
  17 événements de dossier et référence d’hospitalisation conservée.
- Cinq pages OUVERTES en navigateur pour les cinq rôles, sans erreur ni
  débordement ; liens de navigation ajoutés dans les layouts médecin, patient,
  personnel, établissement et admin.
- `php -l`, parité i18n FR/EN : OK. Une erreur TypeScript signalée dans
  `src/app/a-propos/AboutContent.tsx` provient d’une session parallèle et est
  extérieure au circuit de consultation.
