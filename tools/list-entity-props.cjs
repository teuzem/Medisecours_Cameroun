const s = require('fs').readFileSync('medisecours-backend/src/Entity/CentreDeSante.php', 'utf8');
const re = /private\s+\??[A-Za-z\\]+\s+\$(\w+)/g;
let m;
const props = [];
while ((m = re.exec(s))) props.push(m[1]);
console.log(props.join('\n'));
