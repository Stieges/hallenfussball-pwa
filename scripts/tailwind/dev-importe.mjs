// Importe aus `src/dev` (Prüfseite „Gestaltung“, Review PR 610 B1): außerhalb von `src/dev` darf nur `src/App.tsx` daraus importieren, und nur
// im Entwicklungs-Zweig (`import.meta.env.DEV ? … : …`). Sonst würde ein Baustein im Produktions-Bau ohne Stil ausgeliefert (src/dev ist vom
// Bestandsabgleich und vom Klassen-Scan ausgenommen).
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, normalize, relative } from 'node:path'

const ERLAUBT = 'src/App.tsx'

/** Ziele aller Importe (statisch, dynamisch, Nebenwirkung) mit Index im Text. */
function importe(text) {
  const liste = []
  for (const m of text.matchAll(/(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)(['"])([^'"]+)\1/g)) liste.push({ ziel: m[2], index: m.index })
  return liste
}

/** Löst ein relatives Ziel gegen die Datei auf; `@/` zeigt auf `src/`. Gibt einen Pfad mit `/` zurück oder null (Paket). */
function loese(datei, ziel) {
  if (ziel.startsWith('@/')) return `src/${ziel.slice(2)}`
  if (!ziel.startsWith('.')) return null
  return normalize(join(dirname(datei), ziel)).replace(/\\/g, '/')
}

/** Alle Importe aus `src/dev` außerhalb von `src/dev` und Tests: [{ datei, ziel }] (Positiv-Kontrolle für den Bestandslauf). */
export function devImporte(quellen) {
  const liste = []
  for (const { datei, text } of quellen) {
    if (datei.startsWith('src/dev/') || /__tests__|\.test\./.test(datei)) continue
    for (const { ziel } of importe(text)) {
      const pfad = loese(datei, ziel)
      if (pfad && /^src\/dev(?:\/|$)/.test(pfad)) liste.push({ datei, ziel })
    }
  }
  return liste
}

/** Befunde als Texte `datei: Grund`; quellen = [{ datei (relativ, mit /), text }]. */
export function pruefeDevImporte(quellen) {
  const befunde = []
  for (const { datei, text } of quellen) {
    if (datei.startsWith('src/dev/') || /__tests__|\.test\./.test(datei)) continue
    for (const { ziel, index } of importe(text)) {
      const pfad = loese(datei, ziel)
      if (!pfad || !/^src\/dev(?:\/|$)/.test(pfad)) continue
      if (datei !== ERLAUBT) { befunde.push(`${datei}: Import aus src/dev (${ziel}); nur ${ERLAUBT} darf es, im DEV-Zweig`); continue }
      const davor = text.slice(Math.max(0, index - 200), index)
      if (!/import\.meta\.env\.DEV\s*\?[^:]*$/s.test(davor)) befunde.push(`${datei}: Import aus src/dev (${ziel}) steht nicht im Zweig \`import.meta.env.DEV ? …\``)
    }
  }
  return befunde
}

/** Alle `.ts`/`.tsx` unter `src`, ohne Tests und ohne `src/dev` (schon beim Sammeln ausgelassen). */
export function sammleQuellenFuerDevImporte(wurzel) {
  const liste = []
  const lauf = (ordner) => {
    for (const e of readdirSync(ordner, { withFileTypes: true })) {
      const pfad = join(ordner, e.name)
      const rel = relative(wurzel, pfad).replace(/\\/g, '/')
      if (e.isDirectory()) { if (e.name !== 'node_modules' && e.name !== '__tests__' && rel !== 'src/dev') lauf(pfad) }
      else if (/\.(?:ts|tsx)$/.test(e.name) && !/\.test\./.test(e.name)) liste.push({ datei: relative(wurzel, pfad).replace(/\\/g, '/'), text: readFileSync(pfad, 'utf8') })
    }
  }
  lauf(join(wurzel, 'src'))
  return liste
}
