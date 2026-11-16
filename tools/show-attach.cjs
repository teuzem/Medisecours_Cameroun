const s = require('fs').readFileSync('medisecours-backend/src/Service/ConsultationEmailService.php', 'utf8');
const i = s.indexOf("'etablissementNom'");
console.log(s.slice(i, i + 800));
