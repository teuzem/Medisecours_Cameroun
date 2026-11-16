const fs = require('fs');
const path = require('path');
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

function hasPlural(obj, key) {
  for (const suffix of ['_zero', '_one', '_two', '_few', '_many', '_other']) {
    if (has(obj, key + suffix)) return suffix;
  }
  return null;
}

const missing = [
  'admin.sos.enRetard','admin.sos.periode','etablissement.mediaImportEchec','etablissement.mediaImportOk','etablissement.personnelValidation.avisRecus','etablissement.public.equipeCount','medecin.pharmacy.medicinesCount','patient.consultations.count','patient.dossier.eventsCount','patient.etablissements.resultsCount','patient.etablissements.reviewsCount','patient.home.inDays','patient.home.rappelsOverdue','patient.maternite.dosesLate','patient.maternite.inDays','patient.maternite.overdueDays','patient.vaccination.inDays','patient.vaccination.overdue','personnel.annuaire.avis','personnel.annuaire.resultats','personnel.dossier.numero','personnel.profil.abonnes','personnel.profil.activite.articleTemps','personnel.profil.activite.articleTempsAuto','personnel.profil.activite.sondageTotal','personnel.profil.activite.totalCommentaires','personnel.profil.activite.totalPartages','personnel.profil.activite.totalPublications','personnel.profil.activite.totalReactions','personnel.profil.avisCount','personnel.vaccinations.ageMois','personnel.vaccinations.inDays','personnel.vaccinations.lateBy','sos.statsTotalPerso','sos.videFiltreDesc','sos.voirToutes','visitor.carte.directions.stepsCount','visitor.carte.establishmentCount','visitor.carte.resultsCount','visitor.carte.reviewPhotosCount','visitor.carte.reviews.count','visitor.categories.diseasesCount','visitor.components.categoryCard.diseaseCount','visitor.doctors.professionalsFound','visitor.doctors.reviewsCount','visitor.firstAid.resultsCount','visitor.medecinDetail.reviewsCount','visitor.medecinDetail.starAria','visitor.notifications.unreadCount','visitor.profil.reportsCount',
];

for (const lang of ['fr', 'en']) {
  const merged = loadMerged(lang);
  console.log('=== ' + lang + ' ===');
  for (const k of missing) {
    const plural = hasPlural(merged, k);
    console.log((plural ? 'PLURAL[' + plural + ']' : 'TRULY MISSING') + '  ' + k);
  }
}
