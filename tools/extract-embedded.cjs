const fs = require('fs');

const f = process.argv[2];
const occ = parseInt(process.argv[3], 10);
const outPath = process.argv[4];

const s = fs.readFileSync(f, 'utf8');

// find the `JSON.parse('` that encloses occ
const marker = "JSON.parse('";
let start = s.lastIndexOf(marker, occ);
if (start === -1) { console.error('marker not found'); process.exit(1); }
const bodyStart = start + marker.length;

// scan respecting escapes
let i = bodyStart;
let end = -1;
while (i < s.length) {
  const c = s[i];
  if (c === '\\') { i += 2; continue; }
  if (c === "'") { end = i; break; }
  i++;
}
if (end === -1) { console.error('end quote not found'); process.exit(1); }
const body = s.slice(bodyStart, end);
console.error('literal body length:', body.length);

// decode JS single-quoted string escapes
let decoded = '';
for (let j = 0; j < body.length;) {
  const c = body[j];
  if (c !== '\\') { decoded += c; j++; continue; }
  const n = body[j + 1];
  switch (n) {
    case "'": decoded += "'"; j += 2; break;
    case '"': decoded += '"'; j += 2; break;
    case '\\': decoded += '\\'; j += 2; break;
    case 'n': decoded += '\n'; j += 2; break;
    case 't': decoded += '\t'; j += 2; break;
    case 'r': decoded += '\r'; j += 2; break;
    case 'b': decoded += '\b'; j += 2; break;
    case 'f': decoded += '\f'; j += 2; break;
    case 'v': decoded += '\v'; j += 2; break;
    case '0': decoded += '\0'; j += 2; break;
    case 'u': {
      const hex = body.slice(j + 2, j + 6);
      decoded += String.fromCharCode(parseInt(hex, 16));
      j += 6;
      break;
    }
    default:
      decoded += n; j += 2;
  }
}

const parsed = JSON.parse(decoded);
fs.writeFileSync(outPath, JSON.stringify(parsed, null, 2) + '\n');
console.error('parsed top-level keys:', Object.keys(parsed));
console.error('personnel top-level sections:', Object.keys(parsed.personnel || {}));
