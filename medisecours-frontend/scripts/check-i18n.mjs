// Vérifie la couverture i18n FR/EN du frontend.
//
// 1. Clés littérales t('...') utilisées dans le code → présentes dans FR et EN
//    (les variantes de pluriel _one/_other comptent comme équivalentes).
// 2. Parité stricte FR ↔ EN sur les feuilles aplaties (orphelines signalées).
// 3. Clés de variantes retournées par t(..., { returnObjects: true }) ignorées
//    volontairement : ce sont des feuilles absentes des deux langues par design.
//
// Usage : node scripts/check-i18n.mjs  (code de sortie 1 si écarts)
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, extname, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SRC = join(ROOT, 'src')
const LOCALES = join(SRC, 'i18n', 'locales')

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const NAMESPACE_FILES = ['admin', 'medecin', 'patient', 'personnel', 'visitor', 'hospitalisations', 'teleconsultation', 'visitingHours', 'accreditations', 'verification', 'personnelVerification', 'sosOperations', 'consultationFlow', 'messaging']

const flatten = (obj, prefix = '', out = {}) => {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, key, out)
    else out[key] = v
  }
  return out
}

const fr = {}
const en = {}
Object.assign(fr, flatten(readJson(join(LOCALES, 'fr.json'))))
Object.assign(en, flatten(readJson(join(LOCALES, 'en.json'))))
for (const ns of NAMESPACE_FILES) {
  Object.assign(fr, flatten(readJson(join(LOCALES, 'fr', `${ns}.json`))))
  Object.assign(en, flatten(readJson(join(LOCALES, 'en', `${ns}.json`))))
}
for (const [k, v] of Object.entries(fr)) {
  if (k.startsWith('visitor.etablissement.')) fr[k.replace('visitor.etablissement.', 'etablissement.')] = v
}
for (const [k, v] of Object.entries(en)) {
  if (k.startsWith('visitor.etablissement.')) en[k.replace('visitor.etablissement.', 'etablissement.')] = v
}

const sourceFiles = []
const walk = (dir) => {
  for (const entry of readdirSync(dir)) {
    if (['node_modules', '.next', '.git'].includes(entry)) continue
    const full = join(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) walk(full)
    else if (['.ts', '.tsx', '.js', '.jsx'].includes(extname(entry))) sourceFiles.push(full)
  }
}
walk(SRC)

const KEY_RE = /\bt\(\s*['"`]([A-Za-z0-9_.-]+)['"`]/g
const used = new Set()
for (const f of sourceFiles) {
  const content = readFileSync(f, 'utf8')
  for (const m of content.matchAll(KEY_RE)) used.add(m[1])
}

const PLURAL = ['_zero', '_one', '_two', '_few', '_many', '_other', '_untranslated']
const hasKey = (dict, key) => {
  if (key in dict) return true
  if (PLURAL.some((suffix) => `${key}${suffix}` in dict)) return true
  // `returnObjects: true` : la clé désigne un objet (pas une feuille),
  // satisfait si au moins une feuille de la clé existe sous ce chemin.
  const prefix = `${key}.`
  return Object.keys(dict).some((k) => k.startsWith(prefix))
}

const missingFr = [...used].filter((k) => !hasKey(fr, k)).sort()
const missingEn = [...used].filter((k) => !hasKey(en, k)).sort()
const onlyFr = Object.keys(fr).filter((k) => !(k in en)).sort()
const onlyEn = Object.keys(en).filter((k) => !(k in fr)).sort()

const report =
  `Fichiers scannés : ${sourceFiles.length}\n` +
  `Clés utilisées  : ${used.size}\n` +
  `Feuilles FR     : ${Object.keys(fr).length} · EN : ${Object.keys(en).length}\n` +
  `\nManquantes en FR (${missingFr.length})\n${missingFr.map((k) => '  ' + k).join('\n')}` +
  `\n\nManquantes en EN (${missingEn.length})\n${missingEn.map((k) => '  ' + k).join('\n')}` +
  `\n\nFeuilles FR sans équivalent EN (${onlyFr.length})\n${onlyFr.map((k) => '  ' + k).join('\n')}` +
  `\n\nFeuilles EN sans équivalent FR (${onlyEn.length})\n${onlyEn.map((k) => '  ' + k).join('\n')}`

console.log(report)
if (missingFr.length || missingEn.length || onlyFr.length || onlyEn.length) {
  process.exit(1)
}
console.log('\ni18n OK - couverture complète FR/EN.')
