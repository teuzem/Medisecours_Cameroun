const fs = require('fs');

for (const lang of ['fr', 'en']) {
  const curPath = `medisecours-frontend/src/i18n/locales/${lang}/personnel.json`;
  const recPath = `tools/recovered-${lang}-personnel.json`;
  const cur = JSON.parse(fs.readFileSync(curPath, 'utf8'));
  const rec = JSON.parse(fs.readFileSync(recPath, 'utf8'));

  function merge(target, source) {
    let added = 0;
    for (const [k, v] of Object.entries(source)) {
      if (!(k in target)) { target[k] = v; added++; continue; }
      if (v && typeof v === 'object' && !Array.isArray(v) && target[k] && typeof target[k] === 'object' && !Array.isArray(target[k])) {
        added += merge(target[k], v);
      }
    }
    return added;
  }

  const added = merge(cur, rec);
  console.log(lang, 'keys added from build snapshot:', added);
  fs.writeFileSync(`tools/merged-${lang}-personnel.json`, JSON.stringify(cur));
}
