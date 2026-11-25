# Circuit SOS complet

Le circuit SOS est la priorité de la plateforme. Une seule alerte
(`DemandeSos`) traverse toutes les étapes, chaque transition est tracée dans
`sos_trace`, notifiée en base, poussée sur les appareils et envoyée par email
brandé.

## Étapes

1. **Déclenchement** — `POST /api/demande_sos` (public). Triage automatique,
   calcul des 8 établissements les plus proches (Haversine, 50 km), cible =
   établissement choisi ou plus proche, preuve photo/vidéo, jeton de suivi.
2. **Vérification temps réel** — `POST /api/sos/{id}/verifier` par le manager
   ou l'admin. `REEL` active la sirène et déclenche l'envoi de l'itinéraire ;
   `FAUX` clôture l'alerte.
3. **Prise en charge** — `POST /api/sos/{id}/prise-en-charge`. Médecin pour les
   cas URGENTS/CRITIQUES, ambulancier en service pour les cas LÉGERS de son
   centre. La sirène s'éteint dès la prise.
4. **Intervention** — `POST /api/sos/{id}/avancement` avec `DEPART`,
   `SUR_PLACE`, `TRANSPORT`. Chaque étape est horodatée une seule fois.
5. **Relais** — `POST /api/sos/{id}/relayer-proches` ou `/relayer` : bascule vers
   le centre le plus proche géographiquement, avec notification de l'ancienne
   et de la nouvelle équipe.
6. **Admission finale** — `POST /api/sos/{id}/admettre` crée une `Hospitalisation`
   en mode `URGENCE`, clôt l'alerte et notifie tous les intervenants.

## Itinéraire et messagerie

`POST /api/sos/{id}/envoyer-itineraire` génère l'URL Google Maps directions
(`travelmode=driving`), crée ou réutilise la conversation de type `SOS`, dépose
le lien comme message dans cette conversation et l'envoie par email. Le bouton
« discussion SOS » des tableaux de bord appelle
`POST /api/conversations/for-context` puis ouvre directement la conversation.

## Endpoints complémentaires

- `GET /api/sos/{id}/etablissements-proches?limit=5&rayon=50`
- `POST /api/sos/{id}/preuve` (data-URL image/vidéo)
- `GET /api/sos/mes-alertes`
- `GET /api/sos/{id}/traces`

## Notifications

`SosEmergencyService` centralise notification in-app, Web Push (lien profond,
tag de regroupement, interaction renforcée) et email brandé pour la création,
la vérification, l'activation/extinction de la sirène, la prise en charge,
chaque étape, le relais, l'ajout de preuve et l'admission. Les destinations
sont le demandeur, le vérificateur, le répondant, l'équipe active de
l'établissement et les administrateurs, sans doublon.

## Triage clinique et renforts

`SosClinicalTriageService` évalue les signes transmis par l’équipe : conscience,
respiration, saignement, douleur, mobilisation. Il classe l’incident en
`ROUGE / ORANGE / JAUNE / VERT`, propose une conduite à tenir et force le niveau
critique quand la description évoque un geste technique urgent (garrot,
chirurgie, greffe, hémorragie). Les personnes âgées, les enfants et les femmes
enceintes remontent au moins en `ORANGE`, avec surveillance renforcée pendant
le transport.

Les endpoints dédiés permettent de :

- `POST /api/sos/{id}/triage-clinique` : enregistrer les signes et le triage ;
- `POST /api/sos/{id}/equipe-specialisee` : demander réanimation, chirurgie,
  obstétrique, cardiologie ou néonatologie sur place, avec envoi de l’itinéraire ;
- `POST /api/sos/{id}/equipe-specialisee/sur-place` : confirmer l’arrivée de
  l’équipe ;
- `POST /api/sos/{id}/deterioration` : signaler une détérioration en ambulance,
  repasser en `CRITIQUE` et prévenir le centre receveur ;
- `POST /api/sos/{id}/remise-ambulance` : tracer la remise du patient après les
  premiers soins sur place ;
- `GET /api/sos/{id}/triage` : lire le triage et les recommandations.

La qualité de la preuve est évaluée à la réception (`SUFFISANTE`, `FAIBLE`,
`INDISPONIBLE`) : une preuve faible est signalée à l’équipe pour complément
sur place, avant le relais par l’ambulance.

## Interfaces

- `/medecin/alertes` : centre de réponse SOS (médecin).
- `/personnel/ambulance` : poste de secours SOS (ambulancier).
- `/espace-etablissement` : vérification, sirène et relais.
- `/admin/sos` : centre de contrôle national.
