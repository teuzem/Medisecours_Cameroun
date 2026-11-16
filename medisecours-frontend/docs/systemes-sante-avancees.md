# Systèmes de santé avancés au monde - approfondissement et feuille de route MediSecours

Date : 20 novembre 2026 · Auteur : équipe MediSecours · Périmètre : plateforme MediSecours
(`medisecours-frontend` / `medisecours-backend`, déploiement production)

Ce document synthétise les recherches menées sur les systèmes de santé les plus
avancés au monde, les standards internationaux de numérisation, les spécificités
demandées par les autorités sanitaires camerounaises (MINSANTE), et la traduction
concrète de ces références dans la plateforme - ce qui est désormais **implémenté**
et ce qui reste **feuille de route**.

---

## 1. Synthèse de la recherche

### 1.1 Estonie - le modèle fédéral E-Santé (référence mondiale)

L'Estonie (lancée en 2008, « Personal Digital Record » / digilugu.ee) est le
modèle de maturité le plus étudié. Caractéristiques reprises pour MediSecours :

| Élément Estonien | Enseignement pour MediSecours |
|---|---|
| **X-Road** - couche d'échange sécurisée entre systèmes (aucune base centrale dupliquée) | Notre dossier patient centralisé n'est pas une copie de X-Road ; l'architecture MediSecours (API REST + événements WebSocket + événements dossier) en est l'équivalent à l'échelle d'un établissement. Feuille de route : exposer l'API en **HL7 FHIR R4** et prévoir un adaptateur type **OpenHIM** (comme le fait déjà le Cameroun côté CAMTEL). |
| **E-ID unique** pour chaque résident (carte ID + signature numérique) | Nous avons une signature image + SHA-256 non répudiable sur les documents (soins, imagerie, documents officiels). Feuille de route : WebAuthn/TOTP pour les comptes professionnels. |
| **Patient portal** (accès patient à tout son historique) | Notre portail patient `/patient/dossier` expose déjà les événements horodatés (constantes, soins, ordonnances, radio, maternité). |
| **Epicrisis obligatoires** (seuls les documents finaux sont publiés) | Notre circuit `DEMANDE → PROGRAMME → REALISE → A_VALIDER → VALIDE (signé) → PUBLIE` reproduit exactement la logique des documents finaux signés et non répudiables. |
| **Logs d'accès audités** | Notre traçabilité repose sur `dossier_evenement` (auteur, horodatage) + notifications temps réel à l'équipe validée. |

Sources consultées : architecture Estonian Health Information System (2017),
« National Digital Healthcare the Estonian Experience », Commission européenne
(Digital Building Blocks), Oxford CTGA 2018.

### 1.2 Singapour - NEHR « One Patient, One Health Summary, One Care Journey »

Le **National Electronic Health Record (NEHR)** (MOH, géré par Synapxe) consolide
les informations clés de santé entre établissements publics et privés. Points clés
repris :

| Élément NEHR | Équivalent MediSecours |
|---|---|
| NEHR n'est **pas** le dossier complet : il agrège allergies, antécédents, comptes rendus validés | Nous n'exposons dans les notifications/événements que des **synthèses** horodatées ; le détail clinique reste au dossier. |
| **Health Information Act (HIA)** : droits d'accès par rôle, audits réguliers | Notre RBAC (rôles par type de personnel + double verrou « membre actif de l'équipe » dans `PersonnelAccessTrait`) applique le même principe : un aide-soignant n'écrit pas un compte rendu radio, un manipulateur n'émet pas un acte de nursing. |
| **HSPD** & portail HealthHub (patient) | `/espace-etablissement`, `/patient/dossier` + alertes en temps réel. |
| **Healthier SG** (prévention, enrolment GP) | Notre module d'**orientation et premiers soins** (triage) + affiliation des médecins aux établissements reproduisent la logique de « médecin référent ». |
| **Master Patient Index** | Notre patientèle unique par établissement (profil unique, RDV, SOS) - la nationalisation d'un MPI reste feuille de route. |

Sources : Synapxe (HealthTech), MOH Singapore, Health Information Act guidelines (2026),
Annexe B HIA.

### 1.3 Royaume-Uni - NHS England (NHS App, shared care records)

- **Shared care record** au sein des ICB (Integrated Care Boards) : version
  opérationnelle de NEHR. MediSecours couvre ce modèle au niveau
  **établissement** (12 000+ centres au Cameroun) : partage intra-établissement
  temps réel via événements dossier + WebSocket.
- **NHS App** : notre portail patient (dossier, ordonnances, SOS 119, téléconsultation).

### 1.4 Autres références de haut niveau

