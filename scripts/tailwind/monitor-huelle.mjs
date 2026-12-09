// Hülle des Monitors (@GS-011, Plan Schritt 5a, E-3, E-9, E-11): die Dateien, die eine Monitor-Seite über ihre Importe erreicht.
//
// Die Monitor-Seiten (/display/…) laufen auf dem Hallen-PC mit Chrome 109. Jeder geteilte Baustein, den der Monitor erreicht, darf deshalb nur Klassen
// tragen, deren Ausgabe Chrome 109 kann. Die Paketprüfung (check-css-bundle) schützt das ganze Stilpaket; die Hülle ist die frühe, dateigenaue Meldung.
//
// Nicht in der Hülle (ehrlicher Rest): `main.tsx` und die statisch geladene Hülle von `App.tsx` (Anbieter, Statusleisten, Update-Hinweis) laufen auf
// `/display/…` mit, liegen aber nicht in den Monitor-Ordnern. Den Start auf `App.tsx` zu legen ließe fast den ganzen Arbeitsplatz in die Hülle
// fallen. Gedeckt ist der Rest über E-9 (Paketprüfung über das ganze Stilpaket) und E-11 (Laufzeit-Funktionen über ganz `src`, checkCssBundle.test.ts).
//
// Startpunkt sind ausdrücklich die Monitor-Ordner (der Einstieg selbst ist ein dynamischer Import in App.tsx). Von dort folgt ein Text-Scan allen
// statischen Importen (`import … from`, `export … from`, `import 'x'`) und allen dynamischen Importen mit Zeichenkette (`import('x')`), transitiv.
//   - Pfad-Aliasse `@/…` zeigen auf `src/…` (heute nirgends benutzt, Absicherung).
//   - Sammeldateien (Barrel: nur `export … from` und `import`): aufgelöst werden nur die tatsächlich importierten Namen; ist ein Name nicht
//     sicher zuzuordnen, gilt konservativ die ganze Sammeldatei (Vermerk in `konservativ`).
//   - `import type`/`export type` erzeugen keinen Programmtext und zählen nicht.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { compile } from '@tailwindcss/node'
import { transform } from 'lightningcss'
import { SPERRLISTE, findeImCss, findeNeueFunktionen } from '../check-css-bundle.mjs'
import { findeKlassenAusdruecke, modulImporte, zerlegeAusdruck } from './waechter-scan.mjs'

export const HUELLE_START = ['src/features/monitor-display', 'src/components/monitor']
const ENDUNGEN = ['.ts', '.tsx', '.js', '.mjs']
const CHROME_109 = 109 << 16

