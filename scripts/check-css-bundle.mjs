#!/usr/bin/env node
// Paketprüfung "Stilpaket bleibt Chrome-109-sicher" (@GS-010, Plan E-9).
// Aufruf: node scripts/check-css-bundle.mjs <distDir> [--baseline-schreiben]
//
// Die Monitor-Seiten (/display/...) laufen auf dem Hallen-PC mit Chrome 109. Darum darf das gesamte
// ausgelieferte CSS keine Technik der Sperrliste enthalten (Versionen: Abgleich mit mdn/browser-compat-data
// vom 04.12.2026). Die Prüfung ist bewusst streng: Ein Treffer zählt auch dann, wenn Tailwind einen
// @supports-Rückfall mitliefert.
//
// 1. Alle dist/assets/*.css: jeder Treffer der Sperrliste scheitert mit Datei und Fundstelle,
//    ausgenommen die benannten Bestands-Ausnahmen (grenzen.ausnahmen, jede mit Grund und `wert`, wächst nie ohne Review;
//    eine Ausnahme ohne `wert` gilt nicht, sonst würde sie jedes Vorkommen des Merkmals freigeben).
// 2. Zählwächter (Review 3, M6): CSS, das als Text in Programmdateien steht, landet im JS-Chunk. Je JS-Chunk
//    wird die Zahl der Sperrmerkmale gezählt und mit der eingecheckten Baseline verglichen; die Zahl darf nicht steigen.
//
// Exit 0 sauber · 1 Verstoß · 2 Aufruf falsch.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HIER = dirname(fileURLToPath(import.meta.url))
export const GRENZEN_DATEI = join(HIER, 'css-bundle-grenzen.json')

/**
 * Die Sperrliste. Jede Zeile: Name, Muster, Begründung (erste Chrome-Version laut Browser-Daten).
 * `:has(` und `@container` stehen bewusst nicht darin (Chrome 105, am Hallen-PC gemessen, Plan E-9).
 * `nurCss`: Das Merkmal ist in JS-Text nicht sinnvoll zählbar (`&` kommt als `&&` vor).
 */
