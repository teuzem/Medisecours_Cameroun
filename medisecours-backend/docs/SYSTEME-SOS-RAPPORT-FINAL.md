# MediSecours+ — système SOS complet

État : **chaîne d’intervention SOS complétée et prête pour les tests de production terrain**.

## 1. Principe

Une seule alerte (`DemandeSos`) représente un incident. Elle est créée depuis la
carte publique, sans compte obligatoire, puis traverse : vérification, sirène,
prise en charge, triage clinique, premiers soins sur place si nécessaire,
transport, surveillance, détérioration éventuelle, relais vers un centre plus
adapté, admission finale et clôture. Chaque transition est tracée dans
`sos_trace`, notifiée en base, poussée sur les appareils et envoyée par email
brandé.

## 2. Profils de patients pris en charge

- **Nourrissons et enfants** (âge < 6) : triage minimum orange ; paludisme grave
  et convulsions détectés dans la description avec avis de réanimation.
- **Femmes enceintes** : triage minimum orange ; hémorragie, prééclampsie et
  grossesse orientent vers l’obstétrique et une structure avec maternité/bloc.
- **Personnes âgées** (≥ 65 ans) : triage minimum orange ; surveillance
  renforcée pendant le transport et pré-alerte du centre receveur.
- **Traumatisés** : hémorragie, garrot, amputation, chirurgie, greffe, brûlure →
  rouge et équipe spécialisée.
- **AVC / troubles de la parole / paralysie** → neurologie, réanimation.
- **Diabète, coma, convulsions, paludisme grave** → réanimation.
- **Douleur thoracique** → cardiologie.
- **Âge inconnu** : le triage le signale et demande confirmation.

Ces règles reflètent le fardeau réel camerounais : maladies cérébrovasculaires,
affections périnatales, paludisme, diabète, complications obstétricales,
brûlures et accidents de la route.

## 3. Étapes du circuit

1. `POST /api/demande_sos` — création publique, triage automatique, calcul des
   8 établissements proches (Haversine, 50 km), cible choisie ou plus proche,
   preuve photo/vidéo, jeton de suivi, qualité de preuve.
2. `POST /api/sos/{id}/verifier` — REEL active la sirène ; FAUX clôture.
3. `POST /api/sos/{id}/triage-clinique` — signes cliniques, niveau
   `ROUGE/ORANGE/JAUNE/VERT`, recommandations, gravité.
4. `POST /api/sos/{id}/equipe-specialisee` — renfort sur place et notification
   directe aux médecins de la spécialité, envoi de l’itinéraire.
5. `POST /api/sos/{id}/equipe-specialisee/sur-place` — arrivée de l’équipe.
6. `POST /api/sos/{id}/remise-ambulance` — transmission après premiers soins.
7. `POST /api/sos/{id}/prise-en-charge` — médecin (urgent/critique) ou
   ambulancier en service (léger de son centre). Sirène éteinte.
8. `POST /api/sos/{id}/avancement` — `DEPART`, `SUR_PLACE`, `TRANSPORT`.
9. `POST /api/sos/{id}/deterioration` — aggravation en route : critique,
   pré-alerte du centre, itinéraire renvoyé.
10. `POST /api/sos/{id}/relayer-proches` — relais vers le centre le plus proche.
11. `POST /api/sos/{id}/admettre` — création d’une `Hospitalisation` en urgence,
    fin de l’alerte.

## 4. Itinéraire et messagerie

`POST /api/sos/{id}/envoyer-itineraire` construit l’URL Google Maps en mode
conduite, crée/réutilise la conversation `SOS`, dépose le lien comme message et
l’envoie par email. Le bouton discussion ouvre directement la conversation via
`POST /api/conversations/for-context`. Les appels WebRTC sont autorisés sur ces
conversations même hors des horaires habituels.

## 5. Notifications

