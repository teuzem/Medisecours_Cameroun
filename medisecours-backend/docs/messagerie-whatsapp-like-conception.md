# Messagerie de santé de type WhatsApp : conception

Statut : proposition de conception. Aucun code n'est modifié par ce document.
Périmètre : `medisecours-backend` (Symfony 7.4, API Platform, Messenger) et `medisecours-frontend` (Next.js 16.3, React 19.2).
Date : 24 novembre 2026.

Prérequis de lecture pour toute implémentation future : les guides locaux de Next.js 16.3 se trouvent dans `medisecours-frontend/node_modules/next/dist/docs/`. Les impératifs du dépôt sont décrits dans `AGENTS.md` à la racine et dans `medisecours-frontend/AGENTS.md` : la route de production est `src/app/carte/page.tsx`, le module `medisecours-maps-module` reste une référence en lecture seule, et les comportements de repli Google/Forge, Mapbox et Leaflet doivent être conservés. Ce document ne touche pas à la carte et ne retire aucun composant de référence.

---

## 1. Vision et non-objectifs

### 1.1 Vision

Remplacer les trois pages de messagerie du frontend, aujourd'hui dupliquées et distinctes du rendu de la page d'accueil, par une seule interface de messagerie réelle au style WhatsApp. Le résultat attendu est une conversation ancrée dans un acte de soin, une hospitalisation, un examen, une alerte SOS ou une démarche administrative. L'interface reprend les réflexes connus : liste de conversations à gauche, fil de bulles au centre, composeur en bas, coches de remise et de lecture, réponses citées, réactions, messages vocaux avec durée, indicateur de frappe, recherche, appels audio et vidéo.

La différence avec une messagerie grand public tient en une règle : aucun utilisateur ne choisit librement ses destinataires. Le backend calcule les participants à partir d'une relation de soin, d'une appartenance à un établissement, d'une affectation de service ou d'une alerte SOS. Le client envoie un identifiant de contexte, jamais une liste de destinataires.

### 1.2 État audité, sans surprise

Les éléments suivants existent déjà et doivent être réutilisés, pas recréés.

- Backend : entités `Message` et `Conversation`, `MessageProcessor`, `ConversationProcessor`, `WebSocketNotification`, `WebSocketNotificationHandler` (handler Messenger synchrone), `WebSocketNotifier`, `NotificationService`, `WebPushService`, `PushSubscription`, `UnreadMessagesController`, `UploadMessageMediaController`, `PushController` et `SchemaRepairStatements`.
- Temps réel : serveur Node `ws` dans `medisecours-frontend/server/websocket-server.js`, canal par utilisateur, authentification JWT RS256, publication HTTP ciblée, liste d'événements autorisés.
- Frontend : hook `src/hooks/useWebSocket.ts`, contexte `src/contexts/NotificationContext.tsx` avec injection dans les caches SWR, composants `TypingDots.tsx`, `UserAvatar.tsx`, `DateDivider.tsx`, `ReadStatus.tsx`.
- Voix : enregistrement `MediaRecorder` dans les trois pages, upload via `/api/messages/media/upload`, taille maximale 25 Mo, types `audio/webm`, `audio/mpeg`, `audio/ogg`, lecture par balise audio.
- Style : `src/components/landing/ChatDemo.tsx` contient le rendu WhatsApp de la page d'accueil, avec le fond `/images/whatsapp-bg.webp`, l'en-tête vert sarcelle `#075E54`, les bulles sortantes vert clair `#DCF8C6`, les bulles entrantes blanches, les coches bleues `#53BDEB` et le badge de compte vérifié vert `#25D366`.

Les éléments suivants n'existent pas : entité `ConversationParticipant`, entité `MessageMedia`, indicateur de frappe émis, réactions, interface de citation, édition, routes de suppression, interface d'appel, conversations d'établissement ou SOS, ancrage contextuel sur `Conversation`, serveur média pour les appels.

### 1.3 Non-objectifs explicites

- Aucun statut, aucune story, aucun flux public, aucun menu de découverte de contacts. Le module `Story` et les routes `src/app/stories` ne sont pas modifiés, aucune clé de traduction de story n'est ajoutée.
- Aucune conversation patient vers patient. Deux objets `Patient` ne peuvent jamais partager une conversation, même par relayage, import ou restoration de sauvegarde.
- Aucune création libre de groupe. Les fils d'équipe de soin sont créés par le serveur à partir d'une hospitalisation, d'un service ou d'une affectation.
- Aucune revendication de chiffrement de bout en bout de type Signal. Le chiffrement en transit et au repos est prévu ; le contenu reste lisible par le backend pour la recherche, la modération et la rétention.
- Aucun serveur média SFU ou MCU dans la première version. Les appels sont pairs à pairs avec signalisation par le backend et TURN externe.
- Aucun enregistrement audio ou vidéo des appels.
- Aucun nouveau webhook public. Les seuls webhooks publics actuels concernent la téléconsultation.
- Aucun nouveau serveur temps réel. Le serveur `ws` existant est conservé.
- Aucune modification du module de référence `medisecours-maps-module`.

---

## 2. Matrice de communication par rôles

### 2.1 Définition des profils et des sources de vérité

| Profil | Source côté backend | Condition d'éligibilité |
| --- | --- | --- |
| `patient` | `App\Entity\Patient`, rôle `ROLE_PATIENT` | Compte actif |
| `medecin` | `App\Entity\Medecin`, rôle `ROLE_MEDECIN` | Compte actif, `isActif()` vrai, `isEstValide()` vrai. Pour un fil d'établissement : `AffiliationMedecin` avec statut `ACCEPTEE` et `EtablissementEquipe` actif |
| `personnelSoignant` | `App\Entity\PersonnelSante`, rôle `ROLE_PERSONNEL` | `statutValidation = VALIDE`, adhésion `EtablissementEquipe` avec `statut = ACTIF`. Le type est porté par `typePersonnel` : `INFIRMIER`, `SAGE_FEMME`, `TECHNICIEN_LABO`, `MANIPULATEUR_RADIO`, `PHARMACIEN`, `ARCHIVISTE`, `AIDE_SOIGNANT`, `RECEPTIONNISTE`, `AMBULANCIER` |
| `adminPlateforme` | `User::isPlatformAdmin()`, rôles `ROLE_ADMIN` ou `ROLE_SUPER_ADMIN` | Compte actif, accès observateur journalisé |
| `managerEtablissement` | `App\Entity\EtablissementManager`, rôle `ROLE_ETABLISSEMENT`, ligne `EtablissementEquipe` avec rôle `DIRECTEUR` ou `GESTIONNAIRE` | Périmètre limité à l'établissement rattaché, accès observateur journalisé |
| `agentSOS` | Profil fonctionnel : `PersonnelSante` de type `AMBULANCIER` habilité SOS ou membre `EtablissementEquipe` habilité au relais SOS | Intervention en cours sur une `DemandeSos` ; rôle technique dédié à ajouter si le métier l'impose |

Le contexte établissement actif est déterminé côté serveur, jamais par un paramètre de requête libre. Pour un médecin, il vient de l'affiliation acceptée et de l'équipe active. Pour un personnel, il vient de `PersonnelSante.etablissement` et de l'adhésion `EtablissementEquipe`. Pour un manager, il vient de la ligne `EtablissementEquipe` avec rôle `DIRECTEUR` ou `GESTIONNAIRE`. Si plusieurs établissements sont rattachés, l'utilisateur doit choisir un établissement actif dans son espace, et ce choix est stocké dans `UserPreference` puis vérifié à chaque appel. En l'absence de préférence valide, le backend refuse la création de conversation d'établissement.

La relation de soin est vérifiée à partir des entités métier : `Consultation` (patient et médecin), `Hospitalisation` (patient, service, personnel affecté), `ExamenLaboratoire` et `ExamenImagerie` (patient, prescripteur, technicien ou manipulateur), `OrdonnancePharmacie` (patient, pharmacien), `DemandeSos` (demandeur, relais, intervenants).

### 2.2 Matrice des communications autorisées

Légende : une conversation est créée par le serveur quand la condition est vraie au moment de la création. La colonne type renvoie aux types définis au chapitre 3.

