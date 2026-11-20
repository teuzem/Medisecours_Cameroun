/**
 * Génère tous les assets PWA de MediSecours+ à partir d'un SVG maître.
 * Usage : node scripts/generate-pwa-assets.cjs
 *
 * Charte : navy profond #0C1A2C, mint #10B981, urgence #EF4444,
 * sable #F6F3EC. Symbole : croix médicale + cœur + ligne de pouls.
 */
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'public', 'icons');
fs.mkdirSync(OUT, { recursive: true });

const NAVY_DEEP = '#0A1729';
const NAVY = '#0C1A2C';
const MINT = '#10B981';
const MINT_LIGHT = '#34D399';
const RED = '#EF4444';

/** SVG de l'icône. `fullBleed` = fond navy sans coins arrondis (maskable iOS/Android). */
function iconSvg({ size = 512, fullBleed = false, monochrome = false, scale = 1 } = {}) {
  const c = size / 2;
  const bg = monochrome ? 'none' : `url(#bg)`;
  const mint = monochrome ? '#FFFFFF' : `url(#mint)`;
  const heart = monochrome ? '#FFFFFF' : '#FFFFFF';
  const red = monochrome ? '#FFFFFF' : RED;
  const radius = fullBleed ? 0 : size * 0.22;
  const s = scale;
  const rect = (x, y, w, h, r) => `<rect x="${c + (x - c) * s}" y="${c + (y - c) * s}" width="${w * s}" height="${h * s}" rx="${r * s}" fill="${mint}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${NAVY}"/><stop offset="1" stop-color="${NAVY_DEEP}"/>
    </linearGradient>
    <linearGradient id="mint" x1="0" y1="0" x2="0.8" y2="1">
      <stop offset="0" stop-color="${MINT_LIGHT}"/><stop offset="1" stop-color="${MINT}"/>
    </linearGradient>
  </defs>
  <rect width="${size}" height="${size}" rx="${radius}" fill="${bg}"/>
  ${fullBleed ? '' : `<rect x="${size * 0.03}" y="${size * 0.03}" width="${size * 0.94}" height="${size * 0.94}" rx="${radius * 0.9}" fill="none" stroke="${MINT}" stroke-opacity="0.25" stroke-width="${size * 0.004}"/>`}
  <g transform="translate(${c} ${c}) scale(${s}) translate(${-c} ${-c})">
    <path d="M256 380 C 256 380, 132 302, 132 222 C 132 178, 165 148, 205 148 C 230 148, 248 162, 256 182 C 264 162, 282 148, 307 148 C 347 148, 380 178, 380 222 C 380 302, 256 380, 256 380 Z"
      fill="none" stroke="${heart}" stroke-opacity="${monochrome ? 0.9 : 0.92}" stroke-width="18" stroke-linejoin="round"/>
    ${rect(224, 174, 64, 156, 14)}
    ${rect(174, 224, 164, 64, 14)}
    <path d="M156 300 H206 L226 276 L252 322 L278 284 L298 300 H356" fill="none" stroke="${monochrome ? NAVY : '#FFFFFF'}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="256" cy="256" r="12" fill="${red}"/>
  </g>
</svg>`;
}