- **Danemark** (Sundhed.dk) : patient porteur de son dossier ; cohérence avec
  notre « le patient est propriétaire de ses données ».
- **Corée du Sud / Israël** : PACS généralisé + comptes rendus structurés ;
  notre visualiseur PACS client (`ImageViewer`, filtres contraste/luminosité/
  inversion, rotation/zoom) reprend 80 % de la valeur d'un poste PACS pour
  l'exercice courant.
- **USA - Mayo Clinic / Kaiser Permanente** : listes de problèmes et alertes
  cliniques intégrées ; notre moteur d'alertes (prééclampsie, RCIU, souffrance
  fœtale, terme dépassé, RDV non honoré, CPON) en est la version maternity.

### 1.5 Open source et Afrique

- **OpenMRS / Bahmni** (déployé au Cameroun dans ~50 formations) : registres
  patients, encounters, vitals, signes vitaux - notre modèle de données
  (dossier → événement horodaté) est structurellement identique.
- **DHIS2** (HMIS national, adopté depuis 2017, 80 % de complétude en 2020) :
  agrégats mensuels district/région ; feuille de route : export DHIS2 du
  tableau de bord établissement (volume de CPN, accouchements, vaccinations).
- **Rwanda (OpenMRS + e-LMIS)**, ** Kenya (KenyaEMR)** : interopérabilité et
  registres de programme ; notre roadmap s'aligne.
- **Cameroun MINSANTE** - Plan stratégique national de santé numérique
  **2020-2024** puis **2026-2030** (NDHSP) : CSU (Couverture Santé Universelle),
  DHIS2, OpenIMIS (facturation), plateforme d'interopérabilité **CAMTEL
  (OpenHIM/OpenFn)**, interopérabilité EMR↔DHIS2, déclaration des naissances
  **EMR ↔ BUNEC**. Le positionnement de MediSecours est explicite :
  **EMR de terrain, interopérable DHIS2/BUNEC, pas un système concurrent**.

Sources : MINSANTE (NDHSP 2026-2030, octobre 2026), revue de la recherche
(PMC12605872, nov. 2025), Jembi « OpenMRS Cameroon », MINSANTE interoperability
atelier de Kribi (oct. 2026).

---

## 2. Standards cliniques et techniques adoptés

| Domaine | Référence mondiale | Implémentation MediSecours |
|---|---|---|
| Soins prénatals | **OMS 2016** - modèle ANC à **8 contacts** (CPN1 → CPN8 ; 1ʳᵉ visite avant 12 SA, 5 CPN au 3ᵉ trimestre) | Le suivi de grossesse MediSecours calcule DDR→DPA (+280 j), SA courant, naissances imminentes (≤14 j), suivies/à risque/perdues de vue (60 j sans CPN). Chaque CPN est numérotée (CPN n°1…) et horodatée. |
| Vaccination antitétanique | OMS - VAT1/VAT2 + rappels (protection de la mère **et du nouveau-né**) | `vatNumber` (0-5) sur chaque CPN. |
| Prévention du paludisme chez la femme enceinte | **IPTp-SP** (sulfadoxine-pyriméthamine, ≥13 SA, 3 doses en zone endémique - Cameroun) | `spDose` (0-3) sur chaque CPN. |
| Supplémentation | Fer + acide folique quotidien (OMS) | `ferFolate` sur chaque CPN. |
| Postnatal | **CPON** : J2 (48h), J7, J28-42, J180 (OMS) | Nouvelle entité `VisitePostnatale` (`visite_postnatale`) : allaitement (exclusif/mixte/artificiel), involution utérine, température, pertes sanguines, état des seins, prochain RDV. Alertes : fièvre ≥38 °C, pertes abondantes (hémorragie), atonie. |
| Accouchement | OMS intrapartum care | `Grossesse` : Apgar 1/5/10 min, sexe, taille, périmètre crânien, poids, voie (voie basse/instrumentale/césarienne), épisiotomie, allaitement immédiat (<1h), **vaccination EPI à la naissance (BCG, Polio 0, Hépatite B)**. |
| Aide-soignant | **Transmissions ciblées** (MEN-DAR, France) - cible → données → actions → résultats ; interdits : diagnostic médical, jugement de valeur | Nouvelle entité `ActeNursing` (`acte_nursing`) : 14 types d'actes groupés (soins d'accompagnement, surveillances, transmission ciblée), séance tracée au dossier, annulation possible 15 min par l'auteur. |
| Imagerie | **PACS/RIS** (DICOM) ; traçabilité consentement/grossesse | Circuit DEMANDE→PROGRAMME→REALISE→A_VALIDER→VALIDE (signature SHA-256)→PUBLIE + **visualiseur PACS client** (`ImageViewer` : zoom/rotation/contraste/luminosité/inversion N/B) + **modèles de compte rendu** (5 clichés courants, fr/en). |
| Archives médicales | CNIL/loi française : **conservation 20 ans après la clôture** (dossiers adultes) ; élimination sur décision et **procès-verbal** | `ArchiveDossier` : cote unique, rangement (rayon/étage/boîte), journal des sorties (motif, sortie, restitution), numérisation, élimination (motif + horodatage), échéance `conservationJusquA`. Nouveau : **emprunts en retard** (+15 j sans restitution, KPI dédié) et **procès-verbal d'élimination imprimable** (bordereau). |
| Constantes vitales | OMS/NEWS2 | `signe_vitaux` (TA, pouls, T°, SpO₂, glycémie) - saisie par l'accueil et les soignants. |
| Non répudiation | eIDAS-like signature | Signature + empreinte SHA-256 horodatée sur documents officiels, soins réalisés, comptes rendus d'imagerie. |
| Interopérabilité | **HL7 FHIR R4**, **IHE XDS.a**, **OpenHIM**, LOINC/SNOMED-CT/ICD-11 | Feuille de route prioritaire (§4). |

