const fs = require('fs');
const f = 'medisecours-frontend/.next/static/chunks/3l3nbeu9f3_v0.js';
const s = fs.readFileSync(f, 'utf8');
const i = 102166;
console.log(s.slice(i - 200, i + 150));
console.log('---- around 165694 ----');
console.log(s.slice(165694 - 200, 165694 + 100));
