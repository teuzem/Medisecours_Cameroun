const fs = require('fs');
const needle = process.argv[2];
const root = process.argv[3];
const path = require('path');

function walk(dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, acc);
    else acc.push(p);
  }
  return acc;
}

const files = walk(root);
for (const f of files) {
  let s;
  try {
    if (fs.statSync(f).size > 100 * 1024 * 1024) continue;
    s = fs.readFileSync(f, 'utf8');
  } catch { continue; }
  let i = 0;
  while ((i = s.indexOf(needle, i)) !== -1) {
    const seg = s.slice(i, i + 80).replace(/\n/g, ' ');
    console.log(f, '=>', JSON.stringify(seg));
    i += needle.length;
  }
}