const ohneKommentare = (text) => text.replace(/\/\*[\s\S]*?\*\/|(^|[^:\\'"`])\/\/[^\n]*/g, (m, davor) => (m.startsWith('/*') ? '' : davor ?? ''))

const istTestDatei = (pfad) => /(?:^|\/)__tests__\//.test(pfad) || /\.(?:test|spec)\.[jt]sx?$/.test(pfad)

function istDatei(pfad) {
  try { return statSync(pfad).isFile() } catch { return false }
}

/** Löst einen Importpfad auf eine Programmdatei auf (Endungen, Ordner mit index); `null` für Pakete und Nicht-Programmdateien (css, json, svg …). */
export function loeseAuf(wurzel, vonDatei, spezifizierer) {
  let basis
  if (spezifizierer.startsWith('@/')) basis = resolve(wurzel, 'src', spezifizierer.slice(2))
  else if (spezifizierer.startsWith('.')) basis = resolve(dirname(resolve(wurzel, vonDatei)), spezifizierer)
  else return null
  const kandidaten = [basis, ...ENDUNGEN.map((e) => basis + e), ...ENDUNGEN.map((e) => join(basis, `index${e}`))]
  const treffer = kandidaten.find((k) => istDatei(k) && ENDUNGEN.some((e) => k.endsWith(e)))
  return treffer ? relative(wurzel, treffer).replace(/\\/g, '/') : null
}

/** Namen aus dem Klammerteil `{ a, b as c, type D }` (Name vor `as`); `type`-Namen entfallen. */
function namenAusKlammer(inhalt) {
  return inhalt.split(',').map((s) => s.trim()).filter((s) => s !== '' && !/^type\s/.test(s)).map((s) => s.split(/\s+as\s+/)[0].trim())
}

/**
 * Zerlegt den Text einer Datei in Importe: [{ von, namen: string[] | '*' }] (`'*'` = alles, etwa `import * as x`, Nebenwirkungs-Import, `export *`, dynamischer Import).
 * Reine Typ-Importe fehlen. Für Re-Exporte gilt zusätzlich `exportiert` (Namen, unter denen die Sammeldatei sie weitergibt).
 */
export function liesImporte(text) {
  const t = ohneKommentare(text)
  const importe = []
  for (const m of t.matchAll(/\bimport\s+(type\s+)?([^'";]*?)\s*from\s*['"]([^'"]+)['"]/g)) {
    if (m[1]) continue
    const klausel = m[2]
    if (/\*\s*as\s/.test(klausel)) { importe.push({ von: m[3], namen: '*' }); continue }
    const namen = []
    const standard = /^([A-Za-z_$][\w$]*)\s*(?:,|$)/.exec(klausel)
    if (standard) namen.push('default')
    const klammer = /\{([^}]*)\}/.exec(klausel)
    if (klammer) namen.push(...namenAusKlammer(klammer[1]))
    importe.push({ von: m[3], namen })
  }
  for (const m of t.matchAll(/\bimport\s*['"]([^'"]+)['"]/g)) importe.push({ von: m[1], namen: '*' })
  for (const m of t.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) importe.push({ von: m[1], namen: '*', dynamisch: true })
  const reexporte = []
  for (const m of t.matchAll(/\bexport\s+(type\s+)?(\*(?:\s+as\s+[\w$]+)?|\{[^}]*\})\s*from\s*['"]([^'"]+)['"]/g)) {
    if (m[1]) continue
    if (m[2].startsWith('*')) { reexporte.push({ von: m[3], stern: true, namen: [] }); continue }
    const paare = m[2].slice(1, -1).split(',').map((s) => s.trim()).filter((s) => s !== '' && !/^type\s/.test(s))
      .map((s) => { const [innen, aussen] = s.split(/\s+as\s+/).map((x) => x.trim()); return { innen, aussen: aussen ?? innen } })
    reexporte.push({ von: m[3], stern: false, paare })
  }
  return { importe, reexporte }
}

/** Eine Sammeldatei besteht nur aus Importen und `export … from`. */
export function istSammeldatei(text) {
  const rest = ohneKommentare(text)
    .replace(/\bexport\s+(?:type\s+)?(?:\*(?:\s+as\s+[\w$]+)?|\{[^}]*\})\s*from\s*['"][^'"]+['"]\s*;?/g, '')
    .replace(/\bimport\s+(?:type\s+)?[^'";]*?from\s*['"][^'"]+['"]\s*;?/g, '')
    .replace(/\bimport\s*['"][^'"]+['"]\s*;?/g, '')
  return rest.trim() === '' && /\bexport\s/.test(text)
}

/**
 * Sammelt die Hülle. `start` = Ordner (relativ zur Wurzel). Ergebnis: { dateien: string[] sortiert, konservativ: [{ datei, grund }] }.
 * Testdateien (`__tests__`, `*.test.*`) gehören nicht dazu.
 */
export function sammleHuelle(wurzel, start = HUELLE_START) {
  const verlangt = new Map() // datei -> Set der verlangten Namen oder '*'
  const konservativ = []
  const arbeit = []
  const verlange = (datei, namen) => {
    if (istTestDatei(datei)) return
    const alt = verlangt.get(datei)
    if (alt === '*') return
    if (namen === '*') { verlangt.set(datei, '*'); arbeit.push(datei); return }
    const neu = alt ?? new Set()
    const vorher = neu.size
    for (const n of namen) neu.add(n)
    verlangt.set(datei, neu)
    if (alt === undefined || neu.size > vorher) arbeit.push(datei)
  }
  const lauf = (ordner) => {
    if (!existsSync(ordner)) return
    for (const e of readdirSync(ordner, { withFileTypes: true })) {
      const pfad = join(ordner, e.name)
      if (e.isDirectory()) lauf(pfad)
      else if (ENDUNGEN.some((x) => e.name.endsWith(x))) verlange(relative(wurzel, pfad).replace(/\\/g, '/'), '*')
    }
  }
  for (const s of start) lauf(resolve(wurzel, s))

  while (arbeit.length > 0) {
    const datei = arbeit.pop()
    const namen = verlangt.get(datei)
    const text = readFileSync(resolve(wurzel, datei), 'utf8')
    const { importe, reexporte } = liesImporte(text)
    const sammel = istSammeldatei(text)
    if (!sammel || namen === '*') {
      // gewöhnliche Datei (oder Sammeldatei, die ganz gebraucht wird): alle Importe und alle Re-Exporte folgen
      for (const i of importe) { const ziel = loeseAuf(wurzel, datei, i.von); if (ziel) verlange(ziel, i.namen) }
      for (const r of reexporte) { const ziel = loeseAuf(wurzel, datei, r.von); if (ziel) verlange(ziel, '*') }
      continue
    }
    // Sammeldatei mit benannten Importen: nur die tatsächlich verlangten Namen; eigene Nebenwirkungs-Importe (`import './init'`) laufen immer mit
    for (const i of importe) { if (i.namen === '*') { const ziel = loeseAuf(wurzel, datei, i.von); if (ziel) verlange(ziel, '*') } }
    for (const n of namen) {
      const direkt = reexporte.filter((r) => !r.stern && r.paare.some((p) => p.aussen === n))
      for (const r of direkt) {
        const ziel = loeseAuf(wurzel, datei, r.von)
        if (ziel) verlange(ziel, r.paare.filter((p) => p.aussen === n).map((p) => p.innen))
      }
      if (direkt.length > 0) continue
      const sterne = reexporte.filter((r) => r.stern)
      const passend = sterne.filter((r) => { const ziel = loeseAuf(wurzel, datei, r.von); return ziel && exportiertName(wurzel, ziel, n) })
      if (passend.length > 0) { for (const r of passend) verlange(loeseAuf(wurzel, datei, r.von), [n]); continue }
      // nicht sicher zuzuordnen: ganze Sammeldatei
      konservativ.push({ datei, grund: `Name „${n}“ nicht aufzulösen, ganze Sammeldatei` })
      for (const r of reexporte) { const ziel = loeseAuf(wurzel, datei, r.von); if (ziel) verlange(ziel, '*') }
    }
  }
  return { dateien: [...verlangt.keys()].sort(), konservativ }
}

/** Gibt die Datei den Namen aus (`export const|function|class|… name`, `export { name }`, `export default` für `default`)? */
function exportiertName(wurzel, datei, name) {
  const text = ohneKommentare(readFileSync(resolve(wurzel, datei), 'utf8'))
  if (name === 'default') return /\bexport\s+default\b/.test(text)
  const maskiert = name.replace(/[$.*+?^${}()|[\]\\]/g, '\\$&')
  if (new RegExp(`\\bexport\\s+(?:declare\\s+)?(?:async\\s+)?(?:const|let|var|function\\*?|class|enum)\\s+${maskiert}(?![\\w$])`).test(text)) return true
  for (const m of text.matchAll(/\bexport\s+\{([^}]*)\}/g)) if (m[1].split(',').some((s) => s.trim().split(/\s+as\s+/).pop().trim() === name)) return true
  return false
}

/** Klassen-Token aller `.tsx`-Dateien der Hülle: [{ datei, zeile, klasse }] (Scan wie der Wächter: `className` und Konstanten mit Suffix `Klassen`, E-10). */
export function klassenDerHuelle(wurzel, dateien) {
  const liste = []
  for (const datei of dateien.filter((d) => d.endsWith('.tsx'))) {
    const text = readFileSync(resolve(wurzel, datei), 'utf8')
    const modulNamen = new Set(modulImporte(text).keys())
    for (const a of findeKlassenAusdruecke(text)) {
      for (const klasse of new Set(zerlegeAusdruck(a.ausdruck, modulNamen).tokens)) liste.push({ datei, zeile: a.zeile, klasse })
    }
  }
  return liste
}

/** Zählt die Treffer der Sperrliste je Merkmal in einem CSS-Text. */
function zaehleSperrmerkmale(css) {
  const z = {}
  for (const m of SPERRLISTE) { const n = findeImCss(css, m).length; if (n > 0) z[m.id] = n }
  return z
}

/**
 * Übersetzt Klassen mit Tailwind (echte Eintrittsdatei) und dem Bauziel Chrome 109 und meldet die Merkmale der Sperrliste, die eine Klasse **zusätzlich**
 * zur leeren Ausgabe erzeugt (die benannte Merkmalsabfrage im Rückfall `@layer properties` steht schon in der leeren Ausgabe). Rückgabe: { [klasse]: string[] }.
 */
export async function sperrmerkmaleDerKlassen(wurzel, klassen) {
  const eintritt = resolve(wurzel, 'src/styles/tailwind.css')
  const quelle = readFileSync(eintritt, 'utf8')
  const uebersetze = async (kandidaten) => {
    const k = await compile(quelle, { base: dirname(eintritt), onDependency: () => undefined })
    const roh = k.build(kandidaten)
    return transform({ filename: 'huelle.css', code: Buffer.from(roh), targets: { chrome: CHROME_109 } }).code.toString()
  }
  const leer = zaehleSperrmerkmale(await uebersetze([]))
  const mehr = (z) => Object.keys(z).filter((id) => z[id] > (leer[id] ?? 0))
  const befunde = {}
  const alle = [...new Set(klassen)]
  if (alle.length === 0 || mehr(zaehleSperrmerkmale(await uebersetze(alle))).length === 0) return befunde
  for (const klasse of alle) {
    const ids = mehr(zaehleSperrmerkmale(await uebersetze([klasse])))
    if (ids.length > 0) befunde[klasse] = ids
  }
  return befunde
}

/**
 * Befunde der Hülle: Klassen mit Sperrmerkmal, neuere Laufzeit-Funktionen (E-11). Je Befund { datei, zeile, was, grund }.
 * `tailwindWurzel` = Wurzel mit der echten Eintrittsdatei (Tests mit Fixture-Baum geben die echte Wurzel an).
 */
export async function pruefeHuelle(wurzel, { start = HUELLE_START, tailwindWurzel = wurzel } = {}) {
  const { dateien, konservativ } = sammleHuelle(wurzel, start)
  const befunde = []
  const klassen = klassenDerHuelle(wurzel, dateien)
  const treffer = await sperrmerkmaleDerKlassen(tailwindWurzel, klassen.map((k) => k.klasse))
  for (const k of klassen) if (treffer[k.klasse]) befunde.push({ datei: k.datei, zeile: k.zeile, was: k.klasse, grund: `erzeugt Technik der Chrome-109-Sperrliste: ${treffer[k.klasse].join(', ')}` })
  for (const datei of dateien) {
    const text = readFileSync(resolve(wurzel, datei), 'utf8')
    for (const f of findeNeueFunktionen(text)) {
      befunde.push({ datei, zeile: text.slice(0, f.index).split('\n').length, was: f.funktion, grund: `neuere Laufzeit-Funktion (${f.ab}), Chrome 109 kennt sie nicht (E-11)` })
    }
  }
  return { dateien, konservativ, befunde }
}
