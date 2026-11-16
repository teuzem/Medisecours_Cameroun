const fs = require('fs');
for (const lang of ['fr', 'en']) {
  const s = fs.readFileSync(`medisecours-frontend/src/i18n/locales/${lang}/personnel.json`, 'utf8');
  console.log('===', lang, '===');
  console.log(JSON.stringify(s.slice(0, 200)));
  const i = s.indexOf('"archives"');
  console.log('has archives:', i !== -1);
}
