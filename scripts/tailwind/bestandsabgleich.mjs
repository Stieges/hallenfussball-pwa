#!/usr/bin/env node
// Bestandsabgleich (Plan Schritt 1, Interfaces): gleicht alle literalen className-Werte im Bestand gegen die
// von Tailwind erzeugten Selektoren ab und gibt die Schnittmenge aus.
// Aufruf: node scripts/tailwind/bestandsabgleich.mjs <distDir> [<srcDir>]
//
// "Erzeugte Selektoren" = Klassen aus dem Block `@layer utilities` des gebauten CSS (Tailwinds Ausgabe).
// Erfasst werden `className="…"`, `className={'…'}` und Vorlagen ohne `${`. NICHT erfasst: Klassen in `clsx(…)`,
// in Vorlagen mit `${…}` und in Konstanten (Hinweis: die Schnittmenge ist eine Untergrenze).
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Schneidet den Inhalt aller `@layer utilities { … }`-Blöcke aus dem CSS (Klammern gezählt). */
export function utilitiesBloecke(css) {
  const bloecke = []
  const start = /@layer\s+utilities\s*\{/g
  for (const m of css.matchAll(start)) {
    let tiefe = 1
    let i = m.index + m[0].length
    const von = i
    while (i < css.length && tiefe > 0) {
      const c = css[i++]
      if (c === '{') tiefe++
      else if (c === '}') tiefe--
    }
    bloecke.push(css.slice(von, i - 1))
  }
  return bloecke
}

/** Klassennamen (ohne Punkt, Escapes aufgelöst) aus allen Selektoren eines CSS-Textes. */
export function klassenAusCss(css) {
  const klassen = new Set()
  for (const m of css.matchAll(/\.((?:\\.|[A-Za-z0-9_-])+)/g)) klassen.add(m[1].replace(/\\(.)/g, '$1'))
  return klassen
}

/** Literale className-Werte (Tokens) aus Quelltext. */
export function literaleKlassen(text) {
  const tokens = new Set()
  const muster = [
    /className\s*=\s*"([^"]*)"/g,
    /className\s*=\s*\{\s*'([^']*)'\s*\}/g,
    /className\s*=\s*\{\s*"([^"]*)"\s*\}/g,
    /className\s*=\s*\{\s*`([^`$]*)`\s*\}/g,
  ]
  for (const re of muster) for (const m of text.matchAll(re)) for (const t of m[1].split(/\s+/).filter(Boolean)) tokens.add(t)
  return tokens
}

function* dateien(ordner, endungen) {
  const liste = Array.isArray(endungen) ? endungen : [endungen]
  for (const eintrag of readdirSync(ordner, { withFileTypes: true })) {
    const pfad = join(ordner, eintrag.name)
    if (eintrag.isDirectory()) yield* dateien(pfad, liste)
    else if (liste.some((e) => eintrag.name.endsWith(e))) yield pfad
  }
}

/**
 * Klassen, für die im Programmcode (Vorlagentexte in `<style>{`…`}</style>` in .ts/.tsx) eine CSS-Regel steht.
 * Das Plan-Grep über `src/**\/*.css` fand diese Regeln nicht (Review PR 605, K1: `.md\\:hidden` in ScheduleDisplayStyles.tsx).
 * Erfasst: `.name {` und `.name, ` vor einer Regel; Maskierungen (`\\:`, `\:`) werden aufgelöst.
 */
export function klassenMitRegelImProgrammcode(text) {
  const klassen = new Set()
  for (const m of text.matchAll(/(?:^|[\s,}{>+~])\.((?:\\{1,2}.|[A-Za-z0-9_-])+)(?=[^{};()]*\{)/gm)) {
    const name = m[1].replace(/\\+(.)/g, '$1')
    if (/^[A-Za-z_]/.test(name)) klassen.add(name)
  }
  return klassen
}

export function abgleich(distDir, srcDir) {
  const erzeugt = new Set()
  for (const datei of dateien(join(distDir, 'assets'), '.css')) {
    for (const block of utilitiesBloecke(readFileSync(datei, 'utf8'))) for (const k of klassenAusCss(block)) erzeugt.add(k)
  }
  const verwendet = new Map()
  for (const datei of dateien(srcDir, '.tsx')) {
    if (/__tests__|\.test\./.test(datei)) continue
    for (const t of literaleKlassen(readFileSync(datei, 'utf8'))) {
      const liste = verwendet.get(t) ?? []
      liste.push(relative(srcDir, datei))
      verwendet.set(t, liste)
    }
  }
  // Regeln im Programmcode: Klassen, die dort eine CSS-Regel haben (Vorlagentexte), gegen Tailwind-Selektoren und gegen Verwendung
  const regelnImCode = new Map()
  for (const datei of dateien(srcDir, ['.ts', '.tsx'])) {
    if (/__tests__|\.test\./.test(datei)) continue
    for (const k of klassenMitRegelImProgrammcode(readFileSync(datei, 'utf8'))) {
      const liste = regelnImCode.get(k) ?? []
      liste.push(relative(srcDir, datei))
      regelnImCode.set(k, liste)
    }
  }
  const regelnImProgrammcode = [...regelnImCode].map(([klasse, dat]) => ({ klasse, dateien: dat, vonTailwindErzeugt: erzeugt.has(klasse), verwendet: verwendet.has(klasse) })).sort((a, b) => a.klasse.localeCompare(b.klasse))
  const schnittmenge = [...verwendet].filter(([t]) => erzeugt.has(t)).map(([klasse, dat]) => ({ klasse, dateien: dat.length }))
  return { erzeugt: [...erzeugt].sort(), regelnImProgrammcode, zahlLiterale: verwendet.size, schnittmenge: schnittmenge.sort((a, b) => a.klasse.localeCompare(b.klasse)) }
}

function main(argv) {
  const [dist, src = 'src'] = argv
  if (!dist) {
    process.stderr.write('Aufruf: node scripts/tailwind/bestandsabgleich.mjs <distDir> [<srcDir>]\n')
    return 2
  }
  const r = abgleich(dist, src)
  process.stdout.write(`Erzeugte Selektoren (@layer utilities): ${r.erzeugt.length}\n${r.erzeugt.map((k) => `  .${k}`).join('\n')}\n`)
  process.stdout.write(`Literale Klassen im Bestand: ${r.zahlLiterale}\nSchnittmenge: ${r.schnittmenge.length}\n${r.schnittmenge.map((s) => `  ${s.klasse} (${s.dateien} Datei(en))`).join('\n')}\n`)
  process.stdout.write(`Klassen mit CSS-Regel im Programmcode (.ts/.tsx): ${r.regelnImProgrammcode.length}\n${r.regelnImProgrammcode.filter((x) => x.verwendet || x.vonTailwindErzeugt).map((x) => `  .${x.klasse} (${x.dateien.join(', ')})${x.verwendet ? ' verwendet' : ''}${x.vonTailwindErzeugt ? ' AUCH VON TAILWIND ERZEUGT' : ''}`).join('\n')}\n`)
  process.stdout.write('Hinweis: Klassen in clsx(…), in Vorlagen mit ${…} und in Konstanten sind nicht erfasst; die Schnittmenge ist eine Untergrenze.\n')
  return 0
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main(process.argv.slice(2))