/** SVG d'un screenshot promotionnel (install prompt Android). */
function screenshotSvg({ width, height, mobile }) {
  const pad = mobile ? 48 : 72;
  const card = (x, y, w, h, accent) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="18" fill="#FFFFFF" opacity="0.95"/><rect x="${x}" y="${y}" width="6" height="${h}" rx="3" fill="${accent}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${NAVY}"/><stop offset="1" stop-color="${NAVY_DEEP}"/></linearGradient></defs>
  <rect width="${width}" height="${height}" fill="url(#bg)"/>
  <g transform="translate(${pad} ${pad})">
    <rect width="${mobile ? 96 : 112}" height="${mobile ? 96 : 112}" rx="24" fill="#FFFFFF" opacity="0.08"/>
    <g transform="translate(${mobile ? 12 : 16} ${mobile ? 12 : 16}) scale(${mobile ? 0.15 : 0.16})">
      <path d="M256 380 C 256 380, 132 302, 132 222 C 132 178, 165 148, 205 148 C 230 148, 248 162, 256 182 C 264 162, 282 148, 307 148 C 347 148, 380 178, 380 222 C 380 302, 256 380, 256 380 Z" fill="none" stroke="#FFFFFF" stroke-width="18"/>
      <rect x="224" y="174" width="64" height="156" rx="14" fill="${MINT}"/><rect x="174" y="224" width="164" height="64" rx="14" fill="${MINT}"/>
    </g>
    <text x="${mobile ? 116 : 140}" y="${mobile ? 42 : 52}" fill="#FFFFFF" font-family="Arial, sans-serif" font-size="${mobile ? 30 : 40}" font-weight="700">MediSecours+</text>
    <text x="${mobile ? 116 : 140}" y="${mobile ? 76 : 92}" fill="${MINT_LIGHT}" font-family="Arial, sans-serif" font-size="${mobile ? 17 : 22}">Les premiers gestes qui sauvent</text>
  </g>
  <text x="${pad}" y="${mobile ? 210 : 240}" fill="#FFFFFF" font-family="Arial, sans-serif" font-size="${mobile ? 40 : 56}" font-weight="700">Urgence. Santé.</text>
  <text x="${pad}" y="${mobile ? 260 : 310}" fill="#FFFFFF" font-family="Arial, sans-serif" font-size="${mobile ? 40 : 56}" font-weight="700">Toujours avec vous.</text>
  <text x="${pad}" y="${mobile ? 310 : 366}" fill="#B8C6D6" font-family="Arial, sans-serif" font-size="${mobile ? 20 : 26}">SOS suivi · Dossier médical · Rappels santé</text>
  ${mobile
    ? card(pad, 370, width - pad * 2, 96, MINT) + card(pad, 490, width - pad * 2, 96, RED) + card(pad, 610, width - pad * 2, 96, '#3B82F6')
    : card(pad, 430, (width - pad * 3) / 2, 150, MINT) + card(pad * 2 + (width - pad * 3) / 2, 430, (width - pad * 3) / 2, 150, RED) + card(pad, 610, width - pad * 2, 120, '#3B82F6')}
</svg>`;
}

async function render(svg, name, size) {
  await sharp(Buffer.from(svg)).resize(size, size).png({ compressionLevel: 9, palette: true }).toFile(path.join(OUT, name));
  console.log('✓', name);
}

async function main() {
  await render(iconSvg({ size: 192 }), 'icon-192.png', 192);
  await render(iconSvg({ size: 512 }), 'icon-512.png', 512);
  await render(iconSvg({ size: 512, fullBleed: true, scale: 0.82 }), 'icon-maskable-512.png', 512);
  await render(iconSvg({ size: 512, monochrome: true, fullBleed: true, scale: 0.86 }), 'icon-monochrome-512.png', 512);
  await render(iconSvg({ size: 180, fullBleed: true, scale: 0.84 }), 'apple-touch-icon-180.png', 180);
  await render(iconSvg({ size: 64, fullBleed: true, scale: 0.86 }), 'favicon-64.png', 64);
  await render(iconSvg({ size: 32, fullBleed: true, scale: 0.88 }), 'favicon-32.png', 32);

  await sharp(Buffer.from(screenshotSvg({ width: 1280, height: 720, mobile: false }))).png().toFile(path.join(OUT, 'screenshot-desktop.png'));
  await sharp(Buffer.from(screenshotSvg({ width: 750, height: 1334, mobile: true }))).png().toFile(path.join(OUT, 'screenshot-mobile.png'));
  console.log('✓ screenshots');

  // Fichiers servis par Next.js (app/icon.svg, app/apple-icon.png)
  fs.writeFileSync(path.join(__dirname, '..', 'src', 'app', 'icon.svg'), iconSvg({ size: 512 }), 'utf8');
  await sharp(Buffer.from(iconSvg({ size: 180, fullBleed: true, scale: 0.84 }))).png().toFile(path.join(__dirname, '..', 'src', 'app', 'apple-icon.png'));
  console.log('✓ app/icon.svg + app/apple-icon.png');
}
main().catch((e) => { console.error(e); process.exit(1); });
