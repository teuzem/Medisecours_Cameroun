const fs = require('fs');
function flat(obj, prefix = '') {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? prefix + '.' + k : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) Object.assign(out, flat(v, key));
    else out[key] = v;
  }
  return out;
}
for (const lang of ['fr', 'en']) {
  const cur = flat(JSON.parse(fs.readFileSync(`medisecours-frontend/src/i18n/locales/${lang}/personnel.json`, 'utf8')));
  const rec = flat(JSON.parse(fs.readFileSync(`tools/recovered-${lang}-personnel.json`, 'utf8')));
  const merged = flat(JSON.parse(fs.readFileSync(`tools/merged-${lang}-personnel.json`, 'utf8')));
  const missingFromMerged = Object.keys(rec).filter(k => !(k in merged));
  console.log(`=== ${lang} ===  cur=${Object.keys(cur).length} rec=${Object.keys(rec).length} merged=${Object.keys(merged).length}  recovered keys missing from merged: ${missingFromMerged.length}`);
  for (const k of missingFromMerged) console.log('  !', k);
}
