# Télémédecine avancée — novembre 2026

## Ce qui a été ajouté

### 1. Jitsi par défaut
- `MeetingConnection::PROVIDER_JITSI` ajouté ; `MeetingService::createJitsi()` génère une salle `https://meet.jit.si/medisecours-{id}-{entropy}`.
- Aucun compte, aucun OAuth et aucun frais : le bouton Jitsi est toujours proposé.
- Le patient et le médecin ouvrent la salle depuis la liste des réservations via `CallModal` (API officielle Jitsi), pas via un lien externe nu.
- Google Meet et Zoom restent disponibles pour les comptes déjà reliés.

### 2. Marge de 10 % (plafonnée) et portefeuilles
- Le tarif fixé par l'établissement est le **montant de base**.
- Le patient paie `base + marge` (`montantTotal`). La marge est de **10 % plafonnés à 1 000 FCFA** par consultation (`TELECONSULTATION_MARGIN_PERCENT` et `TELECONSULTATION_MARGIN_CAP_XAF`).
- Ce calibrage tient compte du marché camerounais : consultations généralement comprises entre 5 000 et 25 000 FCFA, téléconsultations autour de 3 000–5 000 FCFA, paiements Mobile Money gratuits côté client mais frais de retrait d'environ 1 % + taxes. Une marge de 20 % ajoutait jusqu'à 1 000 FCFA sur une consultation à 5 000 FCFA, soit un frein à l'achat.
- La marge est créditée au wallet trésorerie du super-admin, le base au portefeuille de l'établissement.
- `TeleconsultationRevenueService` écrit chaque mouvement dans `teleconsultation_ledger_entry` avec une référence unique : rejouer un webhook de paiement ne double-crédite pas.
- Tables : `teleconsultation_wallet`, `teleconsultation_ledger_entry`, `teleconsultation_payout`, `teleconsultation_payout_config` (migration `Version20261206000000`).

### 3. Retraits instantanés
- `POST /api/teleconsultation/wallet/withdraw` : aucun montant minimum, débit immédiat dès que le provider accepte.
- Providers : `MTN_MOMO` (Disbursements), `ORANGE_MONEY` (routé via PawaPay, operatorId `ORANGE_CMR`), `PAWAPAY`, `FLUTTERWAVE`, `MANUAL`. Wave est couvert par PawaPay dans les pays où l'opérateur est disponible (pas au Cameroun à ce jour).
- Si le provider n'est pas configuré, le retrait reste `EN_ATTENTE` et **rien n'est débité**.
- Webhook signé `POST /api/teleconsultation/webhooks/payout/{provider}` : `COMPLETED` valide, `FAILED` rembourse automatiquement le portefeuille.

### 4. Configuration par établissement
- `GET/PUT /api/teleconsultation/payout-config` pour le manager : provider, bénéficiaire, profil d'environnement (`envProfile`), statut.
- Les secrets restent dans les variables d'environnement du backend, jamais en base.

### 5. Facture QR
- `InvoiceService` intègre un QR code SVG (endroid/qr-code, open-source) dans la facture PDF.
- URL signée HMAC : `/facture/verifier?numero=...&token=...` → page publique Next qui appelle `GET /api/factures/verifier`.
- Les documents gardent l'en-tête OHADA, le cachet et la signature du responsable.

### 6. Transcription et notes automatiques (gratuites)
- `POST /api/teleconsultation/reservations/{id}/transcription` enregistre les segments produits par la **Web Speech API du navigateur** du patient ou du médecin.
- Le service génère une synthèse simple à partir des mots-clés cliniques detectés (`douleur`, `fièvre`, `traitement`, etc.) et la stocke dans `consultation.notes_auto`.
- Aucun service tiers de speech-to-text n'est utilisé : aucun frais caché.

### 7. Avis multi-spécialistes
- `POST /api/teleconsultation/groupes` crée 2 à 5 consultations liées par un `groupeRef`, éventuellement dans des établissements différents.
- Chaque consultation a son propre paiement, sa propre facture et sa propre clôture dans le dossier médical : aucune collision de facturation.
- Le payload médecin expose désormais `specialites[]` en plus de `specialite`.

## Pages ajoutées
- `/admin/teleconsultation/finance` : solde, ledger, retraits, historique.
- `/espace-etablissement/finances` : solde, configuration du retrait, historique.
- `/facture/verifier` : vérification publique par QR code.

## Variables d'environnement
Voir `docs/coolify-variables-securite.md` (préfixe `PAYOUT_`). Sans ces variables, le système reste fonctionnel mais les retraits restent en attente.

## Limites à connaître
- Les appels réels aux APIs MTN Disbursements / PawaPay / Flutterwave n'ont pas pu être exécutés : aucun credential de production n'est renseigné dans cet environnement. Les adaptateurs suivent la documentation des providers et utilisent les mêmes garanties que le circuit d'encaissement (idempotence, signature, revérification côté serveur).
- Le test automatisé `php tools/e2e_teleconsultation.php` valide 16 étapes de bout en bout (réservation, marge, paiement simulé, facture QR, salle Jitsi, transcription, portefeuilles, idempotence, clôture dossier) dans une transaction annulée.
- La transcription repose sur le navigateur (Chrome/Edge principalement) et ne couvre que la voix locale de chaque participant. Elle est présentée comme **aide mémoire à valider par le médecin**, jamais comme compte rendu médical officiel.
- La génération de la synthèse automatique est volontairement simple et déterministe : aucun appel à un modèle payant.
