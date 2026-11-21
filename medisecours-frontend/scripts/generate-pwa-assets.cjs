/*
 * Génère toutes les icônes et les splash screens de la PWA à partir d'un seul
 * dessin vectoriel : le caducée medical. Aucune image générée par IA, aucun
 * motif aléatoire. Une seule source, déclinée proprement pour chaque plateforme.
 */
const fs = require('node:fs')
const path = require('node:path')
const sharp = require('sharp')

const root = path.join(__dirname, '..')
const publicDir = path.join(root, 'public')
const iconsDir = path.join(publicDir, 'icons')
const splashDir = path.join(publicDir, 'splash')
const appDir = path.join(root, 'src', 'app')

for (const dir of [iconsDir, splashDir]) {
  fs.mkdirSync(dir, { recursive: true })
}

const source = fs.readFileSync(path.join(iconsDir, 'caduceus.svg'), 'utf8')
const caduceus = source
  .replace(/<svg[^>]*>/, '')
  .replace(/<\/svg>/, '')
  .trim()

/**
 * Remplacement sans cascade : on passe d'abord par des marqueurs uniques,
 * sinon la couleur primaire remplacée en blanc était à nouveau remplacée
 * par la couleur claire et le caducée devenait invisible sur fond navy.
 */
function mark(primary, dark, light, accent) {
  return caduceus
    .replace(/#1E7A93/g, '__MS_PRIMARY__')
    .replace(/#3085A2/g, '__MS_ACCENT__')
    .replace(/#102237/g, '__MS_DARK__')
    .replace(/#FFFFFF/g, '__MS_LIGHT__')
    .replace(/__MS_PRIMARY__/g, primary)
    .replace(/__MS_ACCENT__/g, accent || primary)
    .replace(/__MS_DARK__/g, dark)
    .replace(/__MS_LIGHT__/g, light)
}

/**
 * Le dessin source mesure 224 x 224. On le redimensionne pour occuper
 * `fill` du canvas, puis on le centre. Sans ce rapport, le caducée débordait
 * du viewBox et le favicon paraissait vide.
 */
function iconSvg({ size, background, primary, dark, light, accent = primary, fill = 0.72, radius = 0 }) {
  const inner = size * fill
  const scale = inner / 224
  const shift = (size - inner) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <rect width="${size}" height="${size}" rx="${radius}" fill="${background}"/>
    <g transform="translate(${shift} ${shift}) scale(${scale})">${mark(primary, dark, light, accent)}</g>
  </svg>`
}

async function png(svg, target) {
  await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(target)
}

async function ico(svg, target) {
  const buffer = await sharp(Buffer.from(svg)).png().toBuffer()
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(1, 4)
  const entry = Buffer.alloc(16)
  entry[0] = 32
  entry[1] = 32
  entry.writeUInt16LE(1, 4)
  entry.writeUInt16LE(32, 6)
  entry.writeUInt32LE(buffer.length, 8)
  entry.writeUInt32LE(22, 12)
  fs.writeFileSync(target, Buffer.concat([header, entry, buffer]))
}

async function main() {
  // Icônes d'application. Le caducée occupe 72 % du canvas, bien centré.
  await png(iconSvg({ size: 192, background: '#102237', primary: '#6EE7B7', dark: '#FFFFFF', light: '#102237', fill: 0.72, radius: 32 }), path.join(iconsDir, 'icon-192.png'))
  await png(iconSvg({ size: 512, background: '#102237', primary: '#6EE7B7', dark: '#FFFFFF', light: '#102237', fill: 0.72, radius: 84 }), path.join(iconsDir, 'icon-512.png'))
  await png(iconSvg({ size: 512, background: '#102237', primary: '#6EE7B7', dark: '#FFFFFF', light: '#102237', fill: 0.6 }), path.join(iconsDir, 'icon-maskable-512.png'))
  await png(iconSvg({ size: 512, background: '#FFFFFF', primary: '#102237', dark: '#102237', light: '#FFFFFF', fill: 0.72 }), path.join(iconsDir, 'icon-monochrome-512.png'))
  await png(iconSvg({ size: 180, background: '#102237', primary: '#6EE7B7', dark: '#FFFFFF', light: '#102237', fill: 0.72, radius: 28 }), path.join(iconsDir, 'apple-touch-icon-180.png'))
  await png(iconSvg({ size: 64, background: '#102237', primary: '#FFFFFF', dark: '#FFFFFF', light: '#102237', fill: 0.84, radius: 10 }), path.join(iconsDir, 'favicon-64.png'))
  const small = iconSvg({ size: 32, background: '#102237', primary: '#FFFFFF', dark: '#FFFFFF', light: '#102237', fill: 0.92, radius: 5 })
  await png(small, path.join(iconsDir, 'favicon-32.png'))
  await ico(small, path.join(appDir, 'favicon.ico'))
  await png(iconSvg({ size: 512, background: '#102237', primary: '#6EE7B7', dark: '#FFFFFF', light: '#102237', fill: 0.72, radius: 84 }), path.join(appDir, 'apple-icon.png'))
  fs.writeFileSync(path.join(appDir, 'icon.svg'), iconSvg({ size: 512, background: '#102237', primary: '#6EE7B7', dark: '#FFFFFF', light: '#102237', fill: 0.72, radius: 84 }))

  // Splash screens : fond sobre, caducée centré, aucun texte, aucun motif.
  const screens = [
    ['iphone-1170x2532', 1170, 2532],
    ['iphone-1179x2556', 1179, 2556],
    ['iphone-1290x2796', 1290, 2796],
    ['iphone-1284x2778', 1284, 2778],
    ['iphone-1125x2436', 1125, 2436],
    ['iphone-828x1792', 828, 1792],
    ['iphone-750x1334', 750, 1334],
    ['ipad-1536x2048', 1536, 2048],
    ['ipad-1668x2388', 1668, 2388],
    ['ipad-2048x2732', 2048, 2732],
  ]

  for (const [name, width, height] of screens) {
    const markSize = Math.round(Math.min(width, height) * 0.32)
    const x = Math.round((width - markSize) / 2)
    const y = Math.round((height - markSize) / 2)
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <defs>
        <radialGradient id="bg" cx="50%" cy="42%" r="72%">
          <stop offset="0%" stop-color="#163A55"/>
          <stop offset="58%" stop-color="#102237"/>
          <stop offset="100%" stop-color="#0B1929"/>
        </radialGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#bg)"/>
      <circle cx="${Math.round(width / 2)}" cy="${Math.round(height / 2)}" r="${Math.round(Math.min(width, height) * 0.34)}" fill="#3085A2" opacity="0.1"/>
      <g transform="translate(${x} ${y}) scale(${markSize / 224})">${mark('#6EE7B7', '#FFFFFF', '#102237', '#6EE7B7')}</g>
    </svg>`
    await png(svg, path.join(splashDir, `${name}.png`))
  }

  console.log('Assets PWA générés : icônes, favicon et 10 splash screens.')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
