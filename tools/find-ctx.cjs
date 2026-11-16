const fs = require('fs');
const file = process.argv[2];
const needle = process.argv[3];
const back = Number(process.argv[4] ?? 700);
const s = fs.readFileSync(file, 'utf8');
const i = s.indexOf(needle);
console.log('index', i);
console.log(s.slice(Math.max(0, i - back), i + 200));