| Initiateur | Destinataire | Condition obligatoire | Type | Règle complémentaire |
| --- | --- | --- | --- | --- |
| patient | medecin | Consultation ou téléconsultation en cours, ou affiliation acceptée avec le médecin | `DIRECT_SOINS` | Une seule conversation par binôme, clé `pairKey` existante conservée |
| medecin | patient | Même relation de soin active | `DIRECT_SOINS` | Réponse dans la conversation existante, pas de création libre |
| patient | personnelSoignant `INFIRMIER` ou `SAGE_FEMME` | Hospitalisation en cours ou affectation explicite au patient | `EQUIPE_SOINS` | Accès retiré à la sortie ou à la fin de l'affectation |
| patient | personnelSoignant `TECHNICIEN_LABO` ou `MANIPULATEUR_RADIO` | Examen en cours, identifiant `examenId` présent | `DIRECT_SOINS` | Fil clos à la clôture de l'examen |
| patient | personnelSoignant `PHARMACIEN` | Ordonnance ou dispensation en cours dans l'établissement | `DIRECT_SOINS` | Uniquement la pièce concernée, pas d'accès au dossier complet |
| patient | personnelSoignant `ARCHIVISTE` ou `RECEPTIONNISTE` | Démarche administrative ouverte dans l'établissement | `SUPPORT_ADMIN` | Échanges limités aux pièces de la démarche |
| medecin | personnelSoignant | Même établissement actif et patient ou séjour commun | `EQUIPE_SOINS` | Coordination de soins, pas de conversation sociale |
| personnelSoignant | personnelSoignant | Même établissement, même service ou même patient dans une affectation | `EQUIPE_SOINS` | Aucun fil entre deux établissements différents sans patient commun |
| medecin | medecin | Même patient dans une consultation, une hospitalisation ou un examen, même établissement actif | `EQUIPE_SOINS` | Autorisation demandée ici, contrairement à la règle actuelle qui interdit médecin-médecin |
| patient | agentSOS | `DemandeSos` ouverte ou clôturée depuis moins de 24 heures liée au patient | `SOS` | Conversation créée automatiquement à la création de l'alerte |
| agentSOS | patient | Même alerte SOS | `SOS` | Notification sonore prioritaire côté patient |
| agentSOS | medecin, personnelSoignant, receptionniste | Même alerte SOS et intervenant désigné dans le relais | `SOS` | Ajout des intervenants par le serveur uniquement |
| adminPlateforme | tout participant | Motif de modération obligatoire, accès en lecture seule | Observateur | Journal d'audit créé avant l'ouverture du fil |
| managerEtablissement | personnel et patients de son établissement | Motif de modération obligatoire, périmètre établissement | Observateur | Aucun accès aux fils d'un autre établissement |
| patient | patient | Aucune | Interdit | Refus serveur systématique, aucun message, aucune réaction, aucun appel |
| adminPlateforme ou managerEtablissement | participant clinique, en écriture | Aucune | Interdit | Aucun ajout déguisé comme participant, sauf observateur explicite et tracé |

### 2.3 Règles transverses appliquées par le serveur

- Un compte inactif, `isActif()` faux, ne peut ni envoyer ni lire. Le contrôle existe déjà dans `MessageProcessor` et reste en place.
- Un médecin doit rester `actif` et `estValide`. Le contrôle existe déjà dans `ConversationProcessor` et reste en place pour les fils `DIRECT_SOINS`.
- Un personnel doit rester `VALIDE` avec une adhésion `ACTIF`. Le double verrou décrit dans `PersonnelSante` s'applique à la messagerie.
- Un message ne peut joindre qu'un `MediaObject` téléversé par l'expéditeur, sauf admin Plateforme dans le cadre d'un accès audité. Contrôle déjà présent dans `MessageProcessor`.
- Un message cité doit appartenir à la même conversation. Contrôle déjà présent dans `MessageProcessor`.
- Le rôle lu par le serveur WebSocket dans le JWT sert uniquement à l'affichage. Toute décision d'accès est prise par le backend avant la publication.
- Le journal des accès administratifs est consultable par `adminPlateforme` et par le service conformité. Les participants ordinaires n'y ont pas accès.

---

## 3. Modèle de conversation

### 3.1 Types de conversations

Quatre types sont ajoutés à `App\Entity\Conversation` sous forme d'une colonne `type` avec valeurs `DIRECT_SOINS`, `EQUIPE_SOINS`, `SOS`, `SUPPORT_ADMIN`.

| Type | Finalité | Participants | Ancrage obligatoire |
| --- | --- | --- | --- |
| `DIRECT_SOINS` | Patient et professionnel pour un acte précis | Exactement 2, dont au plus 1 patient | `consultationId`, `teleconsultationId`, `examenId` ou `affiliationId` |
| `EQUIPE_SOINS` | Coordination autour d'un séjour ou d'un service | 2 à 12, aucun patient sauf ajout explicite par hospitalisation | `hospitalisationId`, `consultationId` ou `etablissementId` avec service |
| `SOS` | Prise en charge d'une alerte | Demandeur, agent SOS, intervenants du relais | `sosId` |
| `SUPPORT_ADMIN` | Démarche secrétariat, archivage, gestion | Patient ou personnel, personnel administratif | `etablissementId`, avec `hospitalisationId` si la démarche est liée à un séjour |

Un fil ne change jamais de type. Un fil d'équipe peut être clôturé puis archivé à la fin du séjour, il n'est pas transformé en fil social. Le type `SOS` reste ouvert en lecture pendant 24 heures après la clôture de l'alerte.

### 3.2 Ancrage contextuel

Les champs suivants sont ajoutés à `Conversation`, tous nullable. Au moins un ancrage cohérent avec le type est exigé par le service d'autorisation.

- `consultation` : relation vers `App\Entity\Consultation`. Le champ existe déjà sur `Message`, il est ajouté à `Conversation`.
- `teleconsultation` : relation vers l'entité de téléconsultation existante.
- `hospitalisation` : relation vers `App\Entity\Hospitalisation`.
- `examenLaboratoire`, `examenImagerie` : relations vers les entités d'examen existantes. Au moins une des deux est renseignée quand le contexte est un examen.
- `sos` : relation vers `App\Entity\DemandeSos`.
- `etablissement` : relation vers `App\Entity\CentreDeSante`, nécessaire au contrôle de périmètre des managers et du personnel.
- `service` : texte issu de la liste des services de l'établissement, pour les fils d'équipe.
- `closedAt`, `archiveAt` : dates de clôture fonctionnelle et d'archivage.

L'en-tête du chat affiche un bandeau dérivé de ces champs, par exemple « Consultation du 12 janvier », « Hospitalisation en cours », « Alerte SOS du 3 février », « Examen de laboratoire du 4 mars ». Un clic sur le bandeau ouvre la fiche métier correspondante quand l'utilisateur y a accès. Les messages de service, par exemple changement de statut de consultation, affectation d'un intervenant SOS, clôture d'examen, sont insérés dans le même fil avec un type dédié et un style distinct. Ils ne sont pas éditables, pas supprimables et ne déclenchent pas de notification sonore.

La création passe par `POST /api/conversations/for-context`. Ce endpoint reçoit un type de contexte et un identifiant, vérifie la relation, calcule les participants, puis retrouve ou crée la conversation sous verrou. Le mécanisme existe aujourd'hui pour le binôme patient et médecin avec `ConversationRepository::pairKey()`, `acquirePairLock()`, `releasePairLock()` et `findExactParticipants()`, utilisés par `ConversationProcessor` et `MessageProcessor::findOrCreateConversation()`. Il est généralisé avec une clé composite de la forme `type|identifiantContexte|identifiantEtablissement|identifiantsUtilisateursTries`. La colonne `pairKey` actuelle, longueur 73 et unique, est conservée pour les conversations existantes. Une nouvelle colonne `contextKey`, unique et nullable, porte les nouveaux types.

### 3.3 Participants et droits

La relation `ManyToMany` actuelle via la table `conversation_participants` ne stocke ni droit ni état de lecture par personne. Une entité `ConversationParticipant` est ajoutée :

- `id`, `conversation`, `user`, `roleDansConversation`, `joinedAt`, `leftAt`.
- `lastReadAt`, `lastReadMessage` pour les accusés de lecture par participant.
- `peutEcrire`, `peutJoindre`, `peutAppeler`, `estObservateur`, `estMuet`, `estEpingle`.
- Contrainte d'unicité sur la paire `conversation` et `user`.