export const SPERRLISTE = [
  { id: 'color-mix', muster: /color-mix\(/g, grund: 'Mischfarben, Deckkraft-Kurzschreibung bei Tailwind (Chrome 111)' },
  { id: 'oklch-oklab-lab-lch', muster: /\b(?:oklch|oklab|lab|lch)\(/g, grund: 'neue Farbräume (Chrome 111)' },
  { id: 'relative-farbsyntax', muster: /(?:rgb|hsl|hwb|lab|lch|oklab|oklch|color)\(\s*from\s/g, grund: 'berechnete Farbe, relative Farbsyntax (Chrome 119, 122 oder 125 je Funktion)' },
  { id: 'verlauf-farbraum', muster: /[\s(,]in\s+(?:oklab|oklch)\b/g, grund: 'Verlauf mit Farbraum (Chrome 111)' },
  { id: 'light-dark', muster: /light-dark\(/g, grund: 'Themenfunktion light-dark() (Chrome 123)' },
  { id: 'scope', muster: /@scope\b/g, grund: 'Geltungsbereich @scope (Chrome 118)' },
  { id: 'verschachtelung', muster: null, nurCss: true, grund: 'verschachtelte Regeln mit & (Chrome 112 teilweise, 120 voll)' },
  { id: 'field-sizing', muster: /\bfield-sizing\s*:/g, grund: 'Eingabefeld-Größe (Chrome 123)' },
  { id: 'starting-style', muster: /@starting-style\b/g, grund: 'Startzustand für Übergänge (Chrome 117)' },
  { id: 'text-wrap', muster: /\btext-wrap(?:-mode|-style)?\s*:/g, grund: 'Zeilenumbruch-Steuerung text-wrap (Chrome 114)' },
  { id: 'transition-behavior', muster: /\btransition-behavior\s*:|allow-discrete/g, grund: 'transition-behavior / allow-discrete (Chrome 117)' },
  { id: 'user-valid', muster: /:user-(?:valid|invalid)\b/g, grund: ':user-valid und :user-invalid (Chrome 119)' },
  { id: 'scripting-none', muster: /\(\s*scripting\s*:\s*none\s*\)/g, grund: 'Medienabfrage scripting: none (Chrome 120)' },
]

/** Neuere Laufzeit-Funktionen (E-11): build.target übersetzt nur Syntax, ergänzt aber keine Funktionen. */
export const NEUE_FUNKTIONEN = [
  { id: 'toSorted', muster: /\.toSorted\(/g, ab: 'Chrome 110' },
  { id: 'toReversed', muster: /\.toReversed\(/g, ab: 'Chrome 110' },
  { id: 'toSpliced', muster: /\.toSpliced\(/g, ab: 'Chrome 110' },
  { id: 'Object.groupBy', muster: /Object\.groupBy\(/g, ab: 'Chrome 117' },
  { id: 'Map.groupBy', muster: /Map\.groupBy\(/g, ab: 'Chrome 117' },
  { id: 'Promise.withResolvers', muster: /Promise\.withResolvers\(/g, ab: 'Chrome 119' },
]

/** Entfernt Kommentare und Zeichenketten, damit `&` und Wörter darin nicht als CSS-Technik zählen. */
export function ohneKommentareUndTexte(css) {
  // In einem Durchgang, damit "/*" in einer Zeichenkette keinen Kommentar beginnt und Anführungszeichen im Kommentar nichts ändern.
  return css.replace(/\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, (m) => (m.startsWith('/*') ? '' : m[0] === '"' ? '""' : "''"))
}

function zeileUndSpalte(text, index) {
  const davor = text.slice(0, index)
  const zeile = davor.split('\n').length
  return { zeile, spalte: index - davor.lastIndexOf('\n') }
}

function ausschnitt(text, index) {
  return text.slice(Math.max(0, index - 30), index + 50).replace(/\s+/g, ' ')
}

/**
 * Sucht ein Merkmal im CSS-Text. Gibt Treffer mit Fundstelle zurück.
 * Verschachtelung: ein `&` außerhalb von Kommentaren und Zeichenketten.
 */
export function findeImCss(css, merkmal) {
  const text = ohneKommentareUndTexte(css)
  const treffer = []
  const muster = merkmal.id === 'verschachtelung' ? /&/g : new RegExp(merkmal.muster.source, 'g')
  for (const m of text.matchAll(muster)) {
    treffer.push({ merkmal: merkmal.id, ...zeileUndSpalte(text, m.index), auszug: ausschnitt(text, m.index) })
  }
  if (merkmal.id === 'verschachtelung') {
    for (const index of atRegelnImRegelblock(text)) treffer.push({ merkmal: merkmal.id, ...zeileUndSpalte(text, index), auszug: ausschnitt(text, index) })
    treffer.sort((a, b) => a.zeile - b.zeile || a.spalte - b.spalte)
  }
  return treffer
}

/**
 * Fundstellen von At-Regeln (`@media`, `@supports`, `@container`, `@layer`, `@scope`, `@starting-style`) innerhalb eines Regelblocks: Verschachtelung
 * ohne `&` (zum Beispiel `.a{color:red;@media (min-width:1px){color:blue}}`, Chrome 112). Ein At-Block darf nur auf oberster Ebene oder in einem anderen At-Block stehen.
 */
export function atRegelnImRegelblock(text) {
  const funde = []
  const stapel = [] // je offenem Block: 'regel' oder 'at'
  let start = 0 // Beginn des Kopfes (Selektor oder At-Regel) des nächsten Blocks
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '{') {
      const kopf = text.slice(start, i).trimStart()
      const istAt = kopf.startsWith('@')
      if (istAt && stapel[stapel.length - 1] === 'regel' && /^@(media|supports|container|layer|scope|starting-style)\b/.test(kopf)) {
        funde.push(start + (i - start - kopf.length))
      }
      stapel.push(istAt ? 'at' : 'regel')
      start = i + 1
    } else if (c === '}') {
      stapel.pop()
      start = i + 1
    } else if (c === ';') {
      start = i + 1
    }
  }
  return funde
}

/** Findet neuere Laufzeit-Funktionen (E-11) im Quelltext; Treffer je Funktion. */
export function findeNeueFunktionen(text) {
  return NEUE_FUNKTIONEN.flatMap((f) => [...text.matchAll(new RegExp(f.muster.source, 'g'))].map((m) => ({ funktion: f.id, ab: f.ab, index: m.index })))
}

/** Zählt Sperrmerkmale in JS-Text (ohne Verschachtelung) je Merkmal. */
export function zaehleImJs(js) {
  const zaehler = {}
  for (const m of SPERRLISTE) {
    if (m.nurCss) continue
    const n = [...js.matchAll(new RegExp(m.muster.source, 'g'))].length
    if (n > 0) zaehler[m.id] = n
  }
  return zaehler
}

/** Chunk-Name ohne Hash: `index-DkZ3x9.js` -> `index`. */
export function chunkName(datei) {
  return datei.replace(/\.js$/, '').replace(/-[A-Za-z0-9_-]{6,12}$/, '')
}

/**
 * Prüft ein Verzeichnis `dist`. `grenzen` = { ausnahmen: [...], baseline: { chunkName: { merkmal: zahl } } }.
 * Gibt { fehler: string[], css: {datei: n}, js: {chunk: zaehler} } zurück.
 */
export function pruefeDist(distDir, grenzen) {
  const assets = join(distDir, 'assets')
  const fehler = []
  const css = {}
  const js = {}
  const dateien = existsSync(assets) ? readdirSync(assets) : []
  if (dateien.length === 0) fehler.push(`Keine Dateien in ${assets} (Bau fehlt?)`)
  // Ausnahmen werden über alle CSS-Dateien hinweg verbraucht: jede erlaubt `anzahl` Treffer, nie mehr.
  const verbraucht = new Map()
  for (const datei of dateien.filter((d) => d.endsWith('.css')).sort()) {
    const text = readFileSync(join(assets, datei), 'utf8')
    let gesamt = 0
    for (const merkmal of SPERRLISTE) {
      for (const t of findeImCss(text, merkmal)) {
        gesamt++
        const ausnahme = (grenzen.ausnahmen ?? []).find((a) => a.merkmal === merkmal.id && a.wert && t.auszug.replace(/\s/g, '').includes(a.wert))
        if (ausnahme) {
          const n = (verbraucht.get(ausnahme) ?? 0) + 1
          verbraucht.set(ausnahme, n)
          if (n <= ausnahme.anzahl) continue
        }
        fehler.push(`${datei}:${t.zeile}:${t.spalte} ${merkmal.id}: ${merkmal.grund} … ${t.auszug.trim()}`)
      }
    }
    css[datei] = gesamt
  }
  for (const datei of dateien.filter((d) => d.endsWith('.js')).sort()) {
    const text = readFileSync(join(assets, datei), 'utf8')
    const name = chunkName(datei)
    const zaehler = zaehleImJs(text)
    // Gleiche Namen (geteilte Chunks) werden zusammengezählt.
    js[name] = js[name] ?? {}
    for (const [k, v] of Object.entries(zaehler)) js[name][k] = (js[name][k] ?? 0) + v
  }
  for (const [name, zaehler] of Object.entries(js)) {
    const basis = grenzen.baseline?.[name] ?? {}
    for (const [k, v] of Object.entries(zaehler)) {
      if (v > (basis[k] ?? 0)) fehler.push(`Chunk "${name}": ${k} ${v}-mal, Baseline ${basis[k] ?? 0} (Zählwächter, E-9: Zahl darf nicht steigen)`)
    }
  }
  return { fehler, css, js }
}

function main(argv) {
  const dist = argv.find((a) => !a.startsWith('--'))
  if (!dist) {
    process.stderr.write('Aufruf: node scripts/check-css-bundle.mjs <distDir> [--baseline-schreiben]\n')
    return 2
  }
  const grenzen = JSON.parse(readFileSync(GRENZEN_DATEI, 'utf8'))
  if (argv.includes('--baseline-schreiben')) {
    const r = pruefeDist(dist, { ...grenzen, baseline: {} })
    const baseline = Object.fromEntries(Object.entries(r.js).filter(([, z]) => Object.keys(z).length > 0).sort(([a], [b]) => a.localeCompare(b)))
    writeFileSync(GRENZEN_DATEI, `${JSON.stringify({ ...grenzen, baseline }, null, 2)}\n`)
    process.stdout.write(`Baseline geschrieben: ${JSON.stringify(baseline)}\n`)
    return 0
  }
  const r = pruefeDist(dist, grenzen)
  if (r.fehler.length > 0) {
    process.stderr.write(`check-css-bundle: ${r.fehler.length} Verstoß/Verstöße gegen die Chrome-109-Sperrliste:\n${r.fehler.map((f) => `  ${f}`).join('\n')}\n`)
    return 1
  }
  process.stdout.write(`check-css-bundle: sauber (${Object.keys(r.css).length} CSS-Dateien, ${Object.keys(r.js).length} JS-Chunks)\n`)
  return 0
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main(process.argv.slice(2))
