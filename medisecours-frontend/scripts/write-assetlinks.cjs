/**
 * Génère public/.well-known/assetlinks.json après la construction de l'APK.
 * Usage : node scripts/write-assetlinks.cjs <SHA256_FINGERPRINT> [autre empreinte...]
 *
 * Bubblewrap affiche l'empreinte SHA-256 de signature à la fin de `bubblewrap build`.
 * Sans ce fichier, la TWA s'ouvre avec la barre d'adresse et n'est pas reconnue
 * comme application native du site.
 */
const fs = require('fs');
const path = require('path');

const fingerprints = process.argv.slice(2).map((f) => f.replace(/:/g, '').trim()).filter(Boolean);
if (fingerprints.length === 0) {
  console.error('Usage: node scripts/write-assetlinks.cjs <SHA256_FINGERPRINT> [autre...]');
  process.exit(1);
}
const invalid = fingerprints.find((f) => !/^[A-Fa-f0-9]{64}$/.test(f));
if (invalid) {
  console.error(`Empreinte SHA-256 invalide (64 caractères hex attendus) : ${invalid}`);
  process.exit(1);
}

const target = path.join(__dirname, '..', 'public', '.well-known', 'assetlinks.json');
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, `${JSON.stringify([{
  relation: ['delegate_permission/common.handle_all_urls'],
  target: {
    namespace: 'android_app',
    package_name: 'cm.medisecours.app',
    sha256_cert_fingerprints: fingerprints.map((f) => f.toUpperCase()),
  },
}], null, 2)}\n`, 'utf8');
console.log(`✓ ${path.relative(process.cwd(), target)}`);
