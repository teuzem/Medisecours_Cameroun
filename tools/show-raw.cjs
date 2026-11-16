const fs = require('fs');
for (const lang of ['fr', 'en']) {
  const s = fs.readFileSync(`medisecours-frontend/src/i18n/locales/${lang}/personnel.json`, 'utf8');
  const i = s.indexOf('"visites"');
  console.log(lang, JSON.stringify(s.slice(i - 40, i + 80)));
}
