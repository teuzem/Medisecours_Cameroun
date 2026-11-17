const fs = require('fs');

for (const [lang, values] of [
  ['fr', {
    supportTitle: 'Une question sur ce document ?',
    supportBody: 'Écrivez-nous : nous répondons sous vingt-quatre (24) heures ouvrées.',
    supportCta: 'Écrire au support',
  }],
  ['en', {
    supportTitle: 'A question about this document?',
    supportBody: 'Write to us: we answer within one (1) business day.',
    supportCta: 'Write to support',
  }],
]) {
  const f = `src/i18n/locales/${lang}/visitor.json`;
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  Object.assign(j.visitor.legal, values);
  fs.writeFileSync(f, JSON.stringify(j, null, 2) + '\n');
}
console.log('legal support keys ok');