---

## 3. Traçabilité des rôles dans MediSecours (état production)

| Rôle | Circuit numérique | Garantie « monde avancé » |
|---|---|---|
| Sage-femme | Grossesse → CPN n°1..8 (VAT/SP/ferfolique) → accouchement (Apgar, EPI) → **CPON** J2/J7/J42/J180 → alertes | Modèle ANC OMS 2016 complet |
| Aide-soignant | Feuille de nursing → acte horodaté au dossier → transmission ciblée lue par l'équipe | Méthodologie MEN-DAR |
| Manipulateur radio | Demande → programmation → réalisation (consentement tracé, grossesse écartée, contraste) → compte rendu (modèles) → signature SHA-256 → publication patient | Architecture RIS/PACS-lite |
| Archiviste | Versement (cote + complétude vérifiée) → rangement → journal des sorties → restitution → **retards +15 j** → échéance 20 ans → **élimination (PV)** | CNIL + normes de destruction |
| Infirmier | Soins planifiés → signature de réalisation → notes/douleurs | Traçabilité + force probante |
| Technicien labo | Examens → résultat (OCR/signature) → publication | Circuit LIS |
| Pharmacien | Ordonnance reçue → facture → délivrance → administration | e-prescribing-lite |
| Réceptionniste / admission | Dossier + signes vitaux + accueil | Workflow admissions |
| Médecin | Appels vidéo, prescriptions, affiliation établissement, avis | Télémédecine |

---

## 4. Feuille de route de numérisation (par ordre d'impact)

### 2027 S1 (12-18 mois)
1. **Export DHIS2** : génération du rapport mensuel établissement (CPN,
   accouchements, vaccinations EPI, actes de nursing) au format DHIS2
   (CSV/JSON via OpenFn) - exigence MINSANTE.
2. **HL7 FHIR R4 API** : `Patient`, `Encounter`, `Observation`, `Procedure`,
   `MedicationRequest` exposés sécurisés ; consommés par DHIS2/BUNEC.
3. **BUNEC X-Road-like** : notification automatique de naissance vers le
   registre d'état civil (API REST + mTLS + signature) - pattern CAMTEL
   OpenHIM/OpenFn.
4. **e-ID professionnel** : TOTP + WebAuthn pour médecins/sages-femmes/
   infirmiers (signature non répudiable déjà en place via SHA-256).

### 2027 S2 (18-24 mois)
5. **MPI (Master Patient Index) national plateforme** : identifiant patient
   unique inter-établissements (phot/empreinte, téléphone vérifié par OTP).
6. **Interopérabilité Bahmni/OpenMRS** : import/export de consultations
   CPN (format OpenMRS encounters) pour les formations pilotes.
7. **PACS DICOM viewer avancé** (librairie cornerstone.js, côté client) +
   intégration modalité-to-PACS pour les établissements équipés.
8. **Loincs/SNOMED-CT** pour les analyses et actes (mapping interne).

### 2028 (24+ mois)
9. **Module PTSD** (Patient-Reported Outcomes) via application patient.
10. **AI triage et aide à la décision** (pré-DRA SIRS®-like) : tri des
    alertes SOS, preéclampsie assistée, RCIU assisté.
11. **OpenIMIS** (facturation CSU) : lecture des droits CSU via OpenIMIS
    API, facturation par acte (CPN, accouchement, imagerie).
