const fs = require('fs');
const path = require('path');
function walk(dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (['node_modules', '.next', 'vendor'].includes(e.name)) continue;
      walk(p, acc);
    } else if (/\.(tsx|ts|jsx|js|json|twig|php|md|css)$/.test(e.name)) acc.push(p);
  }
  return acc;
}
// Common mojibake markers from UTF-8-as-Latin1 double encoding
const markers = ['Ã©', 'Ã¨', 'Ã ', 'Ã§', 'Ã´', 'Ã®', 'Ã»', 'Ãª', 'Ã¯', 'Ã‰', 'Â·', 'â€”', 'â€“', 'â€˜', 'â€™', 'â€œ', 'â€\x9d', 'Ã—', 'â€¦', 'Â°', 'Â«', 'Â»', 'Â '];
const files = walk('medisecours-frontend/src').concat(walk('medisecours-backend/templates'), walk('medisecours-backend/src'));
let total = 0;
for (const f of files) {
  const s = fs.readFileSync(f, 'utf8');
  const hits = [];
  s.split('\n').forEach((line, i) => {
    for (const m of markers) if (line.includes(m)) { hits.push(`  ${i + 1}: ${line.trim().slice(0, 140)}`); break; }
  });
  if (hits.length) {
    total += hits.length;
    console.log(f);
    console.log(hits.slice(0, 20).join('\n'));
  }
}
console.log('total mojibake lines:', total);