`SosEmergencyService` et `SosClinicalTriageService` couvrent : création,
vérification, sirène, triage, équipe spécialisée, spécialistes ciblés, preuve,
prise en charge, avancement, détérioration, remise, relais, admission. Canaux :
notification in-app, Web Push (lien profond, tag, interaction renforcée) et
email brandé. Le demandeur anonyme suit le même état via `/api/sos/{id}/suivi`
protégé par jeton ; ce suivi affiche maintenant triage, recommandations,
détérioration et qualité de preuve.

## 6. Interfaces

- `/medecin/alertes` — centre de réponse SOS, pleine largeur. Triage, preuve,
  équipe spécialisée, détérioration, remise, relais, admission.
- `/personnel/ambulance` — poste de secours SOS, pleine largeur. Mêmes actions,
  avec bascule « en service ».
- `/carte` — déclenchement vidéo en priorité et suivi anonyme enrichi.
- `/espace-etablissement` — vérification, sirène, relais, demande d’équipe
  spécialisée, affichage du triage et de la qualité de preuve.
- `/admin/sos` — centre de contrôle national avec triage, spécialité demandée,
  qualité de preuve et détérioration dans le fil.

## 7. Recueil de preuve — vidéo prioritaire

Le modal SOS ouvre directement l’enregistrement vidéo lorsque le navigateur le
permet. La photo reste disponible en second onglet pour les cas sans caméra
vidéo ou sans permission.

Réglages retenus :

- 20 secondes maximum à l’enregistrement, 25 secondes maximum acceptées côté
  serveur ; au-delà, l’envoi est refusé avec un message explicite ;
- capture en 720 p avec `MediaRecorder` (MP4 si disponible, sinon WebM VP9),
  débit 800 kb/s ;
- compression automatique uniquement si le fichier dépasse le plafond : 640 p,
  24 images/s, 600 kb/s ;
- la durée réelle est envoyée avec la vidéo (`preuveDureeSec`) et stockée ;
- qualité calculée côté serveur : vidéo `SUFFISANTE` si elle fait au moins
  500 Ko et dure au moins 3 secondes, sinon `FAIBLE` ; photo `SUFFISANTE` à
  partir de 60 Ko ; absence de preuve classée `INDISPONIBLE`.

Le niveau de qualité, la durée et le type sont visibles sur le poste médical,
le poste ambulancier, le poste d’établissement, le centre national et le suivi
du demandeur. Un complément de preuve peut être demandé depuis le dossier.

## 8. Tests déjà réalisés

- Chaîne complète : création → vérification → prise en charge → avancement →
  itinéraire → admission, avec 11 traces d’audit.
- Triage sur 4 profils réels : enfant paludéen, AVC, urgence obstétricale,
  brûlure. Tous classés rouge avec spécialité et recommandations adaptées.
- Détérioration, équipe spécialisée, remise ambulance : endpoints `200`, traces
  et notifications confirmées.
- Suivi anonyme par jeton : triage, recommandations et qualité de preuve
  effectivement exposés.
- Navigateurs : dashboards médecin et ambulancier sans erreur ni débordement.
- Preuve vidéo : 8 s / 650 Ko acceptée en `SUFFISANTE`, 1 s / 120 Ko en
  `FAIBLE`, 30 s refusée avec message « 25 secondes maximum ».
- `php -l`, `tsc --noEmit`, parité i18n FR/EN OK.

## 9. Limites connues et points de vigilance

- Aucune clé Google Directions API en local : les itinéraires utilisent l’URL
  publique Google Maps en mode conduite. La durée exacte du trajet n’est pas
  calculée ; la proximité est calculée par Haversine côté backend.
- Le transport email dépend de `MAIL_ENABLED` (désactivé localement).
- La sirène est arrêtée par la prise en charge ou la clôture, et par le bouton
  « couper le son » : ce comportement est volontaire pour éviter qu’une alerte
  non traitée reste silencieuse.
- Une session parallelèle a introduit une erreur TypeScript dans
  `WhatsAppChat.tsx` (`exportChat` déclaré deux fois) : elle est extérieure au
  circuit SOS et doit être corrigée dans le chantier messagerie.
