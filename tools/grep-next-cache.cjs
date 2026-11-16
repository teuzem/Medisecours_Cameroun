const fs = require('fs');
const path = require('path');

const needle = '"archives"';
const frNeedle = 'archives';
const roots = ['medisecours-frontend/.next/static', 'medisecours-frontend/.next/server'];

function walk(dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, acc);
    else if (/\.(js|mjs|json|body|map)$/.test(e.name)) acc.push(p);
  }
  return acc;
}

for (const root of roots) {
  if (!fs.existsSync(root)) continue;
  const files = walk(root);
  let found = 0;
  for (const f of files) {
    try {
      const stat = fs.statSync(f);
      if (stat.size > 80 * 1024 * 1024) continue;
      const s = fs.readFileSync(f, 'utf8');
      const i = s.indexOf('Emprunts non restitu');
      if (i !== -1) {
        console.log('HIT(fr text):', f, 'size', stat.size);
        found++;
      }
      const j = s.indexOf('"archives":{');
      if (j !== -1) {
        console.log('HIT(json key):', f, 'size', stat.size);
        found++;
      }
    } catch {}
    if (found >= 10) break;
  }
  if (found === 0) console.log('no hits in', root);
}