| Droit | patient | medecin et personnelSoignant | agentSOS | adminPlateforme et managerEtablissement |
| --- | --- | --- | --- | --- |
| Lire le fil | Oui dans son contexte | Oui dans son contexte | Oui dans son alerte | Uniquement avec motif journalisé |
| Écrire | Oui | Oui | Oui | Non |
| Joindre un fichier de 25 Mo maximum | Oui | Oui | Oui | Non |
| Répondre, réagir, éditer | Oui | Oui | Oui | Non |
| Appeler | Oui aux heures autorisées | Oui aux heures autorisées | Oui en priorité | Non |
| Ajouter un participant | Non | Non, sauf relais SOS ou équipe | Oui pour un relais SOS | Non |

### 3.4 Pourquoi pas de groupes libres

Les groupes libres posent trois problèmes incompatibles avec un dossier de santé : une liste de participants non maîtrisée, l'absence de preuve de la relation de soin à l'origine de l'échange, et l'impossibilité d'appliquer un périmètre d'établissement. Ici, `MessagingAuthorizationChecker` calcule les participants à partir de l'affectation, de l'affiliation ou de l'alerte. Aucun client ne peut soumettre une liste de destinataires. Le serveur `websocket-server.js` refuse déjà les commandes `subscribe` et `unsubscribe` des clients avec le message « Conversation subscriptions are server-managed ». Ce comportement est conservé.

### 3.5 Audit des conversations

Toute création, tout ajout de participant, toute clôture et toute révocation est enregistré dans une table d'audit avec acteur, conversation, contexte, date, adresse IP et motif. La création d'un fil `SOS` est également tracée avec l'identifiant de la `DemandeSos`, sans duplication du contenu clinique.

---

## 4. Modèle de message et états

### 4.1 Entité existante

`App\Entity\Message` contient déjà `id`, `contenu` en TEXT limité à 10 000 caractères, `statut`, `typeMessage`, `dureeVoix`, `createdAt`, `expediteur`, `conversation`, `consultation`, `media`, `messageParent`, `estModifie`, `modifieAt`, `estTransfere`, `supprimePourExpediteur`, `supprimePourDestinataire`, `deletedAt` avec `Gedmo\SoftDeleteable`.

Constantes existantes :

- Statuts : `ENVOYE`, `LIVRE`, `LU`.
- Types : `TEXTE`, `VOIX`, `IMAGE`, `VIDEO`, `FICHIER`.

Le type `VIDEO` existe côté backend et dans les payloads de notification. Il manque aujourd'hui dans certains types TypeScript du frontend, à corriger au chapitre 10. Le champ `media` réutilise `MediaObject` : aucune entité `MessageMedia` n'est nécessaire.

### 4.2 Extensions du message

Les champs suivants sont ajoutés :

- `uuid` : identifiant unique généré par le client, unique en base, utilisé pour l'idempotie et la réconciliation optimiste. La clé primaire numérique reste l'identifiant d'API.
- `payload` : colonne JSON nullable pour les données structurées des types enrichis.
- `supprimePourTousAt` : date de suppression globale, distincte des deux drapeaux individuels existants.
- `editHistory` : relation vers une table d'historique conservant l'ancien contenu et la date.

