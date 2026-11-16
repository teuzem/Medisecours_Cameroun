# Tableaux de bord personnels - workflows et recettes

Dernière mise à jour : 20 novembre 2026 · Audience : équipe produit / QA MediSecours

Ce document liste les circuits numériques par rôle et la recette manuelle
attendue. Chaque circuit est tracé au dossier (événements horodatés par
`dossier_evenement`) et visible par l'équipe validée en temps réel.

## Comptes de démonstration (recette uniquement)

Générés par `app:seed-demo-personnels` (password commun `Demo@2026!`) :

| Rôle | Compte |
|---|---|
| Sage-femme | demo.sagefemme@medisecours.cm |
| Aide-soignant | demo.aidesoignant@medisecours.cm |
| Manipulateur radio | demo.radio@medisecours.cm |
| Archiviste | demo.archiviste@medisecours.cm |
| Infirmier | demo.infirmiere@medisecours.cm |
| Pharmacien | demo.pharmacienne@medisecours.cm |
| Accueil | demo.accueil@medisecours.cm |
| Ambulancier | demo.ambulancier@medisecours.cm |
| Technicien labo | demo.labo@medisecours.cm |
| Gestionnaire | demo.gestionnaire@medisecours.cm |

---

## Circuits par rôle

### Sage-femme - Maternité (`/personnel/maternite`)

1. **Créer un suivi** : choisir le dossier clôturé/ouvert d'une patiente,
   DDR (DPA auto = DDR+280 j), parité, risque, antécédents (HTA,
   diabète gestationnel, césarienne antérieure, gémellaire, anémie…).
2. **CPN n°1..n** : date, poids, TA, HU, BCF, mouvements actifs, œdèmes,
   albuminurie, **VAT (0-5), IPTp-SP (0-3), fer+folique**, examens
   prescrits, prochain RDV.
   - Alertes automatiques : prééclampsie, RCIU, BCF anormal, MAF absents,
     albuminurie positive, **terme dépassé (≥42 SA)**, **RDV non honoré**.
3. **Courbes de suivi** : poids et hauteur utérine en fonction du terme
   (comparaison à la borne basse SA−4).
4. **Accouchement** : voie, **Apgar 1/5/10**, sexe, taille, périmètre
   crânien, poids, épisiotomie, allaitement immédiat, **vaccins EPI
   (BCG, Polio 0, Hépatite B)**, complications.
5. **CPON (postnatal)** : J2 / J7 / J28-42 / J180 - allaitement,
   involution utérine, température, pertes sanguines, seins.
   Alertes : fièvre ≥38 °C, pertes abondantes, atonie utérine.
6. **Carnet de maternité** : bouton « Imprimer le carnet » sur la fiche -
   document A4 (DDR/DPA, tableau des CPN, accouchement, signatures).
7. **Tableau de bord** : grossesses suivies, naissances imminentes
   (≤14 j), risque élevé, CPN du jour (+ CPON ce mois, Apgar bas
   <7 ce mois).

### Aide-soignant - Feuille de nursing (`/personnel/nursing`)

1. **Patient** : sélectionner le dossier (le picker cherche nom/n°).
2. **Soins d'accompagnement** (1 tap = 1 acte tracé) :
   toilette complète/partielle, aide au repas, aide à l'hydratation,
   aide à l'habillage, mobilisation/installation, prévention d'escarre,
   aide au transfert, marche accompagnée.
3. **Surveillances** (rôle propre) : élimination, comportement, douleur,
   sommeil.
4. **Transmission ciblée** (obligatoire : cible + actions) :
   cible (donnée observée) → actions → résultat. Jamais de jugement de
   valeur ni de diagnostic médical.
5. **Traçabilité** : chaque acte crée un événement NURSING au dossier,
   tracé avec l'auteur et l'horodatage. Annulation possible pendant
   15 minutes par l'auteur uniquement.
6. **Tableau de bord** : actes du jour, patients suivis, transmissions
   ciblées, actes sur 7 jours.

### Manipulateur radio - Imagerie (`/personnel/imagerie`)

1. Demande (créée par le soignant ou le plateau) → **Programmer** (créneau,
   salle, notification patient) → **Réaliser** (consentement tracé,
   grossesse écartée chez la femme en âge de procréer, allergie contraste)
   → **Compte rendu** (+ upload PDF/image, + **modèle de compte rendu**)
   → **Valider** (signature manuscrite + empreinte SHA-256) → **Publier**
   (au dossier + notification patient).
2. **Visionneuse PACS** : zoom, rotation 90°, inversion N/B,
   contraste/luminosité - pour tout document image joint.
3. **Modèles** : Thorax, ASP, rachis lombaire, membre, écho obstétricale
   (fr/en) insérés en un clic dans le compte rendu.
4. **Tableau de bord** : examens du jour, comptes rendus à valider,
   publiés, urgents/STAT.

### Archiviste - Archives (`/personnel/archives`)

1. **Versement** : dossier clôturé → cote attribuée, complétude
   vérifiée, motif.
2. **Rangement** : rayon / étage / boîte.
3. **Sorties** : emprunt journalisé (motif, emprunteur, sortie) -
   **restitution** horodatée. Les emprunts non restitués depuis
   **15 jours** sont signalés (KPI « Emprunts non restitués » et badge
   rouge au journal).
4. **Numérisation** : document scanner joint à la fiche.
5. **Échéance de conservation** : 20 ans après la clôture ; les
   archives éligibles apparaissent dans l'onglet « Échéances » ;
   **procès-verbal d'élimination imprimable** (cote, patient, dossier,
   échéance, nombre de pièces, bloc signature) + **élimination**
   journalisée (motif, horodateur, auteur).

---

## Vérifications automatisées

| Vérification | Commande | Attendu |
|---|---|---|
| TypeScript | `npx tsc --noEmit` | 0 erreur |
| i18n (clés FR/EN + interpolations) | `node --test src/lib/i18nKeys.test.mjs` | 4/4 pass |
| Tests lib frontend | `node --test src/lib/*.test.mjs` | pass |
| Syntaxe PHP structurelle | `node tools/check-php-syntax.cjs ../medisecours-backend/src ../medisecours-backend/migrations` | 395+ fichiers OK |
| Tests unitaires backend | `vendor/bin/phpunit tests/Unit` (PostgreSQL requis) | pass |
| Build production | `npm run build` | succès |

## Points d'attention (pièges connus)

- **Ne jamais publier** un compte rendu non validé (signature) - le
  statut VALIDE → PUBLIE est imposé côté API.
- **Ne jamais clore une grossesse** sans motif (CLOTURE exige un motif).
- **Le journal d'archives** trace chaque sortie - pas d'exception.
- **L'annulation de nursing** expire après 15 minutes ; après, la saisie
  est définitive (traçabilité légale).
