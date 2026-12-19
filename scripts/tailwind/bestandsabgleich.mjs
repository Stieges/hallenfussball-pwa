#!/usr/bin/env node
// Bestandsabgleich (@GS-002, Plan Schritt 1 und 2.0b): gleicht den Bestand gegen die von Tailwind erzeugten Selektoren
// ab. SPERRE: Exit 1, wenn Tailwind eine Klasse erzeugt, die der Bestand verwendet (literales className) oder für die der
// Bestand eine Regel hat (CSS-Text in .ts/.tsx, Regel in einem globalen Stilblatt unter src), außer die Klasse steht mit
// Begründung in `bestandsabgleich-erlaubt.json`. Läuft im `postbuild`, also in jedem Bau (lokal, CI-Job „Build“, Hosting).
// Aufruf: node scripts/tailwind/bestandsabgleich.mjs <distDir> [<srcDir>] [--erlaubt <datei>] [--ausfuehrlich]
// Exit: 0 keine unerlaubte Überschneidung · 1 Überschneidung · 2 falscher Aufruf, fehlerhafte Erlaubt-Liste oder (bei vorhandener
// src/styles/tailwind.css) kein `@layer utilities`-Block im gebauten CSS
//
// "Erzeugte Selektoren" = Klassen aus dem Block `@layer utilities` des gebauten CSS (Tailwinds Ausgabe).
// Ausgenommen sind die Tailwind-Orte nach @GS-016 (components/ui/atoms, components/ui/molecules, components/layout): dort stehen Tailwind-Klassen gewollt.
// Erfasst werden `className="…"`, `className={'…'}` und Vorlagen ohne `${`. NICHT erfasst: Klassen in `clsx(…)`,
// in Vorlagen mit `${…}` und in Konstanten (Hinweis: die Schnittmenge ist eine Untergrenze). Regeln in CSS-Modulen
// (`*.module.css`) zählen nicht: ihre Klassennamen werden beim Bau umbenannt und können nicht zusammenfallen.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ERLAUBT_STANDARD = join(dirname(fileURLToPath(import.meta.url)), 'bestandsabgleich-erlaubt.json')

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

/**
 * Orte, an denen Tailwind-Klassen nach @GS-016 gewollt stehen (`ui/atoms`, `ui/molecules`, `components/layout`; gleiche Logik wie `src/dev`).
 * Ihre literalen className-Werte zählen NICHT zum Bestand. Regeln in Stilblättern und CSS-Text im Programmcode bleiben überall erfasst.
 */
const TAILWIND_ORTE = ['components/ui/atoms/', 'components/ui/molecules/', 'components/layout/']
export function inTailwindOrt(relativerPfad) {
  const pfad = relativerPfad.split('\\').join('/')
  return TAILWIND_ORTE.some((o) => pfad.startsWith(o))
}

/**
 * Dateien einer Endung unter `ordner`. Der Ordner `dev` auf oberster Ebene von `src` (Prüfseite „Gestaltung“, Plan Schritt 3) zählt nicht
 * zum Bestand: er gehört nicht in den ausgelieferten Bau und trägt Tailwind-Klassen mit Absicht (eigene Eintrittsdatei, Haupt-Eintritt schließt ihn aus).
 */
