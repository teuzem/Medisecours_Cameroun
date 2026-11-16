const fs = require('fs');
const logPath = process.argv[2];
const lines = fs.readFileSync(logPath, 'utf8').split('\n');
const out = [];
for (const l of lines) {
  if (!l.trim().startsWith('{')) continue;
  try {
    const o = JSON.parse(l);
    if (o.level === 'ERROR' || o.level === 'WARN') {
      out.push({ ts: o.timestamp, src: o.source, msg: (o.message || '').slice(0, 200) });
    }
  } catch {}
}
for (const e of out) console.log(e.ts, '|', e.src, '|', e.msg.replace(/\n/g, ' '));
console.error('total', out.length);
