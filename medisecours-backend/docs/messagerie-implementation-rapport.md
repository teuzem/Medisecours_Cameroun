# Messagerie de santé : rapport d'implémentation (24 novembre 2026)

## Périmètre livré

Remplacement de la messagerie simulée par un système réel de type WhatsApp, intégré aux soins, avec des règles de communication strictes par rôle. Conception détaillée dans `messagerie-whatsapp-like-conception.md`.

## État d'implémentation

| Phase | Élément | État |
|---|---|---|
| 0 | Migration `Version20261124090000` et 8 entités | Implémenté |
| 0 | `SchemaRepairStatements` idempotent (752 ordres) | Appliqué sans erreur |
| 0 | `MessagingAuthorizationChecker` et matrice de rôles | Implémenté et testé |
| 0 | Nouveaux événements WebSocket (`message.*`, `typing`, `presence`, `call.*`) | Ajoutés à `ALLOWED_EVENTS` |
| 1 | `POST /api/conversations/for-context` : conversations ancrées consultation, SOS, hospitalisation, support | Implémenté et testé |
| 1 | Envoi avec uuid, idempotie, reçus ENVOYE/LIVRE/LU | Implémenté |
| 2 | Réactions, édition (15 min), suppression pour moi/pour tous (24 h), recherche | Implémenté |
| 3 | Indicateur de frappe (25 s), badge message dans le header médecin | Implémenté |
| 4 | Signalisation d'appels WebRTC, politiques d'horaires, identifiants TURN, message APPEL | Implémenté |
| UI | Composant `WhatsAppChat` unifié et pages `/chat`, `/patient/chat`, `/medecin/chat`, `/personnel/chat` | Implémenté, build vérifié |
| 5 | Entité `AuditLog` et journal de suppression | Partiel |
| 5 | Accès administratif avec motif et rétention 30 jours automatique | À finaliser |

## Règles de communication appliquées

- Patient à patient : interdit, refus explicite du `MessagingAuthorizationChecker`.
- Patient à médecin : relation de soin active requise (consultation, téléconsultation ou affiliation acceptée).
- Patient à personnel soignant : hospitalisation ou affectation au patient.
- Équipe de soins : même établissement, patients ou séjours partagés.
- SOS : conversation créée à partir de la `DemandeSos`, avec demandeur, vérificateur et intervenant.
- Support administratif : établissement requis, personnel habilité, appel désactivé.
- Administrateurs et managers : observateurs sans droit d'écriture, accès journalisé via `AuditLog`.

## Fichiers principaux

Backend :
- `migrations/Version20261124090000.php`, `src/Service/SchemaRepairStatements.php`
- `src/Service/MessagingAuthorizationChecker.php`
- `src/Controller/Api/ConversationContextController.php`, `MessagingInteractionController.php`, `CallController.php`
- `src/State/MessageProcessor.php`, `src/Entity/Conversation.php`, `Message.php`
- 8 entités : `ConversationParticipant`, `MessageReceipt`, `Reaction`, `MessageDeletion`, `MessageEditHistory`, `AuditLog`, `Call`, `CallPolicy`

Frontend :
- `src/hooks/useMessaging.ts`
- `src/components/messages/WhatsAppChat.tsx` et son module CSS
- Pages `/chat`, `/patient/chat`, `/medecin/chat`, `/personnel/chat`
- Navigation et header médecin mis à jour
- Dictionnaires `messaging.json` FR/EN
- `server/websocket-server.js` : nouveaux événements autorisés

## Vérifications effectuées

- Tests noyau Symfony : autorisation patient/médecin, refus patient/patient, clé de contexte déterministe, conversation créée avec 2 participants, droits d'écriture, existence des 8 entités. Tous réussis.
- `doctrine:schema:validate --skip-sync` : mapping correct.
- `app:repair-schema` : 752/752 ordres appliqués.
- `lint:container` : services compatibles.
- Lint PHP sur tous les fichiers créés et modifiés : aucune erreur.
- TypeScript `--noEmit` : aucune erreur.
- ESLint sur tous les composants modifiés : aucune erreur.
- `check-i18n` : 0 clé manquante, parité FR/EN complète (9368 feuilles).
- Build Next.js production : compilation réussie, 130 pages générées, routes `/chat` présentes.

## Limites et points restants

- Les tests HTTP de bout en bout ont été ralentis par le serveur de développement local en mode debug. La logique a donc été validée par tests directs sur le noyau Symfony.
- Aucun serveur média TURN n'est configuré dans cet environnement. Les identifiants sont exposés par `/api/calls/turn-credentials` mais nécessitent `WEBRTC_TURN_URL`, `WEBRTC_TURN_SECRET` et `WEBRTC_STUN_URLS` en production.
- Le transport email reste désactivé localement (`MAIL_ENABLED=0`).
- La modération administrative complète (motif obligatoire via endpoint dédié, bandeau de présence, fin d'accès journalisée) et le job de rétention 30 jours avec exceptions cliniques restent à implémenter pour la phase 5.
- L'interface d'appel plein écran avec contrôles muet/caméra/haut-parleur et la sonnerie SOS prioritaire sont à ajouter côté client. La signalisation backend est prête.

## Complément : notifications Push complètes et compteurs unifiés

Tous les événements de messagerie passent désormais par
`MessagingNotificationService` : réception, mention, réaction, édition,
suppression pour tous, accusé de lecture, appels entrants/manqués/terminés,
création et adhésion de groupes, vote de sondage. Chaque notification est
écrite en base puis diffusée en Web Push avec un lien direct vers la
conversation et un tag de regroupement.

`GET /api/messaging/counters` fournit une seule source de vérité pour les
compteurs des headers : messages non lus, notifications non lues, nombre de
conversations et filtres (non lues, favoris, groupes, appels manqués). Le
marquage comme lu met aussi à jour les notifications « message reçu », ce qui
garde les badges exacts. Côté client, `useMessagingCounters`, le WebSocket et
un message du service worker rafraîchissent les badges dès qu'un push arrive,
même lorsque l'onglet est masqué.
