const fs = require('fs');
const f = 'medisecours-frontend/.next/static/chunks/3l3nbeu9f3_v0.js';
const s = fs.readFileSync(f, 'utf8');
let i = -1; const idxs = [];
while ((i = s.indexOf('{"personnel":{', i + 1)) !== -1) { idxs.push(i); }
console.log('occurrences of {"personnel":{ :', idxs.length, idxs);
// find context markers around first occurrence
if (idxs.length) {
  const j = idxs[0];
  console.log(JSON.stringify(s.slice(j - 120, j + 40)));
}
