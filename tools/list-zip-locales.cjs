const fs = require('fs');
const AdmZip = (() => { try { return require('adm-zip'); } catch { return null; } })();
if (!AdmZip) {
  console.log('adm-zip not available');
  process.exit(2);
}
const zip = new AdmZip('medisecours-frontend/src.zip');
const entries = zip.getEntries();
for (const e of entries) {
  if (/locales/.test(e.entryName)) console.log(e.entryName, e.header.size, e.header.time);
}
