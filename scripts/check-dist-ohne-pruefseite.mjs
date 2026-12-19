#!/usr/bin/env node
// Prüft, dass der Produktions-Bau (`dist`) nichts von der Prüfseite „Gestaltung“ (src/dev/gestaltung) enthält (Review PR 610, B2).
// Die Seite gibt es nur im Entwicklungs-Build (DEV_ONLY_ROUTES, Import hinter import.meta.env.DEV); ein Chunk, eine Zeichenkette oder eine
// Klasse der Seite im `dist` hieße: der Dev-Zweig wurde nicht entfernt. Aufruf: node scripts/check-dist-ohne-pruefseite.mjs <dist>
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

/** Marken der Seite: Kennung im Quelltext, Klassen der Kästen, Name der erzeugten Liste, Adresse der Route, Name der Datei. */
export const MARKEN = [
  { marke: 'gestaltung-pruefseite', grund: 'Kennung der Seite (data-testid)' },
  { marke: 'kasten-bp-', grund: 'Kästen der Breakpoints' },
  { marke: 'TOKEN_KLASSEN', grund: 'erzeugte Klassenliste der Seite' },
  { marke: '/entwicklung/gestaltung', grund: 'Adresse der Seite' },
  { marke: 'entwicklung\\/gestaltung', grund: 'Adresse der Seite (als Regex-Text)' },
  { marke: 'GestaltungPruefseite', grund: 'Name der Seite' },
]

function* dateien(ordner) {
  for (const e of readdirSync(ordner, { withFileTypes: true })) {
    const pfad = join(ordner, e.name)
    if (e.isDirectory()) yield* dateien(pfad)
    else yield pfad
  }
}

/** Fundstellen im Verzeichnis: [{ datei, marke, grund }]. */
export function pruefeDist(distDir) {
  const funde = []
  if (!existsSync(distDir)) return [{ datei: distDir, marke: '', grund: 'dist fehlt (Bau fehlt?)' }]
  for (const pfad of dateien(distDir)) {
    const datei = relative(distDir, pfad)
    if (/GestaltungPruefseite|pruefseite\.css|tokenKlassen\.generated/i.test(datei)) funde.push({ datei, marke: datei, grund: 'Dateiname der Seite' })
    // `stats.html` ist die Bündel-Auswertung von rollup-plugin-visualizer (liegt im dist): sie nennt auch den beim Bau wieder verworfenen Chunk der Seite,
    // ohne dass die Datei oder ihr Inhalt ausgeliefert wird. Geprüft werden Dateinamen (oben), Skript, Stilbogen, Seiten, Manifeste und Quellen der Source-Maps.
    if (datei === 'stats.html') continue
    if (!/\.(?:js|css|html|json|map|webmanifest|txt)$/.test(pfad)) continue
    // Einmal lesen und die Größe am Puffer prüfen (kein statSync vor dem Lesen: Dateisystem-Wettlauf, CodeQL js/file-system-race).
    const puffer = readFileSync(pfad)
    if (puffer.length > 20 * 1024 * 1024) continue
    const text = puffer.toString('utf8')
    if (pfad.endsWith('.map')) {
      // Source-Maps tragen den Quelltext aller Module (sourcesContent), auch den Importsatz in App.tsx; geprüft werden nur die Quellen (sources).
      let quellen = []
      try { quellen = JSON.parse(text).sources ?? [] } catch { quellen = [] }
      for (const q of quellen) if (/(?:^|\/)src\/dev\/|GestaltungPruefseite|pruefseite\.css|tokenKlassen\.generated/.test(String(q))) funde.push({ datei, marke: String(q), grund: 'Quelle der Seite in der Source-Map' })
      continue
    }
    for (const { marke, grund } of MARKEN) if (text.includes(marke)) funde.push({ datei, marke, grund })
  }
  return funde
}

const [, , distDir = 'dist'] = process.argv
if (import.meta.url === `file://${process.argv[1]}`) {
  const funde = pruefeDist(distDir)
  if (funde.length > 0) {
    process.stderr.write(`Prüfseite im Produktions-Bau (${distDir}): der Dev-Zweig wurde nicht entfernt.\n`)
    for (const f of funde) process.stderr.write(`  ${f.datei}: ${f.marke} (${f.grund})\n`)
    process.exit(1)
  }
  process.stdout.write(`Prüfseite nicht im Bau: ${distDir} ist frei von der Seite.\n`)
}
