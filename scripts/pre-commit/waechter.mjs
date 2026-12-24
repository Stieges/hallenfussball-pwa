// Wächter-Tests (@TA-044): Tests, die Dateien direkt lesen oder Programme starten. Der Importbaum verbindet sie nicht mit
// dem, was sie prüfen; sie laufen deshalb bei jedem Commit mit.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

export const LISTE = 'scripts/pre-commit/waechter-tests.txt'

const LIEST = /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+)['"](?:node:)?(?:fs|fs\/promises|child_process)['"]/
const IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"](\.[^'"]*)['"]/g
const ENDUNGEN = ['', '.ts', '.tsx', '.mts', '.mjs', '.js', '.cjs', '.jsx', '/index.ts', '/index.tsx']

const istDatei = (p) => existsSync(p) && statSync(p).isFile()

// Je Datei einmal gelesen: fast alle Tests erreichen dieselben Module.
const gelesen = new Map()

function untersuche(datei) {
  let befund = gelesen.get(datei)
  if (!befund) {
    const text = readFileSync(datei, 'utf8')
    const ziele = [...text.matchAll(IMPORT)].map(([, ziel]) => {
      const basis = resolve(dirname(datei), ziel)
      return ENDUNGEN.map((e) => basis + e).find(istDatei)
    })
    befund = { liest: LIEST.test(text), ziele: ziele.filter((z) => z && /\.[cm]?[tj]sx?$/.test(z)) }
    gelesen.set(datei, befund)
  }
  return befund
}

/** Liest die Testdatei selbst, oder ein Modul, das sie über relative Importe erreicht, Dateien direkt? */
export function liestDateien(wurzel, test) {
  const offen = [resolve(wurzel, test)]
  const gesehen = new Set(offen)
  while (offen.length > 0) {
    const { liest, ziele } = untersuche(offen.pop())
    if (liest) return true
    for (const ziel of ziele) {
      if (!gesehen.has(ziel)) {
        gesehen.add(ziel)
        offen.push(ziel)
      }
    }
  }
  return false
}

export const leseListe = (wurzel) =>
  readFileSync(join(wurzel, LISTE), 'utf8').split('\n').map((z) => z.trim()).filter((z) => z && !z.startsWith('#'))

/** fehlt: liest Dateien und steht nicht auf der Liste. tot: steht auf der Liste und ist keine Testdatei (mehr). */
export const vergleicheListe = (liste, lesende, vorhanden) => ({
  fehlt: lesende.filter((t) => !liste.includes(t)),
  tot: liste.filter((t) => !vorhanden.includes(t)),
})
