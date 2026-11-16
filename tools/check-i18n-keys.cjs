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

const root = process.argv[2] || 'medisecours-frontend/src';
const localesDir = process.argv[3] || 'medisecours-frontend/src/i18n/locales';
const files = walk(root);
const keyRe = /\bt\(\s*['"`]([A-Za-z0-9_.-]+)['"`]/g;
const keys = new Set();
const dynamic = [];
for (const f of files) {
  const s = fs.readFileSync(f, 'utf8');
  let m;
  while ((m = keyRe.exec(s))) keys.add(m[1]);
  const dyn = /t\(\s*`[^`]*\$\{/g;
  while ((m = dyn.exec(s))) dynamic.push(f + ': ' + m[0]);
}

function loadMerged(lang) {
  const merged = {};
  const filesToMerge = [lang + '.json', lang + '/admin.json', lang + '/medecin.json', lang + '/patient.json', lang + '/personnel.json', lang + '/visitor.json'];
  for (const f of filesToMerge) {
    const p = path.join(localesDir, f);
    if (!fs.existsSync(p)) { console.log('missing locale file:', f); continue; }
    Object.assign(merged, JSON.parse(fs.readFileSync(p, 'utf8')));
  }
  if (merged.visitor && merged.visitor.etablissement) merged.etablissement = merged.visitor.etablissement;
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

for (const lang of ['fr', 'en']) {
  const merged = loadMerged(lang);
  const missing = [...keys].filter(k => !has(merged, k)).sort();
  console.log('=== ' + lang + ' ===');
  console.log('total static keys used:', keys.size);
  console.log('MISSING:', missing.length);
  for (const k of missing) console.log('  ' + k);
}
console.log('dynamic t() calls:', dynamic.length);
for (const d of dynamic) console.log('  dyn: ' + d);
