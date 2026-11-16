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
  const current = flat(JSON.parse(fs.readFileSync(`medisecours-frontend/src/i18n/locales/${lang}/personnel.json`, 'utf8')));
  const recovered = flat(JSON.parse(fs.readFileSync(`tools/recovered-${lang}-personnel.json`, 'utf8')));
  const onlyRecovered = Object.keys(recovered).filter(k => !(k in current));
  const onlyCurrent = Object.keys(current).filter(k => !(k in recovered));
  const diffVal = Object.keys(recovered).filter(k => k in current && recovered[k] !== current[k]);
  console.log(`=== ${lang} ===`);
  console.log('only in recovered:', onlyRecovered.length);
  for (const k of onlyRecovered) console.log('  +', k);
  console.log('only in current:', onlyCurrent.length);
  for (const k of onlyCurrent) console.log('  -', k);
  console.log('changed values:', diffVal.length);
  for (const k of diffVal.slice(0, 30)) console.log('  ~', k, '| cur:', JSON.stringify(current[k]).slice(0, 80), '| rec:', JSON.stringify(recovered[k]).slice(0, 80));
}
