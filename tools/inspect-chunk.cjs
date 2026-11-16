const fs = require('fs');
const f = 'medisecours-frontend/.next/static/chunks/3l3nbeu9f3_v0.js';
const s = fs.readFileSync(f, 'utf8');
const i = s.indexOf('Emprunts non restitu');
console.log('idx', i);
console.log(s.slice(i - 500, i + 300));
