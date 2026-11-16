const fs = require('fs');
const path = require('path');
const dir = 'medisecours-frontend/src/i18n/locales';
const slices = ['admin', 'medecin', 'patient', 'personnel', 'visitor'];

function flat(obj, prefix = '') {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? prefix + '.' + k : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) Object.assign(out, flat(v, key));
    else out[key] = v;
  }
  return out;
}

let problems = 0;
for (const slice of [null, ...slices]) {
  const frPath = slice ? `${dir}/fr/${slice}.json` : `${dir}/fr.json`;
  const enPath = slice ? `${dir}/en/${slice}.json` : `${dir}/en.json`;
  const fr = flat(JSON.parse(fs.readFileSync(frPath, 'utf8')));
  const en = flat(JSON.parse(fs.readFileSync(enPath, 'utf8')));
  const frKeys = new Set(Object.keys(fr));
  const enKeys = new Set(Object.keys(en));
  const onlyFr = [...frKeys].filter(k => !enKeys.has(k));
  const onlyEn = [...enKeys].filter(k => !frKeys.has(k));
  if (onlyFr.length || onlyEn.length) {
    console.log(`== ${slice ?? 'base'} ==`);
    for (const k of onlyFr) console.log('  FR only: ' + k);
    for (const k of onlyEn) console.log('  EN only: ' + k);
    problems += onlyFr.length + onlyEn.length;
  }
}
console.log('total parity problems:', problems);
