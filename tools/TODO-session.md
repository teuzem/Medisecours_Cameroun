# Chantier MediSecours (session du 2026-11-16)

## 1. Page Feuille de nursing - bugs de chargement & logique bloquante
- [ ] Mojibake `Â·`/`â€”` visible dans la page
- [ ] SWR séparés : erreurs tableau/actes gérées indépendamment + retry inline par panneau
- [ ] Distinction 403/404/500/réseau : message contextuel (module API indisponible en 404)
- [ ] KPI squelette pendant chargement (au lieu de 0)
- [ ] Validation formulaire : erreurs inline + aria-invalid (pas seulement toasts)
- [ ] Compte à rebours 15 min sur les lignes modifiables + dans la modale d'annulation
- [ ] Double-submit déjà bloqué (garder) ; conserver le dossier sélectionné après enregistrement

## 2. Backend nursing - vrais bugs
- [ ] `acteId` dans les détails de l'événement = NULL avant flush (corriger)
- [ ] L'annulation d'un acte ne retire pas l'événement NURSING du dossier (cohérence chronologique)
- [ ] Syntaxe PHP OK via tools/check-php-syntax.cjs

## 3. Documents professionnels (tous)
- [ ] Base Twig lettrehead `_document/letterhead.html.twig` (en-tête établissement : logo, nom, type, adresse complète, tél/email/web, dirigeant, identifiants optionnels ; pied de page : coordonnées + page X/Y)
- [ ] `prescription/pdf.html.twig` refait sur la base (FR, référence ORD-…, âge patient, signature dirigeant)
- [ ] `acte/pdf.html.twig` refait sur la base + accents par type (certificat médical, arrêt de travail, attestation, compte rendu, ordonnance interne, autre)
- [ ] `ConsultationEmailService` : passer dirigeantSignature (fetchée mais jamais utilisée), patientAge si dispo, référence ORD
- [ ] `admin.pdfTemplate.*` : placeholders EN (« By boose, Austria »…) → FR/EN propres
- [ ] `PrescriptionPDFTemplate.tsx` aligné (FR, identifiants, référence, dirigeant)
- [ ] Composant React partagé d'en-tête établissement pour les carnets imprimables (maternité/vaccinations/PV archives) + branchement
- [ ] `patient/maternite` : bouton Print sans bloc imprimable → bloc écran+impression propre
- [ ] `medecin/rapports` : échappement HTML (injection) + impression A4 propre

## 4. Tableaux de bord - clés & finalisation
- [ ] Monter les 11 composants `medecin/dashboard/*` orphelins dans la page médecin
- [ ] `medecin/page.tsx` : retirer `// @ts-nocheck` et corriger les types
- [ ] `patient/page.tsx` : souscription WebSocket (compteurs live) + retirer `reviewCount` mort
- [ ] `admin/page.tsx` : `formatNumber` localisé (i18n)
- [ ] Retirer les clés mortes STATUT_COLORS français
- [ ] Re-vérifier le test i18n 4/4 à la fin

## 5. Couverture complète des traductions
- [x] `personnel.dossier.numero` + `personnel.actes.documentKinds.*` + `personnel.posteIndicateurs.erreur`
- [ ] Clés nouvelles des documents (fr+en)
- [ ] Test i18n vert + tools/check-i18n-keys.cjs = 0 vraie clé manquante
- [ ] Parité fr/en vérifiée

## 6. Vérifications
- [ ] `tsc --noEmit` 0 erreur
- [ ] `node --test src/lib/*.test.mjs` vert
- [ ] Syntaxe PHP OK
- [ ] Navigateur : /personnel/nursing (état d'erreur honnête), dashboards
- [ ] Rapport final + note de déploiement backend (routes 404 en prod)
