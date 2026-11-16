const fs = require('fs');
const path = require('path');

function walk(dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || e.name === '.next') continue;
      walk(p, acc);
    } else if (/\.(tsx|ts|jsx|js)$/.test(e.name)) acc.push(p);
  }
  return acc;
}

const dir = 'medisecours-frontend/src/i18n/locales';
function loadMerged(lang) {
  const merged = {};
  for (const f of [lang + '.json', lang + '/admin.json', lang + '/medecin.json', lang + '/patient.json', lang + '/personnel.json', lang + '/visitor.json']) {
    Object.assign(merged, JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
  }
  if (merged.visitor?.etablissement) merged.etablissement = merged.visitor.etablissement;
  return merged;
}
function has(obj, key) {
  const parts = key.split('.');
  let cur = obj;
  for (const p of parts) {
    if (cur == null || typeof cur !== 'object' || !(p in cur)) return false;
    cur = cur[p];
  }
  return true;
}
function keysUnder(obj, prefix) {
  const parts = prefix.split('.');
  let cur = obj;
  for (const p of parts) {
    if (cur == null || typeof cur !== 'object') return [];
    cur = cur[p];
  }
  if (cur == null || typeof cur !== 'object') return [];
  return Object.keys(cur);
}

const fr = loadMerged('fr');
const files = walk('medisecours-frontend/src');
const dynRe = /\bt\(\s*`([^`]*)\$\{([^}]*)\}([^`]*)`/g;
const seen = new Map();
for (const f of files) {
  const s = fs.readFileSync(f, 'utf8');
  let m;
  while ((m = dynRe.exec(s))) {
    const prefix = m[1];
    const suffix = m[3];
    if (!prefix || prefix.startsWith('/') || prefix.includes('api')) continue;
    // Find the full static key by trying prefix+suffix joined (when template has single interpolation)
    const key = (prefix + 'PLACEHOLDER' + suffix);
    const base = prefix.replace(/\.$/, '');
    if (!seen.has(base)) seen.set(base, new Set());
    seen.get(base).add(f + ' :: ' + m[0].slice(0, 120));
  }
}

const dynamicGroups = [
  ['patient.dossier.event_', 'patient.dossier'],
  ['personnel.layout.poste.', 'personnel.layout.poste'],
  ['medecin.dayFull.', 'medecin.dayFull'],
  ['medecin.dayShort.', 'medecin.dayShort'],
  ['visitor.carte.type.', 'visitor.carte.type'],
  ['visitor.carte.basemap.', 'visitor.carte.basemap'],
  ['visitor.carte.directions.', 'visitor.carte.directions'],
  ['visitor.carte.info.', 'visitor.carte.info'],
  ['visitor.carte.sos.', 'visitor.carte.sos'],
  ['visitor.landing.roles.items.', 'visitor.landing.roles.items'],
  ['visitor.landing.postes.', 'visitor.landing.postes'],
  ['visitor.landing.journey.steps.', 'visitor.landing.journey.steps'],
  ['visitor.landing.solution.items.', 'visitor.landing.solution.items'],
  ['visitor.landing.trust.items.', 'visitor.landing.trust.items'],
  ['visitor.landing.hero.mock.steps.', 'visitor.landing.hero.mock.steps'],
  ['visitor.legal.', 'visitor.legal'],
  ['consultations.', 'consultations'],
  ['affiliation.statut.', 'affiliation.statut'],
  ['sos.gravite.', 'sos.gravite'],
  ['sos.statut.', 'sos.statut'],
  ['sos.intervenant', 'sos'],
  ['sos.trace.', 'sos.trace'],
  ['sos.filtre', 'sos'],
  ['personnel.dossiers.types.', 'personnel.dossiers.types'],
  ['personnel.actes.documentKinds.', 'personnel.actes.documentKinds'],
  ['personnel.annuaire.types.', 'personnel.annuaire.types'],
  ['personnel.archives.statuts.', 'personnel.archives.statuts'],
  ['personnel.imagerie.modalites.', 'personnel.imagerie.modalites'],
  ['personnel.imagerie.statuts.', 'personnel.imagerie.statuts'],
  ['personnel.imagerie.priorites.', 'personnel.imagerie.priorites'],
  ['personnel.imagerie.rapport.', 'personnel.imagerie.rapport'],
  ['personnel.laboratoire.priorites.', 'personnel.laboratoire.priorites'],
  ['personnel.laboratoire.statuts.', 'personnel.laboratoire.statuts'],
  ['personnel.laboratoire.types.', 'personnel.laboratoire.types'],
  ['personnel.laboratoire.resultats.', 'personnel.laboratoire.resultats'],
  ['personnel.maternite.', 'personnel.maternite'],
  ['personnel.nursing.types.', 'personnel.nursing.types'],
  ['personnel.pharmacie.statuts.', 'personnel.pharmacie.statuts'],
  ['personnel.soins.statuts.', 'personnel.soins.statuts'],
  ['personnel.vaccinations.', 'personnel.vaccinations'],
  ['personnel.profil.activite.', 'personnel.profil.activite'],
  ['personnel.profil.activite.types.', 'personnel.profil.activite.types'],
  ['personnel.profil.activite.evenementFormats.', 'personnel.profil.activite.evenementFormats'],
  ['personnel.profil.activite.blocs.', 'personnel.profil.activite.blocs'],
  ['personnel.profil.activite.annonceCategories.', 'personnel.profil.activite.annonceCategories'],
  ['personnel.profil.activite.evenementFormats.', 'personnel.profil.activite.evenementFormats'],
  ['personnel.social.reasons.', 'personnel.social.reasons'],
  ['personnel.parametres.lien_', 'personnel.parametres'],
  ['visitor.fields.kind_', 'visitor.fields'],
  ['visitor.breadcrumb.', 'visitor.breadcrumb'],
  ['visitor.carte.marquant', 'visitor.carte'],
  ['visitor.categories.', 'visitor.categories'],
  ['visitor.medecinDetail.reportReasons.', 'visitor.medecinDetail.reportReasons'],
  ['visitor.landing.', 'visitor.landing'],
  ['medecin.alertes.habilitation.', 'medecin.alertes.habilitation'],
  ['admin.avisEtablissements.statut', 'admin.avisEtablissements'],
  ['admin.utilisateurs.', 'admin.utilisateurs'],
  ['admin.maladieDetail.', 'admin.maladieDetail'],
  ['admin.prescriptionForm.', 'admin.prescriptionForm'],
  ['etablissement.types.', 'etablissement.types'],
  ['etablissement.accentNames.', 'etablissement.accentNames'],
  ['etablissement.analytics.types.', 'etablissement.analytics.types'],
  ['etablissement.personnelValidation.', 'etablissement.personnelValidation'],
  ['etablissement.personnelValidation.types.', 'etablissement.personnelValidation.types'],
  ['etablissement.personnelValidation.statutsDocuments.', 'etablissement.personnelValidation.statutsDocuments'],
  ['etablissement.', 'etablissement'],
  ['personnel.layout.', 'personnel.layout'],
  ['personnel.portail.', 'personnel.portail'],
  ['personnel.parametres.', 'personnel.parametres'],
  ['visitor.carte.informations', 'visitor.carte'],
];

for (const [prefix, base] of dynamicGroups) {
  const children = keysUnder(fr, base);
  console.log(`${prefix}  -> children of ${base}: ${children.length} [${children.slice(0, 40).join(', ')}${children.length > 40 ? ', …' : ''}]`);
}