function* dateien(ordner, endungen, oberste = true) {
  const liste = Array.isArray(endungen) ? endungen : [endungen]
  for (const eintrag of readdirSync(ordner, { withFileTypes: true })) {
    const pfad = join(ordner, eintrag.name)
    if (eintrag.isDirectory()) {
      if (oberste && eintrag.name === 'dev' && basename(ordner) === 'src') continue
      yield* dateien(pfad, liste, false)
    } else if (liste.some((e) => eintrag.name.endsWith(e))) yield pfad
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

/**
 * Klassen, für die ein Stilblatt eine Regel hat: Klassennamen in Selektoren (vor `{`), auch zusammengesetzt (`a.b`,
 * `:not(.c)`); Kommentare, Zeichenketten, `url(…)` und Zahlen (`0.5rem`) zählen nicht; At-Regeln (`@media …`) sind keine Selektoren.
 */
export function klassenImStilblatt(css) {
  const klassen = new Set()
  const rein = css.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/"[^"]*"|'[^']*'/g, '""').replace(/url\([^)]*\)/g, 'url()')
  for (const m of rein.matchAll(/(?<=^|[;{}])([^;{}]*)\{/g)) {
    const vorspann = m[1].trim()
    if (vorspann.startsWith('@')) continue
    for (const k of vorspann.matchAll(/\.((?:\\.|[A-Za-z0-9_-])+)/g)) {
      const name = k[1].replace(/\\(.)/g, '$1')
      if (/^[A-Za-z_]/.test(name)) klassen.add(name)
    }
  }
  return klassen
}

/** Liest die Erlaubt-Liste; jede Zeile braucht `klasse` und eine nicht leere `grund`-Angabe, sonst Fehler. */
export function ladeErlaubt(datei = ERLAUBT_STANDARD) {
  const daten = JSON.parse(readFileSync(datei, 'utf8'))
  const liste = daten.erlaubt
  if (!Array.isArray(liste)) throw new Error(`${datei}: Feld "erlaubt" (Liste) fehlt`)
  for (const [i, z] of liste.entries()) {
    if (typeof z?.klasse !== 'string' || z.klasse.trim() === '') throw new Error(`${datei}: Zeile ${i + 1} ohne "klasse"`)
    if (typeof z.grund !== 'string' || z.grund.trim() === '') throw new Error(`${datei}: Zeile ${i + 1} (${z.klasse}) ohne Begründung ("grund")`)
  }
  return liste
}

/**
 * Wendet die Sperre an. `r` ist das Ergebnis von `abgleich`. Ein Verstoß ist jede von Tailwind erzeugte Klasse, die der Bestand
 * verwendet oder für die er eine Regel hat (Programmcode oder globales Stilblatt) und die nicht auf der Erlaubt-Liste steht.
 */
export function pruefeSperre(r, erlaubt) {
  const frei = new Set(erlaubt.map((z) => z.klasse))
  const gruende = new Map()
  const merke = (klasse, grund, dateien) => {
    if (!r.erzeugt.includes(klasse)) return
    const liste = gruende.get(klasse) ?? []
    liste.push({ grund, dateien })
    gruende.set(klasse, liste)
  }
  for (const s of r.schnittmenge) merke(s.klasse, 'verwendet (className)', s.dateiListe)
  for (const x of r.regelnImProgrammcode) merke(x.klasse, 'Regel im Programmcode', x.dateien)
  for (const x of r.regelnImStilblatt) merke(x.klasse, 'Regel im Stilblatt', x.dateien)
  const treffer = [...gruende].map(([klasse, g]) => ({ klasse, gruende: g })).sort((a, b) => a.klasse.localeCompare(b.klasse))
  return {
    verstoesse: treffer.filter((t) => !frei.has(t.klasse)),
    erlaubtGenutzt: treffer.filter((t) => frei.has(t.klasse)),
    erlaubtOhneTreffer: [...frei].filter((k) => !gruende.has(k)).sort(),
  }
}

export function abgleich(distDir, srcDir) {
  const erzeugt = new Set()
  let zahlBloecke = 0
  for (const datei of dateien(join(distDir, 'assets'), '.css')) {
    for (const block of utilitiesBloecke(readFileSync(datei, 'utf8'))) {
      zahlBloecke++
      for (const k of klassenAusCss(block)) erzeugt.add(k)
    }
  }
  const verwendet = new Map()
  for (const datei of dateien(srcDir, '.tsx')) {
    if (/__tests__|\.test\./.test(datei)) continue
    if (inTailwindOrt(relative(srcDir, datei))) continue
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
  // Regeln in globalen Stilblättern (nicht *.module.css, nicht die eigenen Tailwind-Dateien)
  const regelnImBlatt = new Map()
  for (const datei of dateien(srcDir, '.css')) {
    if (/\.module\.css$/.test(datei) || /(^|[\\/])tailwind[^\\/]*\.css$/.test(datei)) continue
    for (const k of klassenImStilblatt(readFileSync(datei, 'utf8'))) {
      const liste = regelnImBlatt.get(k) ?? []
      liste.push(relative(srcDir, datei))
      regelnImBlatt.set(k, liste)
    }
  }
  const regelnImStilblatt = [...regelnImBlatt].map(([klasse, dat]) => ({ klasse, dateien: dat, vonTailwindErzeugt: erzeugt.has(klasse), verwendet: verwendet.has(klasse) })).sort((a, b) => a.klasse.localeCompare(b.klasse))
  const regelnImProgrammcode = [...regelnImCode].map(([klasse, dat]) => ({ klasse, dateien: dat, vonTailwindErzeugt: erzeugt.has(klasse), verwendet: verwendet.has(klasse) })).sort((a, b) => a.klasse.localeCompare(b.klasse))
  const schnittmenge = [...verwendet].filter(([t]) => erzeugt.has(t)).map(([klasse, dat]) => ({ klasse, dateien: dat.length, dateiListe: dat }))
  return { zahlBloecke, erzeugt: [...erzeugt].sort(), regelnImProgrammcode, regelnImStilblatt, zahlLiterale: verwendet.size, schnittmenge: schnittmenge.sort((a, b) => a.klasse.localeCompare(b.klasse)) }
}

function main(argv) {
  const pos = []
  let erlaubtDatei = ERLAUBT_STANDARD
  let ausfuehrlich = false
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--erlaubt') erlaubtDatei = argv[++i]
    else if (argv[i] === '--ausfuehrlich') ausfuehrlich = true
    else pos.push(argv[i])
  }
  const [dist, src = 'src'] = pos
  if (!dist || !erlaubtDatei) {
    process.stderr.write('Aufruf: node scripts/tailwind/bestandsabgleich.mjs <distDir> [<srcDir>] [--erlaubt <datei>] [--ausfuehrlich]\n')
    return 2
  }
  let erlaubt
  try {
    erlaubt = ladeErlaubt(erlaubtDatei)
  } catch (e) {
    process.stderr.write(`Bestandsabgleich: Erlaubt-Liste unbrauchbar: ${e.message}\n`)
    return 2
  }
  const r = abgleich(dist, src)
  // Stille Ruhe verhindern (Review PR 607): ist Tailwind eingebunden, muss das gebaute CSS einen `@layer utilities`-Block haben.
  // Fehlt er (etwa weil die Verkleinerung die Schicht umbenennt oder auflöst), wäre die Sperre sonst grün, ohne etwas zu prüfen.
  if (r.zahlBloecke === 0 && existsSync(join(src, 'styles', 'tailwind.css'))) {
    process.stderr.write(`Bestandsabgleich: kein "@layer utilities"-Block im gebauten CSS (${join(dist, 'assets')}), obwohl ${join(src, 'styles', 'tailwind.css')} existiert. Die Sperre würde nichts prüfen; Bau oder Schichtname prüfen.\n`)
    return 2
  }
  const p = pruefeSperre(r, erlaubt)
  const aus = (t) => process.stdout.write(t)
  aus(`Bestandsabgleich: ${r.erzeugt.length} von Tailwind erzeugte Selektoren (@layer utilities), ${r.zahlLiterale} literale Klassen im Bestand, ${r.regelnImProgrammcode.length} Klassen mit Regel im Programmcode, ${r.regelnImStilblatt.length} mit Regel in globalen Stilblättern.\n`)
  if (ausfuehrlich) {
    aus(`Erzeugte Selektoren:\n${r.erzeugt.map((k) => `  .${k}`).join('\n')}\n`)
    aus(`Schnittmenge (verwendet und erzeugt): ${r.schnittmenge.length}\n${r.schnittmenge.map((s) => `  ${s.klasse} (${s.dateien} Datei(en))`).join('\n')}\n`)
    aus(`Klassen mit CSS-Regel im Programmcode (.ts/.tsx), verwendet oder erzeugt:\n${r.regelnImProgrammcode.filter((x) => x.verwendet || x.vonTailwindErzeugt).map((x) => `  .${x.klasse} (${x.dateien.join(', ')})${x.verwendet ? ' verwendet' : ''}${x.vonTailwindErzeugt ? ' AUCH VON TAILWIND ERZEUGT' : ''}`).join('\n')}\n`)
    aus('Hinweis: Klassen in clsx(…), in Vorlagen mit ${…} und in Konstanten sind nicht erfasst; die Schnittmenge ist eine Untergrenze.\n')
  }
  for (const t of p.erlaubtGenutzt) aus(`  erlaubt: .${t.klasse} (${t.gruende.map((g) => g.grund).join(', ')})\n`)
  for (const k of p.erlaubtOhneTreffer) aus(`  Hinweis: Erlaubt-Liste enthält .${k}, die keine Überschneidung mehr ist (Zeile kann entfallen)\n`)
  if (p.verstoesse.length > 0) {
    const text = p.verstoesse.map((v) => `  .${v.klasse}: ${v.gruende.map((g) => `${g.grund} in ${[...new Set(g.dateien)].slice(0, 3).join(', ')}${new Set(g.dateien).size > 3 ? ' …' : ''}`).join('; ')}`).join('\n')
    process.stderr.write(`Bestandsabgleich FEHLGESCHLAGEN: Tailwind erzeugt Klassen, die der Bestand schon verwendet oder für die er eine Regel hat:\n${text}\nAbhilfe: Bestandsklasse umbenennen oder Tailwind die Klasse nicht erzeugen lassen; nur mit sachlicher Begründung in scripts/tailwind/bestandsabgleich-erlaubt.json eintragen (Review).\n`)
    return 1
  }
  return 0
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main(process.argv.slice(2))
