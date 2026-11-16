const fs = require('fs');
const lines = fs.readFileSync(process.argv[2], 'utf8').split('\n');
const needle = process.argv[3];
lines.forEach((l, idx) => {
  if (l.includes(needle)) console.log(idx + 1, l.slice(0, 300));
});