Nouveaux types ajoutés à la liste des valeurs autorisées : `LOCALISATION` (latitude, longitude, libellé), `CONTACT` (nom, téléphone, identifiant de profil), `INTERACTIF` (carte de service avec bouton de prise de rendez-vous, lien de téléconsultation ou formulaire SOS), `APPEL` (compte rendu d'appel), `SYSTEME` (événement de service). Aucun de ces types ne devient editable ni réactionnable, sauf `LOCALISATION` et `CONTACT` qui suivent les mêmes règles que `TEXTE`.

### 4.3 Identifiant unique et idempotie

Le client génère un `uuid` avant l'envoi et l'envoie avec `POST /api/messages`. Le serveur recherche d'abord cet identifiant. S'il existe et appartient au même expéditeur, le serveur renvoie le message existant avec un code 200 au lieu de créer un doublon. Si l'identifiant existe avec un autre expéditeur, le serveur refuse. Le message optimiste affiché dans l'interface porte la même clé, ce qui permet de remplacer la bulle temporaire par le message persisté sans saut visuel. Le jeu `receivedMessageIds` de `NotificationContext` déduplique sur `id` et sur `uuid`, avec une capacité de 500 entrées déjà en place.

### 4.4 États et accusés de lecture

Les trois états sont conservés tels quels :

- `ENVOYE` : le message est persisté, aucun appareil destinataire n'a accusé remise.
- `LIVRE` : au moins un appareil destinataire a reçu l'événement. Le handler `WebSocketNotificationHandler` effectue déjà la transition quand `/publish` renvoie `sent > 0`, puis émet `message_delivered` à l'expéditeur.
- `LU` : un destinataire a marqué la conversation comme lue jusqu'à ce message.

Pour gérer plusieurs appareils et plusieurs destinataires, une entité `MessageReceipt` est ajoutée avec `message`, `user`, `statut` (`LIVRE` ou `LU`) et `date`. Le champ agrégé `Message.statut` reste le statut le plus faible de l'ensemble des destinataires. Ce choix préserve les requêtes existantes de `UnreadMessagesController`, qui comptent les messages avec `statut != LU`.

La lecture suit la sémantique du dernier message lu. `PATCH /api/conversations/{id}/read` reçoit `lastReadMessageId`. Le serveur marque `LU` tous les messages de la conversation dont l'expéditeur n'est pas le lecteur et dont l'identifiant est inférieur ou égal à cette valeur, met à jour `ConversationParticipant.lastReadMessage` et `lastReadAt`, puis émet `message_read` vers les expéditeurs concernés. Les endpoints existants `PATCH /api/messages/{id}/read` et `PATCH /api/messages/mark-all-read` restent fonctionnels pendant la transition.

Les coches affichées à l'expéditeur suivent la convention de la démo d'accueil : une coche grise pour `ENVOYE`, deux coches grises pour `LIVRE`, deux coches bleues `#53BDEB` pour `LU`. Le composant `ReadStatus.tsx` est étendu, pas remplacé.

### 4.5 Réponse, réaction, édition, suppression

- Réponse contextuelle : `messageParent` existe déjà et sa cohérence est vérifiée par `MessageProcessor`. L'interface affiche une barre de citation avec le nom de l'expéditeur et un extrait du message cité. Un clic sur la citation défile vers le message d'origine.
- Réaction : entité `Reaction` avec `message`, `user`, `emoji`, unicité sur la paire message et utilisateur. Un second clic sur la même réaction la retire. L'événement temps réel est `message.reaction`. Aucune réaction sur un message `SYSTEME`, `APPEL` ou supprimé pour tous.
- Édition : `PATCH /api/messages/{id}`. Réservée à l'expéditeur, aux types `TEXTE`, `LOCALISATION` et `CONTACT`, dans un délai de 15 minutes. Les champs `estModifie` et `modifieAt` existent déjà et sont mis à jour. L'ancien contenu est copié dans `editHistory`. Événement `message.edited`.
- Suppression pour moi : `DELETE /api/messages/{id}?mode=pour_moi`. Généralise `supprimePourExpediteur` et `supprimePourDestinataire` par une entité `MessageDeletion` avec `message`, `user`, `date`. Le message reste visible pour les autres participants.
- Suppression pour tous : `DELETE /api/messages/{id}?mode=pour_tous`. Réservée à l'expéditeur dans un délai de 24 heures, hors messages `SYSTEME` et `APPEL`. Le contenu est remplacé par le libellé « Message supprimé », le `MediaObject` non archivé est retiré du stockage, une entrée d'audit est créée et l'événement `message.deleted` est émis. Si le message a été versé au dossier médical ou marqué `estTransfere`, la copie du dossier reste intacte.
- Épinglage : stocké par participant dans `ConversationParticipant.estEpingle`, jamais de manière globale.
- Recherche : `GET /api/messages/search?conversation={id}&q={texte}&type=&from=&before=&after=`, limitée aux conversations dont l'utilisateur est participant. La recherche n'interroge jamais les messages supprimés pour l'utilisateur courant.

### 4.6 Rétention des données de santé

La rétention par défaut des messages conversationnels non cliniques est de 30 jours. Elle s'applique aux brouillons côté serveur, aux caches de médias, aux messages de service et aux indicateurs de frappe. Un message n'est pas supprimé automatiquement s'il porte `estTransfere = true`, s'il est référencé par `DossierMedical`, `ArchiveDossier` ou `ExamenImagerie`, s'il est lié à une `OrdonnancePharmacie`, ou s'il fait l'objet d'une demande de conservation explicite.

Le versement au dossier est une action distincte, `POST /api/messages/{id}/transfer-to-record`, journalisée avec acteur, date et motif. Un job Messenger quotidien `RetainMessagingData` applique la rétention, produit un rapport et refuse toute suppression d'un message protégé. La durée de conservation légale du dossier médical reste à confirmer avec le référent conformité ; le chiffre 30 jours ne s'applique qu'à la messagerie hors dossier.

---

## 5. Sécurité et confidentialité

### 5.1 Autorisation côté serveur

Toute route sous `/api` exige `IS_AUTHENTICATED_FULLY`. Les exceptions publiques concernent notamment la téléconsultation, la carte, la lecture des affiliations, la création de `DemandeSos` et les événements de carte. Aucune route de messagerie n'est ajoutée à cette liste.

La matrice du chapitre 2 est appliquée à quatre niveaux.

1. Expressions `security` des `ApiResource` dans `Conversation` et `Message`. La condition actuelle de `Get` sur `Message` autorise `ROLE_ADMIN` ou l'expéditeur ou un participant. Elle est resserrée : l'accès admin implicite est retiré et remplacé par un accès observateur explicite et journalisé.
2. Service `MessagingAuthorizationChecker` qui reçoit utilisateur, type de conversation, contexte et action, et renvoie une décision avec motif de refus.
3. `MessageProcessor` et `ConversationProcessor`. Le contrôle actuel impose exactement deux participants, un `Patient` et un `Medecin`, dans `ConversationProcessor` lignes 43 à 59 et `MessageProcessor` lignes 62 à 75. Il est remplacé par une validation paramétrée par type de conversation. La règle patient patient reste un refus inconditionnel.
4. Contrôleurs dédiés avec `#[IsGranted]`, vérification de périmètre établissement et vérification de la relation active.

Le serveur WebSocket reste un transport. `WS_PUBLISH_SECRET` protège `/publish` par comparaison à temps constant, `ALLOWED_EVENTS` limite les noms d'événements, `WS_ALLOWED_ORIGINS` filtre les origines, les clients ne peuvent ni publier ni s'abonner à une conversation. Un client ne contourne jamais le backend pour envoyer un message.

### 5.2 Accès administratif et piste d'audit

`adminPlateforme` et `managerEtablissement` ne sont pas participants par défaut. Pour consulter un fil clinique, ils appellent `POST /api/admin/conversations/{id}/access` avec un motif d'au moins 20 caractères. Le serveur vérifie le périmètre, crée une entrée d'audit avec acteur, conversation, motif, date, adresse IP, agent utilisateur et portée, accorde un accès en lecture seule de 30 minutes par défaut, émet un événement `presence` vers les participants pour afficher un bandeau « Accès audité en cours », puis journalise la fin de l'accès.

Les accès aux médias et aux comptes rendus d'appel suivent la même règle. Le journal est en append-only, non modifiable via API, consultable via `GET /api/admin/audit-logs` avec filtres par acteur, conversation et période. L'entité `SecurityAuditLog` existe déjà dans le projet et sert de base avant création d'une table dédiée.

### 5.3 Chiffrement et données personnelles de santé

- En transit : HTTPS obligatoire pour l'API, WSS obligatoire en production pour `/ws`. Le repli `ws://127.0.0.1:8081/ws` de `useWebSocket.ts` reste réservé au développement local.
- Au repos : chiffrement des volumes de base de données et du stockage de médias, clés hors dépôt. Les médias ne sont pas servis par un CDN public. Le téléchargement passe par `/api/media_objects/{id}/download`, déjà utilisé par les pages actuelles.
- Aucun chiffrement de bout en bout. Le backend lit les contenus en clair pour la recherche, la modération et la rétention. Les métadonnées circulant par le serveur WebSocket sont visibles par le serveur. Aucune mention de chiffrement de bout en bout n'apparaît dans l'interface ni dans l'aide utilisateur.
- Aucun contenu de message, nom de patient, résultat d'examen ni pièce jointe dans le corps d'une notification push, d'un journal applicatif ou d'une URL. Les notifications utilisent un texte générique du type « Nouveau message dans votre espace de santé ». Les aperçus sont désactivés sur l'écran verrouillé. Le payload WebSocket contient les identifiants et les libellés nécessaires à l'affichage ; il n'est pas journalisé en clair par le backend.
- Les journaux applicatifs consignent des identifiants techniques, jamais le contenu des messages.

---

## 6. Architecture temps réel

### 6.1 Composants conservés

Aucun nouveau serveur temps réel n'est introduit. La chaîne existante est la suivante.

- `websocket-server.js` : authentification JWT RS256 sur `sub`, lecture du premier rôle, registre `clients = new Map<userId, Set<ws>>`, diffusion `sendToTargets(event, payload, targetUserIds)`, endpoint `/publish` avec `X-WS-Publish-Secret`, limite de 256 Ko par publication, limite de 64 Ko par trame, 10 connexions par adresse IP, 5 000 connexions au total, 60 messages par minute, heartbeat de 30 secondes, timeout d'authentification de 10 secondes.
- `WebSocketNotification` : message Messenger avec `event`, `payload`, `targetUserIds`.
- `WebSocketNotificationHandler` : appel à `WebSocketNotifier`, transition `ENVOYE` vers `LIVRE` et renvoi de `message_delivered` quand `sent > 0`.
- `WebSocketNotifier` : POST vers `/publish`, en-tête secret, timeout de 2 secondes, retour du nombre de sockets touchées, journalisation des échecs.
- `useWebSocket.ts` : socket créé avec `NEXT_PUBLIC_WS_URL`, auth au premier message, répartition des événements, ping et pong, backoff exponentiel jusqu'à 30 secondes. `subscribe` et `unsubscribe` sont des fonctions vides côté client puisque les abonnements sont gérés par le serveur.
- `NotificationContext.tsx` : déduplication par identifiant, injection dans les caches SWR avec `revalidate: false`, mise à jour de la liste des conversations et du compteur de non-lus, abonnements enregistrés par les pages via `subscribeToMessages`.

### 6.2 Nouveaux événements

La liste `ALLOWED_EVENTS` est étendue. Les noms historiques restent acceptés pour ne pas casser les écrans existants. Les noms demandés sont `message.new`, `message.delivered`, `message.read`, auxquels s'ajoutent `message.edited`, `message.deleted`, `message.reaction`, `typing`, `call.signal`, `call.ended` et `presence`.

Pendant une phase de transition, le backend publie les trois événements de message sous l'ancien et le nouveau nom. `useWebSocket.ts` mappe les nouveaux noms vers les handlers existants sans appeler deux fois le même handler. La déduplication par `id` et `uuid` sert de filet de sécurité.

| Événement | Charge utile minimale |
| --- | --- |
| `message.new` et `new_message` | `id`, `uuid`, `contenu`, `typeMessage`, `statut`, `createdAt`, `expediteur`, `conversationId`, `media`, `dureeVoix`, `messageParent`, `payload` |
| `message.delivered` et `message_delivered` | `id`, `messageId`, `conversationId`, `statut = LIVRE`, `destinataireId` |
| `message.read` et `message_read` | `id`, `messageId`, `conversationId`, `readerId`, `lastReadMessageId`, `statut = LU` |
| `message.edited` | `id`, `uuid`, `conversationId`, `contenu`, `modifieAt` |
| `message.deleted` | `id`, `uuid`, `conversationId`, `mode`, `supprimePourTousAt` |
| `message.reaction` | `messageId`, `conversationId`, `userId`, `emoji`, `action` valant `ajout` ou `retrait` |
| `typing` | `conversationId`, `userId`, `isTyping` |
| `presence` | `userId`, `statut` valant `online`, `offline` ou `moderation` |
| `call.signal` | `callId`, `conversationId`, `fromUserId`, `toUserId`, `kind` valant `offer`, `answer`, `ice` ou `hangup`, `sdp` ou `candidate`, `callMode` |
| `call.ended` | `callId`, `conversationId`, `issue`, `duree`, `messageId` |

L'indicateur de frappe est émis au plus une fois toutes les 3 secondes par utilisateur et par conversation. Le client qui reçoit `isTyping = true` programme une extinction après 25 secondes et remet le timer à zéro à chaque événement. Le serveur n'a pas besoin de stocker cet état.

### 6.3 Chaîne de livraison, étape par étape

1. Le client crée le message en local avec son `uuid`, l'affiche dans la bulle optimiste, puis appelle `POST /api/messages` avec `uuid`, `conversation` ou `consultation`, `typeMessage`, `contenu`, éventuellement `media`, `messageParent` et `payload`.
2. `MessageProcessor` vérifie authentification, compte actif, relation et matrice des rôles, appartenance au média et cohérence de la citation. Il fixe l'expéditeur, le statut `ENVOYE`, met à jour `Conversation.updatedAt`, `dernierMessage` et, si nécessaire, `ConversationParticipant`.
3. Le `persistProcessor` API Platform persiste l'entité. `NotificationService::create()` crée la notification interne avec un lien du type `/patient/messages?conversation={id}` ou `/medecin/messages?conversation={id}`. Le `em->flush()` est réalisé.
4. Un `WebSocketNotification` est dispatché avec `event = new_message` et `targetUserIds` contenant tous les participants sauf l'expéditeur. Le payload reprend les champs actuels et ajoute `uuid`, `messageParent` et `payload`.
5. `WebSocketNotificationHandler` traite le message via Messenger, appelle `WebSocketNotifier::notifyConversation()` qui POSTe sur `/publish` avec le secret partagé.
6. Le serveur WebSocket valide le secret par `timingSafeEqual`, vérifie l'inscription de l'événement dans `ALLOWED_EVENTS`, résout les destinataires, appelle `sendToTargets` et renvoie `{ sent: N }`.
7. Si `sent > 0`, le handler crée les reçus de remise, passe le message de `ENVOYE` à `LIVRE` et émet `message_delivered` vers l'expéditeur. Si `sent = 0`, le message reste `ENVOYE` et le Web Push prend le relais.
8. Le navigateur reçoit l'événement dans `useWebSocket.ts`, qui appelle `onNewMessage`, puis `onMessageDelivered` ou `onMessageRead` selon le cas. Les nouveaux événements sont répartis dans le même bloc.
9. `NotificationContext.tsx` déduplique sur `id` et `uuid`, appelle les handlers enregistrés par la page de chat, injecte le message dans les caches SWR `/api/messages*`, met à jour `/api/conversations`, marque comme lue la conversation active, recharge `UNREAD_MESSAGES_KEY` et les clés de notification.
10. La lecture explicite passe par `PATCH /api/conversations/{id}/read`. Le backend met à jour les reçus et émet `message_read` vers les expéditeurs.

### 6.4 Déduplication et caches SWR

- Jeu de déduplication sur `id` et `uuid`, plafonné à 500 entrées, déjà présent dans `NotificationContext`.
- Les mutations SWR utilisent `revalidate: false` pour préserver l'état optimiste, conformément au commentaire du contexte sur la page de chat.
- Les mutations ciblant les clés contenant `conversation=` sont exclues du handler global pour éviter la race condition documentée ; la page de chat gère ces clés par son propre abonnement.
- Un événement reçu juste après une reconnexion est dédupliqué par `uuid`, ce qui couvre la remise deux fois d'un même message.
- La réconciliation optimiste remplace la bulle temporaire par le message persisté quand la réponse HTTP arrive, puis le cache est revalidé une seule fois.

### 6.5 Repli push

Le backend dispose déjà de `WebPushService`, de l'entité `PushSubscription`, de la route `GET /api/push/vapid-key` et du branchement de `NotificationService::create()` vers le push pour le type `message_received`. Il n'y a pas à recréer ce socle. Les ajustements sont les suivants.

- Aucun envoi push pour un message déjà remis par WebSocket. Le handler compare `sent > 0` et le `uuid` avant de déclencher le push.
- Le corps de la notification reste générique. Le lien `data.url` ouvre la conversation selon le rôle, sans transporter de contenu clinique.
- Le service worker affiche la notification, le clic ouvre la conversation et déclenche `PATCH /api/conversations/{id}/read`.
- La clé publique VAPID est exposée par la route existante et consommée par le hook d'abonnement. La clé privée reste côté backend.
- Sur les plateformes où le push exige une PWA installée, l'interface propose l'installation et conserve les notifications internes comme repli.

---

## 7. Appels audio et vidéo

### 7.1 Signalisation par le backend

Les clients du serveur `ws` ne peuvent pas publier d'événements arbitraires. La signalisation passe donc par le backend, qui reste l'autorité et vérifie relation, droits et horaires à chaque étape.

- `POST /api/calls` : crée un `Call`, vérifie les droits, crée le message `APPEL` dans le fil et publie `call.signal` avec `kind = offer` vers le destinataire.
- `POST /api/calls/{id}/signal` : relaie `answer` et les candidats ICE. Seuls l'appelant et le destinataire déclarés peuvent appeler cette route.
- `POST /api/calls/{id}/accept` : passe en `EN_COURS`, horodate le début et publie la réponse SDP.
- `POST /api/calls/{id}/decline` : passe en `REFUSE` et publie `call.ended` avec `issue = refuse`.
- `POST /api/calls/{id}/end` : calcule la durée, met à jour le message `APPEL` et publie `call.ended`.

Aucun pair de clients ne communique directement pendant la signalisation. Les SDP et candidats ICE transitent par le backend puis par `/publish`, avec la liste d'événements autorisés étendue. Les SDP ne sont pas journalisés.

### 7.2 Configuration STUN et TURN

Variables d'environnement backend à ajouter :

- `WEBRTC_STUN_URLS`, liste d'URL séparées par des virgules.
- `WEBRTC_TURN_URL`, `WEBRTC_TURN_USERNAME`, `WEBRTC_TURN_CREDENTIAL`.
- `WEBRTC_TURN_TTL`, durée de validité des identifiants éphémères, 3600 secondes par défaut.

Le secret TURN n'est jamais exposé au client. `GET /api/calls/turn-credentials`, authentifié, renvoie les URL et des identifiants à courte durée calculés côté serveur. Le client construit ensuite `RTCPeerConnection` avec `getUserMedia`, `createOffer`, `setRemoteDescription` et `addIceCandidate`. Le média utilise ICE, DTLS et SRTP, avec Opus pour l'audio. La vidéo reste optionnelle et utilisera VP8 ou VP9. Les dépendances actuelles ne contiennent ni peerjs, ni simple-peer, ni livekit, ni agora, ni twilio, ni mercure, ni socket.io : seule la bibliothèque `ws` est disponible. L'implémentation repose donc sur les API WebRTC natives du navigateur.

### 7.3 Cycle de vie d'un appel

| État | Déclencheur | Action backend | Événement |
| --- | --- | --- | --- |
| `INITIE` | `POST /api/calls` | Création du `Call`, contrôle des droits et des horaires, message `APPEL` en attente | `call.signal` avec `kind = offer` |
| `SONNERIE` | Offre reçue | Écran d'appel côté destinataire | Aucun supplémentaire |
| `EN_COURS` | `POST /api/calls/{id}/accept` | Échange de la réponse SDP et des candidats ICE, horodatage de début | `call.signal` avec `kind = answer` |
| `TERMINE` | `POST /api/calls/{id}/end` | Calcul de la durée, mise à jour du message `APPEL` | `call.ended` avec `issue = repondu` |
| `REFUSE` | `POST /api/calls/{id}/decline` | Aucun média établi | `call.ended` avec `issue = refuse` |
| `MANQUE` | Timeout de sonnerie après 45 secondes | Aucune réponse | `call.ended` avec `issue = manque` |
| `ECHOUÉ` | Erreur ICE ou DTLS | Journal technique sans SDP | `call.ended` avec `issue = echoue` |

Le message `APPEL` inséré dans le fil affiche par exemple « Appel sortant manqué », « Appel vidéo de 8 minutes » ou « Appel refusé », avec l'heure. Il n'est pas éditable, pas réactionnable et pas supprimable par le destinataire. Le supprimePourTous n'est pas disponible pour ce type.

### 7.4 Permissions et horaires

- Appels autorisés pour les binômes patient et medecin, patient et personnel soignant dans son contexte, soignants d'une même équipe, patient et agentSOS sur une alerte.
- Appels interdits dans les conversations `SUPPORT_ADMIN` et pour tout observateur administratif.
- Horaires par défaut : 8 h à 20 h, heure locale de l'établissement, du lundi au samedi. Une entité `CallPolicy` porte `etablissementId`, `heureDebut`, `heureFin`, `jours` et `exceptionSos`.
- Les alertes SOS contournent les horaires.
- Aucun enregistrement audio ou vidéo. Un ajout futur exigerait le consentement explicite des deux parties et une entrée d'audit.
- Sans serveur média, les appels sont limités à deux participants. Le passage à un SFU pour les appels d'équipe nécessitera une dépendance externe et une conception séparée.

---

## 8. UI et UX

### 8.1 Structure unifiée

Une seule interface remplace les trois pages `src/app/messages/page.tsx` (1 100 lignes), `src/app/patient/messages/page.tsx` (1 301 lignes) et `src/app/medecin/messages/page.tsx` (1 296 lignes). Les trois routes restent disponibles pour ne pas casser les liens existants, mais elles rendent le même composant avec des props de rôle et de contexte. La "@ts-nocheck" en tête des pages patient et medecin est retirée au fur et à mesure du typage des props.

La disposition reprend exactement le rendu de la démo d'accueil.

- Colonne latérale : liste des conversations avec avatar, nom, badge de rôle, badge de contexte, extrait du dernier message, heure, pastille de non-lus et point de présence. Tri par `updatedAt` descendant, conversations épinglées en haut. Largeur 168 pixels dans la démo, à porter en largeur responsive dans l'application.
- Panneau de discussion : en-tête vert sarcelle `#075E54` ou gris clair comme dans la démo, avec avatar, nom, badge de compte vérifié vert `#25D366`, contexte, boutons de recherche, d'appel audio, d'appel vidéo et de menu. Bandeau distinct pour les messages de service et pour un accès administratif audité.
- Zone de messages : fond tuilé `/images/whatsapp-bg.webp`, bulles sortantes `#DCF8C6` avec queue à droite, bulles entrantes blanches avec queue à gauche, séparateurs de date sur fond bleu clair, coches bleues `#53BDEB` pour `LU`, mini lecteur vocal avec forme d'onde et durée, aperçus image et document, barre de citation au-dessus du composeur, ligne de réactions sous la bulle.
- Composeur : fond gris clair, bouton d'ajout, champ de texte arrondi, sélecteur d'émoji, bouton micro avec enregistrement `MediaRecorder`, bouton d'envoi.

Les composants existants `UserAvatar.tsx`, `DateDivider.tsx`, `ReadStatus.tsx` et `TypingDots.tsx` sont réutilisés. Le style est extrait de `ChatDemo.tsx` vers des tokens partagés pour éviter une nouvelle divergence entre la page d'accueil et l'application. La démo d'accueil n'est pas supprimée, elle sert de référence visuelle.

### 8.2 Interactions

- Indicateur de frappe : trois points animés sous le dernier message, alimentés par l'événement `typing`, extinction après 25 secondes sans nouvel événement. `TypingDots.tsx` existe et n'est pas utilisé aujourd'hui, il devient le composant de référence.
- Réactions : appui long sur une bulle ouvre un sélecteur de six émojis. Une réaction existante s'affiche sous la bulle avec le nombre d'utilisateurs.
- Réponse contextuelle : glissement de la bulle vers la droite ou menu contextuel, barre de citation au-dessus du composeur, annulation par croix.
- Édition et suppression : menu avec « Modifier », « Supprimer pour moi » et « Supprimer pour tous ». La suppression pour tous demande une confirmation qui rappelle la règle de conservation du dossier médical.
- Messages vocaux : maintien du bouton micro pour enregistrer, relâchement pour envoyer, écoute avant envoi, durée affichée. La durée maximale est fixée à 120 secondes, la taille maximale reste 25 Mo. Le type MIME déclaré doit appartenir à `audio/webm`, `audio/mpeg` ou `audio/ogg`, et le champ `typeMessage` doit valoir `VOIX`. Le backend rejette toute incohérence. La forme d'onde est calculée côté client à partir du buffer audio et stockée dans `payload` sous forme de tableau de 40 valeurs normalisées.
- Recherche : champ dans l'en-tête, filtres par type, par expéditeur et par date, retour à la position du message trouvé.
- Appels : écran plein écran avec nom, rôle, contexte, boutons muet, caméra, haut-parleur et raccrocher. Sonnerie spécifique pour les alertes SOS, sonnerie normale sinon.

### 8.3 Adaptation par rôle

| Rôle | Vue messagerie |
| --- | --- |
| patient | Liste limitée à ses médecins, soignants, laborantins, pharmaciens, secrétariat et agent SOS. Aucune entrée patient. Bandeau SOS prioritaire en cas d'alerte ouverte. |
| medecin | Fils patients en cours, fil d'équipe de soin de son établissement, fil SOS si intervenant. Accès rapide à la consultation liée depuis le bandeau de contexte. |
| personnelSoignant | Fils des patients et séjours auxquels il est affecté, fil d'équipe du service. Aucun fil hors établissement. Les types sont filtrés selon `typePersonnel`. |
| agentSOS | File d'alertes actives, fil SOS de l'alerte sélectionnée, bouton d'appel prioritaire, ajout d'intervenant autorisé par le serveur. |
| adminPlateforme et managerEtablissement | Console de modération séparée, aucune liste de conversations cliniques par défaut. Saisie du motif avant accès, bandeau visible pendant l'accès, horodatage de fin d'accès. |

### 8.4 Intégration header, badges et push

Le contexte `NotificationContext` expose déjà `msgNotifications`, `msgOpen`, `openMsg`, `closeMsg`, `dismissMsg`, `msgDisplayCount` et `markConversationAsRead`. Le header doit consommer ces valeurs au lieu de maintenir un état local parallèle. Le clic sur l'onglet messages appelle `openMsg`, l'ouverture d'une conversation appelle `activateConversation`, ce qui déclenche le marquage comme lu.

Le compteur non-lus est partagé via `UNREAD_MESSAGES_KEY` et `GET /api/messages/unread-count`. La navigation affiche le même compteur. Les événements `new_message`, `message_delivered` et `message_read` mettent à jour les indicateurs sans polling. Le badge de la PWA utilise `navigator.setAppBadge` quand l'API est disponible, comme le fait déjà le contexte pour les notifications générales. Aucun élément de story ni de statut n'est ajouté au header, à la navigation ou aux pages.

---

## 9. Plan d'implémentation backend

### 9.1 Entités à modifier

- `src/Entity/Conversation.php` : ajout de `type`, des ancrages `consultation`, `teleconsultation`, `hospitalisation`, `examenLaboratoire`, `examenImagerie`, `sos`, `etablissement`, de `service`, `contextKey`, `closedAt`, `archiveAt`, et d'une collection de `ConversationParticipant`. Conservation de `pairKey` et de `dernierMessage`.
- `src/Entity/Message.php` : ajout de `uuid`, `payload`, `supprimePourTousAt` et de l'historique d'édition. Extension des types. Conservation de toutes les constantes et de tous les champs existants, en particulier `messageParent`, `estModifie`, `modifieAt`, `estTransfere` et les deux drapeaux de suppression.
- `src/State/MessageProcessor.php` : remplacement du contrôle rigide « un patient et un médecin » par un appel à `MessagingAuthorizationChecker`. Ajout de l'idempotie par `uuid`, du contrôle de durée vocale, du contrôle de cohérence MIME et type, de l'émission des nouveaux événements et du calcul des reçus.
- `src/State/ConversationProcessor.php` : création par contexte, calcul des participants côté serveur, verrou de contexte. Refus explicite de toute liste de participants fournie par un client qui ne correspond pas à la relation autorisée.
- `src/Repository/ConversationRepository.php` et `src/Repository/MessageRepository.php` : requêtes de recherche, lecture par curseur, comptage par participant, rétention et recherche de conversation par contexte.

### 9.2 Entités à créer

Sous `src/Entity/` : `ConversationParticipant`, `MessageReceipt`, `Reaction`, `MessageDeletion`, `MessageEditHistory`, `Call`, `CallPolicy`. Les entités `PushSubscription`, `MediaObject` et `SecurityAuditLog` existent déjà et sont réutilisées.

Les `ApiResource` correspondants déclarent des opérations minimales : `GetCollection` et `Get` filtrés par participant, `Post` et `Patch` réservés aux processors ou aux contrôleurs de domaine, aucun `Delete` exposé sauf pour les abonnements push de l'utilisateur courant.

### 9.3 Endpoints REST

| Méthode et chemin | Finalité |
| --- | --- |
| `POST /api/conversations/for-context` | Retrouver ou créer une conversation à partir d'un contexte |
| `PATCH /api/conversations/{id}/read` | Marquer comme lu jusqu'à `lastReadMessageId` |
| `GET /api/conversations/{id}/participants` | Liste des participants autorisés |
| `GET /api/messages/search` | Recherche dans une conversation |
| `PATCH /api/messages/{id}` | Édition d'un message |
| `DELETE /api/messages/{id}?mode=pour_moi\|pour_tous` | Suppression |
| `POST /api/messages/{id}/react` | Ajout ou retrait d'une réaction |
| `POST /api/messages/{id}/transfer-to-record` | Versement au dossier médical, journalisé |
| `POST /api/calls` et `POST /api/calls/{id}/signal` | Création et signalisation d'un appel |
| `POST /api/calls/{id}/accept`, `/decline`, `/end` | Cycle de vie d'un appel |
| `GET /api/calls/turn-credentials` | Identifiants TURN éphémères |
| `POST /api/admin/conversations/{id}/access` et `GET /api/admin/audit-logs` | Modération et audit |

Endpoints existants conservés : `GET /api/messages/unread-count`, `PATCH /api/messages/mark-all-read`, `PATCH /api/messages/{id}/read`, `POST /api/messages/media/upload`, `GET` et `POST /api/messages`, `GET` et `POST /api/conversations`, `GET /api/push/vapid-key`, `POST` et `DELETE /api/push/subscriptions`.

### 9.4 Messenger et services

- Conserver `WebSocketNotification`, `WebSocketNotificationHandler` et `WebSocketNotifier`. Extraire la construction des payloads dans `MessagingEventPublisher`, qui centralise les noms d'événements, les destinataires et les champs obligatoires.
- Nouveaux messages et handlers : `SendPushNotification`, `RecordAuditEntry`, `RetainMessagingData`, `ExpireCallRinging`. Le typing n'a pas besoin de job côté serveur puisque l'expiration est gérée par le client.
- `NotificationService::create()` reste le point d'entrée des notifications internes et du push. Le texte générique est conservé.
- `MessagingAuthorizationChecker` reçoit l'entity manager, le security et la configuration des contextes. Il expose une méthode `can(user, contexte, action)` et renvoie un motif de refus explicite.

### 9.5 Migrations et réparation de schéma

- Une migration `medisecours-backend/migrations/VersionYYYYMMDDHHMMSS.php` crée les tables et colonnes. Index attendus : `(conversation_id, created_at)` sur `message`, `(user_id, conversation_id)` sur `conversation_participant`, `(message_id, user_id)` sur `message_receipt`, `(user_id, created_at)` sur `audit_log`, `uuid` unique sur `message`, `context_key` unique et nullable sur `conversation`.
- Les déclarations idempotentes correspondantes sont ajoutées à `src/Service/SchemaRepairStatements.php`, rejoué au démarrage par `app:repair-schema` et à l'exécution par `SchemaSelfHeal`. Chaque instruction utilise `IF NOT EXISTS` ou `IF EXISTS`.
- Les conversations existantes conservent leurs lignes dans `conversation_participants`. Une ligne `ConversationParticipant` est créée pour chaque paire existante avec `roleDansConversation` déduit du type PHP de l'utilisateur, `peutEcrire = true`, `estObservateur = false`. Leur type est positionné à `DIRECT_SOINS`.
- La contrainte d'unicité de `pairKey` est conservée. `contextKey` reste nullable pour ne pas casser les anciennes lignes.

### 9.6 Tests

- Tests unitaires : `MessagingAuthorizationChecker` pour chaque ligne de la matrice, transitions de `MessageProcessor`, idempotie par `uuid`, construction des payloads, calcul de la clé de contexte, expiration du typing côté client.
- Tests fonctionnels API Platform : création autorisée et refusée par rôle, envoi patient vers patient refusé, lecture d'une conversation d'un autre établissement refusée, édition hors délai refusée, suppression pour tous par un non-expéditeur refusée, réaction sur un message système refusée, accès administratif sans motif refusé, accès avec motif accepté avec entrée d'audit.
- Tests Messenger : handler avec `WebSocketNotifier` simulé, cas `sent > 0`, cas `sent = 0`, ordre `new_message` puis `message_delivered`, création des reçus.
- Tests du serveur WebSocket : validation du secret, refus d'un événement absent de `ALLOWED_EVENTS`, refus des abonnements clients, diffusion ciblée vers plusieurs sockets d'un même utilisateur.
- Tests frontend : répartition des nouveaux événements dans `useWebSocket`, déduplication dans `NotificationContext`, réconciliation optimiste par `uuid`, expiration du typing après 25 secondes, contrôle de durée et de MIME du message vocal.
- Tests de bout en bout : parcours patient vers medecin, parcours SOS, parcours de modération avec motif, réception push sans socket ouvert, appel audio entre deux navigateurs avec TURN de test.

---

## 10. Plan d'implémentation frontend

### 10.1 Composants

Sous `src/components/messages/`, en complément des composants existants : `ConversationList`, `ConversationListItem`, `ContextBadge`, `ChatPane`, `MessageBubble`, `SystemMessage`, `CallMessage`, `Composer`, `AttachmentMenu`, `VoiceRecorder`, `ReplyBar`, `ReactionPicker`, `TypingIndicator`, `MessageMenu`, `SearchInConversation`, `ModerationBanner`, `CallOverlay`, `IncomingCallModal`.

Les tokens visuels de `ChatDemo.tsx` sont extraits vers un fichier partagé de constante de style : couleurs, fond tuilé, rayon des bulles, ombres, taille des coches. La démo d'accueil consomme ces mêmes tokens. Les dépendances déjà présentes, `framer-motion`, `lucide-react`, `swr`, `api/axios`, `lib/fetcher` et `lib/config`, sont conservées. Les constantes `MAX_MESSAGE_MEDIA_SIZE = 25 Mo` et `MSGS_PER_PAGE = 30` restent inchangées.

### 10.2 Hooks

- `useWebSocket.ts` : ajout des handlers `onTyping`, `onPresence`, `onCallSignal`, `onCallEnded`, `onMessageEdited`, `onMessageDeleted`, `onMessageReaction` à la signature et au bloc de répartition des événements. Mapping des nouveaux noms vers les handlers historiques sans double appel.
- `useMessaging.ts` : opérations CRUD, clés SWR, envoi optimiste avec `uuid`, réconciliation, marquage comme lu, réactions, édition, suppression, recherche.
- `useTypingIndicator.ts` : envoi de `typing` avec throttling de 3 secondes, envoi d'un `isTyping = false` à la fermeture du composeur ou au changement de conversation, extinction locale après 25 secondes.
- `useCallSignaling.ts` : gestion de `RTCPeerConnection`, `getUserMedia`, offer, answer, candidats ICE, état de l'appel, récupération des identifiants TURN via `GET /api/calls/turn-credentials`.
- `usePushNotifications.ts` : demande d'autorisation, abonnement, envoi de la souscription au backend, désabonnement, lecture de la clé VAPID publique.

### 10.3 Internationalisation

Les trois ensembles de traductions actuellement séparés pour la messagerie, ceux du visiteur, du patient et du medecin, sont fusionnés dans un bloc de messagerie unique dans `src/i18n/locales/fr.json`, `fr/*.json`, `en.json` et `en/*.json`. Les libellés suivants sont définis dans les deux langues : liste des conversations, composeur, messages vocaux, pièces jointes, réactions, accusés de remise et de lecture, indicateur de frappe, appels, modération, erreurs, temps relatif, rôles et types de contexte.

Le texte affiché ne contient jamais d'identifiant de traduction brut. Tous les libellés passent par la fonction de traduction. Les erreurs métier renvoyées par le backend sont traduites côté client via une table de correspondance, avec un texte générique pour les cas non prévus. Le bandeau de contexte utilise le même mécanisme.

### 10.4 Corrections de types TypeScript

Les types locaux des pages actuelles omettent le type `VIDEO` et le champ `media` dans certains objets de message. Un type `Message` unique est défini dans `src/types/messaging.ts` avec `typeMessage` incluant `TEXTE`, `VOIX`, `IMAGE`, `VIDEO`, `FICHIER`, `LOCALISATION`, `CONTACT`, `INTERACTIF`, `APPEL`, `SYSTEME`, avec `media` sous forme d'IRI ou d'objet, et avec `uuid`, `messageParent`, `payload`, `dureeVoix` et les champs d'édition. Les trois pages consomment ce type, ce qui permet de retirer progressivement les directives `@ts-nocheck`.

### 10.5 PWA et push

Le service worker existant est étendu d'un gestionnaire d'événement `push` qui affiche une notification générique sans extrait de message. Les données de la notification portent l'identifiant de conversation et la route cible selon le rôle. Le clic ouvre la conversation et déclenche le marquage comme lu. La clé publique VAPID est fournie par `GET /api/push/vapid-key`, la clé privée reste côté backend.

---

## 11. Plan de livraison par phases et critères d'acceptation

### Phase 0 : socle et contrats

Livrable : entités et colonnes, `MessagingAuthorizationChecker`, migration et `SchemaRepairStatements`, nouveaux noms d'événements dans `ALLOWED_EVENTS`, `MessagingEventPublisher`, type TypeScript unique.

Critères d'acceptation :

- La migration et `SchemaRepairStatements.php` passent sur une base saine et sur une base partiellement réparée.
- Chaque ligne de la matrice du chapitre 2 possède un test avec décision autorisée ou refusée.
- Aucune route de messagerie n'est publique.
- Les événements historiques `new_message`, `message_delivered` et `message_read` fonctionnent toujours.
- Aucune clé de traduction de story n'a été ajoutée.

### Phase 1 : messagerie coeur et interface unifiée

Livrable : conversation par contexte, envoi de texte, réception temps réel, accusés de remise et de lecture, compteur de non-lus, messages de service, interface WhatsApp unifiée dans les trois routes.

Critères d'acceptation :

- Un patient ne peut écrire qu'à un professionnel avec une relation active. Un envoi patient vers patient renvoie une erreur explicite.
- Un medecin peut écrire à un autre medecin uniquement dans le cadre d'un patient, d'une hospitalisation ou d'un examen commun.
- Un message passe `ENVOYE`, puis `LIVRE` si un destinataire est connecté, puis `LU` après marquage comme lu.
- Le socket se reconnecte après coupure et les messages reçus pendant la coupure sont dédupliqués par `uuid`.
- Le compteur du header correspond à `GET /api/messages/unread-count`.
- L'interface des trois routes est visuellement identique à la démo d'accueil pour les bulles, le fond, les coches et le composeur.

### Phase 2 : médias, voix et interactions

Livrable : médias 25 Mo, messages vocaux avec durée et forme d'onde, réponses citées, réactions, édition, suppressions, recherche, épinglage, indicateur de frappe.

Critères d'acceptation :

- Un média téléversé par un autre utilisateur est refusé, sauf dans un accès admin audité.
- Un message vocal enregistré par `MediaRecorder` est lisible avec durée et forme d'onde. Une durée supérieure à 120 secondes ou un type MIME hors liste est refusé.
- L'édition est refusée après 15 minutes et laisse une entrée dans l'historique.
- La suppression pour tous retire le média non archivé mais conserve la copie versée au dossier.
- L'indicateur de frappe disparaît 25 secondes après le dernier événement.

### Phase 3 : établissement, SOS et modération

Livrable : conversations d'équipe de soin, fils SOS, fils de support administratif, contrôle de périmètre, accès administratif avec motif, bandeau d'audit.

Critères d'acceptation :

- Un personnel ne voit que les fils de son établissement actif.
- Un manager ne peut pas ouvrir un fil d'un autre établissement, même avec un motif.
- Tout accès administratif crée une entrée d'audit avant l'ouverture du fil et une entrée de fin après 30 minutes.
- Les intervenants d'une alerte SOS sont ajoutés par le serveur et jamais par un client.
- Aucune conversation patient vers patient n'est créée, y compris par un relais SOS.

### Phase 4 : appels

Livrable : signalisation backend, API WebRTC native, écran d'appel, TURN par variables d'environnement, messages `APPEL` dans le fil, politiques d'horaires.

Critères d'acceptation :

- Un appel audio entre deux navigateurs aboutit avec STUN seul sur un réseau simple, puis avec TURN sur un réseau bloqué.
- Les horaires sont respectés hors SOS et contournés pour une alerte SOS active.
- Aucun SDP ni candidat ICE n'apparaît dans les journaux applicatifs.
- L'appel manqué, l'appel refusé et l'appel terminé produisent une ligne lisible dans le fil.

### Phase 5 : push, rétention et durcissement

Livrable : reconditionnement du Web Push existant, job de rétention, tests de bout en bout, retrait définitif des duplications.

Critères d'acceptation :

- Aucun message remis par WebSocket ne déclenche de push pour le même `uuid`.
- Le corps de la notification push ne contient aucun contenu clinique.
- Le job de rétention supprime les messages éligibles après 30 jours et refuse tout message versé au dossier.
- Les trois pages de messagerie n'ont plus de logique propre : elles rendent le composant unifié.
- Un build de production passe et les parcours de bout en bout sont rejoués sur un environnement de staging avant toute mise en ligne.

Un build qui passe ne prouve ni un déploiement effectif ni une correspondance visuelle. La validation visuelle doit être faite dans un navigateur, sur les trois rôles, en français et en anglais.

---

## 12. Risques et décisions à trancher

| Risque ou question | Impact | Décision attendue |
| --- | --- | --- |
| Le contrôle actuel « exactement 1 patient et 1 medecin » est utilisé par des écrans et des tests existants | Le remplacer trop tôt casse les parcours patient et medecin | Conserver le chemin `DIRECT_SOINS` prioritaire et n'activer les autres types qu'après les tests de la phase 0 |
| Définition technique de `agentSOS` | Aucun rôle dédié n'existe aujourd'hui dans le backend | Choisir entre un `ROLE_AGENT_SOS` explicite et un profil fonctionnel dérivé de `PersonnelSante` et de la prise en charge `DemandeSos` |
| Plusieurs établissements pour un même médecin | Le périmètre devient ambigu | Imposer un établissement actif dans `UserPreference` et refuser la création de fil sans préférence valide |
| Statut agrégé `Message.statut` avec plusieurs destinataires | Une lecture partielle peut afficher des coches incorrectes | Conserver le statut le plus faible pour la compatibilité et s'appuyer sur `MessageReceipt` pour l'affichage détaillé |
| Rétention de 30 jours et obligation légale du dossier médical | Risque de suppression illégale de pièces | Confirmer la durée légale avec le référent conformité et geler les messages liés à un dossier avant le premier lancement du job |
| Forme d'onde et durée vocale | Données générées côté client donc falsifiables | Le backend borne la durée à 120 secondes et vérifie le MIME, la forme d'onde reste un simple indicateur visuel sans valeur légale |
| TURN externe | Coût et dépendance à un fournisseur | Choisir le fournisseur et le mode de calcul des identifiants éphémères avant la phase 4 |
| Signalisation WebRTC par le backend | Charge sur Messenger et sur le serveur `ws` | Limiter la taille des payloads SDP, ajouter un timeout de sonnerie de 45 secondes et refuser les relays non déclarés |
| Double publication des événements pendant la transition | Risque de double affichage | Mapper les noms dans `useWebSocket` et dédupliquer sur `uuid` avant toute mutation SWR |
| Fusion des traductions | Risque de casser l'affichage du visiteur, du patient et du medecin | Ajouter les nouvelles clés sans supprimer les anciennes, puis migrer les composants un par un et vérifier les deux langues |
| Modification du style de la démo d'accueil | Risque de régression visuelle sur la page publique | Extraire les tokens sans modifier le rendu de `ChatDemo.tsx`, puis comparer les deux écrans dans le navigateur |
| Secret `WS_PUBLISH_SECRET` et secret TURN | Fuite possible si exposés au client | Maintenir ces valeurs uniquement dans l'environnement serveur, avec rotation documentée |
| Portée du chantier | Trois pages de plus de 1 000 lignes, nombreuses entités et endpoints | Respecter l'ordre des phases et ne pas livrer la phase 3 avant la stabilisation de la phase 1 |
