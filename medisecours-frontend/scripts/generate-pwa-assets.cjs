/**
 * Génère les icônes PWA de MediSecours+.
 *
 * Le symbole est l'icône `heart-pulse` de Lucide, copiée telle quelle depuis
 * lucide-react (licence ISC). Aucun dessin généré, aucun dégradé, aucun motif.
 * Source : node_modules/lucide-react/dist/esm/icons/heart-pulse.mjs
 *
 * Usage : node scripts/generate-pwa-assets.cjs
 */
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'public', 'icons');
fs.mkdirSync(OUT, { recursive: true });

const NAVY = '#102237';
const WHITE = '#FFFFFF';
const MINT = '#10B981';

// Tracés officiels Lucide heart-pulse, 24x24, tels qu'ils sont livrés.
const HEART = 'M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5';
const PULSE = 'M3.22 13H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27';

function iconSvg({ size = 512, fullBleed = false, monochrome = false, scale = 1 } = {}) {
  const radius = fullBleed ? 0 : Math.round(size * 0.22);
  const background = monochrome ? '' : `<rect width="${size}" height="${size}" rx="${radius}" fill="${NAVY}"/>`;
  const glyph = Math.round(size * (fullBleed ? 0.52 : 0.6) * scale);
  const x = Math.round((size - glyph) / 2);
  const y = x;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  ${background}
  <svg x="${x}" y="${y}" width="${glyph}" height="${glyph}" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="${HEART}" stroke="${WHITE}" stroke-width="1.7"/>
    <path d="${PULSE}" stroke="${monochrome ? WHITE : MINT}" stroke-width="1.9"/>
  </svg>
</svg>`;
}

async function png(svg, name, size) {
  await sharp(Buffer.from(svg)).resize(size, size).png({ compressionLevel: 9 }).toFile(path.join(OUT, name));
  console.log('✓', name);
}

/** ICO avec image PNG intégrée, lisible par Chrome, Edge, Safari et Firefox. */
function wrapIco(pngBuffer, size) {
  const header = Buffer.alloc(22);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  header.writeUInt8(size, 6);
  header.writeUInt8(size, 7);
  header.writeUInt8(0, 8);
  header.writeUInt8(0, 9);
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(pngBuffer.length, 14);
  header.writeUInt32LE(22, 18);
  return Buffer.concat([header, pngBuffer]);
}

async function main() {
  await png(iconSvg({ size: 192 }), 'icon-192.png', 192);
  await png(iconSvg({ size: 512 }), 'icon-512.png', 512);
  await png(iconSvg({ size: 512, fullBleed: true, scale: 0.86 }), 'icon-maskable-512.png', 512);
  await png(iconSvg({ size: 512, monochrome: true, fullBleed: true, scale: 1 }), 'icon-monochrome-512.png', 512);
  await png(iconSvg({ size: 180, fullBleed: true, scale: 0.9 }), 'apple-touch-icon-180.png', 180);
  await png(iconSvg({ size: 64, fullBleed: true, scale: 0.92 }), 'favicon-64.png', 64);
  await png(iconSvg({ size: 32, fullBleed: true, scale: 0.94 }), 'favicon-32.png', 32);

  const faviconPng = await sharp(Buffer.from(iconSvg({ size: 32, fullBleed: true, scale: 0.94 }))).png().toBuffer();
  fs.writeFileSync(path.join(__dirname, '..', 'src', 'app', 'favicon.ico'), wrapIco(faviconPng, 32));
  console.log('✓ src/app/favicon.ico');

  fs.writeFileSync(path.join(__dirname, '..', 'src', 'app', 'icon.svg'), iconSvg({ size: 512 }), 'utf8');
  await sharp(Buffer.from(iconSvg({ size: 180, fullBleed: true, scale: 0.9 }))).png().toFile(path.join(__dirname, '..', 'src', 'app', 'apple-icon.png'));
  console.log('✓ src/app/icon.svg + src/app/apple-icon.png');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