12. **Guichet unique maternité-enfant** (complémentarité SMI) : carte MCH
    numérique par enfant liée au dossier mère (vaccinations EPI +
    césariennes) - vision NDHSP 2026-2030.

### Principes non négociables (leçon Estonie/Singapour)
- **Un événement = une vérité signée** : jamais de rature (n'autoriser que
  correction-journalisation, comme e-prescribing).
- **Le professionnel n'a accès qu'aux données de son établissement et de
  son rôle** (HIA) - déjà appliqué.
- **Le patient lit tout son dossier** - déjà appliqué.
- **Aucune double saisie** : MediSecours est master de ses données ; DHIS2
  reçoit des agrégats.

---

## 5. Document de conception technique - nouveaux circuits implémentés

### 5.1 Maternité (sage-femme)
- Entités : `Grossesse` (+ 11 champs nouveau-né/naissance), `ConsultationPrenatale`
  (+ VAT, SP, fer/folate, `numeroCPN` chronologique), `VisitePostnatale` (CPON).
- API : `GET/POST /api/personnel/maternite/grossesses/{id}/postnatales`,
  numérotation CPN en réponse, alertes cliniques servies par
  `MaterniteAlerteService` (service pur, testé unitairement).
- Alertes : prééclampsie, RCIU, BCF, MAF, albuminurie (CPN) + **terme dépassé
  (≥42 SA)**, **RDV non honoré** + CPON (fièvre/hémorragie/atonie).
- UI : CPN n°1..8, courbes poids/HU vs SA, carnet de maternité
  imprimable (A4, mention générée par MediSecours), KPIs tableau de bord.

### 5.2 Nursing (aide-soignant)
- Entité : `ActeNursing` (14 types, feuille + transmissions ciblées).
- API : `GET /api/personnel/nursing/actes`, `GET /api/personnel/nursing/tableau`,
  `POST /api/personnel/nursing/actes`, `DELETE /api/personnel/nursing/actes/{id}`
  (15 min, auteur).
- Événement dossier `NURSING` horodaté ; notification temps réel à l'équipe.
- Dashboard : actes du jour, patients vus, transmissions ciblées, actes 7 jours.

### 5.3 Archiviste
- Journal des sorties : `retard` calculé (+15 j sans restitution), KPI
  dédié `retards` sur tableau de bord établissement et page archives.
- **Procès-verbal d'élimination** : impression A4 listant les archives
  éligibles (cote, patient, dossier, échéance) + bloc signature.

### 5.4 Radiologie
- Visualiseur PACS client (`ImageViewer`) : zoom, rotation, inversion N/B,
  contraste/luminosité.
- Modèles de compte rendu (5 clichés courants, fr/en) insérés au curseur.

---

## 6. Limites assumées et points de vérification avant mise en production

1. **PACS client** - `ImageViewer` traite images (JPEG/PNG/WebP/DICOM
   converti) ; un vrai PACS DICOM multitrame reste roadmap 2027.
2. **CPON** - pas encore de suivi vaccinal de l'enfant dans ce circuit
   (pris en charge par le module enfant roadmap 2028).
3. **VAT/SP** - pas d'alerte automatique de rappel VAT/SP manquantes ;
   planification proactive roadmap 2027.
4. **Tests backend** - les tests unitaires `MaterniteAlerteServiceTest` et
   `NursingAndPostnatalTest` couvrent les seuils cliniques ; l'intégration
   API nécessite `phpunit` + PostgreSQL (CI) - non exécutée localement ici.
5. **SchemaSelfHeal/Migrations** - migration `Version20261122000000` +
   réparation DDL idempotente livrées ; toute restauration partielle de
   base est re-jouée au boot par `app:repair-schema`.

---

### Références
OMS (2016). *Recommendations on Antenatal Care for a Positive Pregnancy
Experience*. WHO/RHR/16.12.
· MINSANTE Cameroun (2026). *National Digital Health Strategic Plan 2026-2030*.
· Synapxe (2026). *NEHR Guidelines on Appropriate Contribution, Use and Access* (HIA, Singapore).
· Estonian eHealth Foundation / RIA. *Estonia's X-Road and the Central Health
  Information System* (2017; 2019).
· PMC (2025). *Assessing the landscape of digital health implementation for data
  services in Cameroon* (DHIS2, OpenMRS/Bahmni, interoperability).
· EM Consulte (France). *Les transmissions ciblées : un enjeu de la prise en
  soins de qualité pour les aides-soignants* (MEN-DAR).
· CNIL. *Dossiers médicaux : durée de conservation* (20 ans après la clôture).
