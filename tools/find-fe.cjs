const fs = require('fs');
const file = process.argv[2];
const needle = process.argv[3];
const s = fs.readFileSync(file, 'utf8');
let i = 0;
let n = 0;
while ((i = s.indexOf(needle, i)) !== -1 && n < 30) {
  console.log('---- offset', i);
  console.log(s.slice(Math.max(0, i - 220), i + 260));
  i += needle.length;
  n++;
}
