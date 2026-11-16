const fs = require('fs');
const files = [
  'medisecours-frontend/.next/static/chunks/3l3nbeu9f3_v0.js',
  'medisecours-frontend/.next/server/chunks/ssr/[root-of-the-server]__0ty_j40._.js',
];
for (const f of files) {
  const s = fs.readFileSync(f, 'utf8');
  let i = -1; const idxs = [];
  while ((i = s.indexOf('\\"archives\\"', i + 1)) !== -1 || (i = s.indexOf('"archives"', i + 1)) !== -1) {
    idxs.push(i);
    if (idxs.length >= 10) break;
  }
  console.log(f, 'archives occurrences:', idxs.length, idxs.slice(0, 10));
  let j = -1; const idcs = [];
  while ((j = s.indexOf('__i18n_personnel', j + 1)) !== -1) { idcs.push(j); if (idcs.length > 3) break; }
  console.log('   i18n_personnel markers:', idcs.length);
}
