// Wächter für Tailwind-Klassen (@GS-003, @GS-004, @GS-006, @GS-008, @GS-016), eigener Scan ohne ESLint-Plugin.
//
// Gelesen werden `.tsx` (die `className`-Attribute und Konstanten mit Suffix `Klassen`; `.ts` nicht, E-10) und `*.module.css`
// (`@apply`, `@reference`). Jeder Befund nennt Datei, Zeile, Klasse und Grund.
//
// Ein Token (eine Klasse) ist verboten, wenn es
//   - einen freien Wert trägt (`-[`, `/[`), außer `-(--var)` mit einer in global.css definierten Variable (E-1, @GS-004),
//   - eine nackte Zahl oder einen Bruch trägt (`-\d`, `/\d`, `-px`) UND zu einer Tailwind-Utility gehört (Tailwind erzeugt für das Token oder für
//     den Teil vor der Zahl mit einem Probe-Wert eine Regel; sonst ist es ein Bestandsname wie `icon-24`); Ausnahme: die Null ohne Einheit als ganzer Wert (`min-w-0`, `inset-0`, E-7),
//   - die Standardpalette mit Stufe nutzt (`red-500`), `dark:`, das Präfix `tw:` oder einen Breakpoint-Namen `sm|md|lg|xl|2xl` als Variante trägt.
// Außerdem: eine Themen-Variante (`theme-light|dark|hc:`) zusammen mit einer Farb-Klasse im selben Klassentext (@GS-006), dynamisch
// zusammengesetzte Klassennamen, ein Doppelweg (Modul-Klasse und Utility setzen dieselbe Eigenschaft am selben Element, @GS-008, Regel R1)
// und jede Tailwind-Klasse außerhalb von `ui/atoms`, `ui/molecules`, `layout` und `dev` (Pfadregel E-3, @GS-016).
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { compile } from '@tailwindcss/node'

/**
 * Ausnahmen: eng und mit Begründung. Jede Zeile `{ datei, klasse, grund }`: `klasse` ist die Fundstelle genau so, wie der Wächter sie meldet
 * (Gleichheit, kein Teilstring), `grund` ist Pflicht (leer unterdrückt nichts). Eine Ausnahme ohne Treffer ist veraltet (`veralteteAusnahmen`,
 * Test rot); die Anzahl ist im Test festgeschrieben, jede Erweiterung fällt im Diff auf.
 * Einzige Zeile: die Prüfseite „Gestaltung“ zeigt die Regel R1 mit Absicht an einem Kasten (p-md plus Modul-Klasse, Test in
 * scripts/tailwind/browser/reihenfolge.test.ts misst, dass die Modul-Klasse gewinnt); der Kasten ist der Beleg für R1 und nur im Entwicklungs-Build.
 */
export const AUSNAHMEN = [{
  datei: 'src/dev/gestaltung/GestaltungPruefseite.tsx',
  klasse: 'p-md + modul.doppelweg',
  grund: 'Kasten der Prüfseite, der Regel R1 (Doppelweg) vorführt; nur im Entwicklungs-Build',
}]

const BREAKPOINT_NAMEN = new Set(['sm', 'md', 'lg', 'xl', '2xl'])
const PALETTE = 'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose'
const PALETTE_MUSTER = new RegExp(`(?:^|-)(?:${PALETTE})-\\d{2,3}(?:$|/)`)
const THEMEN_VARIANTEN = new Set(['theme-light', 'theme-dark', 'theme-hc'])
const FARB_PRAEFIXE = ['bg', 'text', 'border', 'fill', 'stroke', 'outline', 'ring', 'decoration', 'accent', 'caret', 'divide', 'placeholder', 'from', 'via', 'to']
/** Orte, an denen Klassen stehen dürfen (E-3). */
export const ERLAUBTE_ORTE = /^src\/(?:components\/(?:ui\/(?:atoms|molecules)|layout)|dev)\//

/** Teilt ein Token an `:` (nicht in `[]` oder `()`). Letztes Element ist die Utility. */
export function teileToken(token) {
  const teile = []
  let tiefe = 0
  let start = 0
  for (let i = 0; i < token.length; i++) {
    const c = token[i]
    if (c === '[' || c === '(') tiefe++
    else if (c === ']' || c === ')') tiefe--
    else if (c === ':' && tiefe === 0) { teile.push(token.slice(start, i)); start = i + 1 }
  }
  teile.push(token.slice(start))
  return { varianten: teile.slice(0, -1), utility: teile[teile.length - 1] }
}

/** Variablen, die in einer CSS-Datei als `--name:` definiert werden. */
export function definierteVariablen(css) {
  return new Set([...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(--[A-Za-z0-9_-]+)\s*:/g)].map((m) => m[1]))
}

/** Farbnamen (`--color-<name>`) aus der Namensliste oder global.css. */
export function farbNamen(css) {
  return new Set([...css.matchAll(/--color-([A-Za-z0-9_-]+)\s*:/g)].map((m) => m[1]))
}

/** Normalisiert eine CSS-Eigenschaft zu ihrer Familie (padding-top -> padding), damit Kurz- und Langform überlappen. */
export function eigenschaftsFamilie(prop) {
  const p = prop.trim().toLowerCase()
  if (p.startsWith('--')) return p
  let m = /^(padding|margin|scroll-padding|scroll-margin)(?:-.+)?$/.exec(p)
  if (m) return m[1]
  m = /^border-(?:top|right|bottom|left|block|inline|start|end|block-start|block-end|inline-start|inline-end)-(width|color|style)$/.exec(p)
  if (m) return `border-${m[1]}`
  if (/^border-(?:top|bottom|start|end)-(?:left|right|start|end)-radius$/.test(p)) return 'border-radius'
  m = /^(?:border-)?(?:top|bottom|start|end)-(?:left|right|start|end)-radius$/.exec(p)
  if (m) return 'border-radius'
  m = /^(overflow|overscroll-behavior|gap|inset)(?:-.+)?$/.exec(p)
  if (m) return m[1] === 'gap' || p === 'row-gap' || p === 'column-gap' ? 'gap' : m[1]
  if (p === 'row-gap' || p === 'column-gap') return 'gap'
  if (/^(top|right|bottom|left)$/.test(p)) return 'inset'
  return p
}

/** Überlappen sich zwei normalisierte Eigenschaften (gleich, oder Kurzform `border` gegen `border-width|color|style`)? */
export function ueberlappen(a, b) {
  if (a === b) return true
  const kurz = (x, y) => x === 'border' && /^border-(width|color|style)$/.test(y)
  return kurz(a, b) || kurz(b, a)
}

/** Eigenschaften (Familien), die eine CSS-Klasse in einem Stilbogen setzt: Deklarationen aller Regeln, deren letzte Zusammensetzung `.klasse` trägt. */
export function eigenschaftenDerModulKlasse(css, klasse) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const familien = new Set()
  const regel = /([^{}]+)\{([^{}]*)\}/g
  const muster = new RegExp(`\\.${klasse.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}(?![A-Za-z0-9_-])`)
  for (const m of text.matchAll(regel)) {
    const selektor = m[1].replace(/^[\s;]*(@[^{]*\{)?/, '').trim()
    for (const teil of selektor.split(',')) {
      const letzte = teil.trim().split(/[\s>+~]+/).pop() ?? ''
      if (!muster.test(letzte)) continue
      for (const d of m[2].split(';')) {
        const i = d.indexOf(':')
        if (i > 0) familien.add(eigenschaftsFamilie(d.slice(0, i)))
      }
    }
  }
  return familien
}

/** Eigenschaften (Familien) der Deklarationen in der Ausgabe von Tailwind für eine Utility (ohne `--tw-`). */
export function eigenschaftenDerUtility(css) {
  const familien = new Set()
  const bloecke = []
  for (const m of css.matchAll(/@layer\s+utilities\s*\{/g)) {
    let tiefe = 1
    let i = m.index + m[0].length
    const von = i
    while (i < css.length && tiefe > 0) { const c = css[i++]; if (c === '{') tiefe++; else if (c === '}') tiefe-- }
    bloecke.push(css.slice(von, i - 1))
  }
  for (const b of bloecke) {
    for (const d of b.matchAll(/(?:^|[{;\s])([a-z-]+)\s*:\s*[^;{}]+;/g)) {
      if (!d[1].startsWith('--')) familien.add(eigenschaftsFamilie(d[1]))
    }
  }
  return familien
}

/** Liest einen Zeichenketten-Anfang (`'`, `"`, Backtick) ab `i` und gibt { ende, inhalt } zurück (ende = Index nach dem Schlusszeichen). */
function liesZeichenkette(text, i) {
  const q = text[i]
  let j = i + 1
  while (j < text.length) {
    if (text[j] === '\\') { j += 2; continue }
    if (q === '`' && text[j] === '$' && text[j + 1] === '{') { j = ueberspringeKlammer(text, j + 1); continue }
    if (text[j] === q) return { ende: j + 1, inhalt: text.slice(i + 1, j) }
    j++
  }
  return { ende: text.length, inhalt: text.slice(i + 1) }
}

/** Index nach der schließenden `}` zur `{` an Stelle `i` (Zeichenketten werden übersprungen). */
function ueberspringeKlammer(text, i) {
  let tiefe = 0
  let j = i
  while (j < text.length) {
    const c = text[j]
    if (c === '"' || c === "'" || c === '`') { j = liesZeichenkette(text, j).ende; continue }
    if (c === '{') tiefe++
    else if (c === '}') { tiefe--; if (tiefe === 0) return j + 1 }
    j++
  }
  return text.length
}

/** Namen der importierten CSS-Module: { name -> relativer Importpfad }. */
export function modulImporte(text) {
  const m = new Map()
  for (const x of text.matchAll(/import\s+(\w+)\s+from\s+['"]([^'"]+\.module\.css)['"]/g)) m.set(x[1], x[2])
  return m
}

/**
 * Zerlegt einen Ausdruck in Klassen-Token, Modul-Verweise und Auffälligkeiten.
 * Gibt { tokens: string[], module: {name, klasse}[], dynamisch: string[] } zurück.
 */
export function zerlegeAusdruck(ausdruck, modulNamen) {
  const erg = { tokens: [], module: [], dynamisch: [] }
  const text = ausdruck
  let i = 0
  const addLiteral = (s) => { for (const t of s.split(/\s+/).filter(Boolean)) erg.tokens.push(t) }
  while (i < text.length) {
    const c = text[i]
    if (c === '"' || c === "'") {
      const z = liesZeichenkette(text, i)
      addLiteral(z.inhalt)
      const rest = text.slice(z.ende).trimStart()
      const davor = text.slice(0, i).trimEnd()
      if (rest.startsWith('+') || davor.endsWith('+')) erg.dynamisch.push(`Zeichenkette mit + zusammengesetzt: ${z.inhalt.trim()}`)
      i = z.ende
    } else if (c === '`') {
      const z = liesZeichenkette(text, i)
      const teile = []
      let stat = ''
      let j = 0
      const roh = z.inhalt
      while (j < roh.length) {
        if (roh[j] === '\\') { stat += roh[j + 1] ?? ''; j += 2; continue }
        if (roh[j] === '$' && roh[j + 1] === '{') {
          const ende = ueberspringeKlammer(roh, j + 1)
          teile.push({ stat, ausdruck: roh.slice(j + 2, ende - 1) })
          stat = ''
          j = ende
        } else { stat += roh[j]; j++ }
      }
      teile.push({ stat, ausdruck: null })
      teile.forEach((t, k) => {
        addLiteral(t.stat)
        if (t.ausdruck === null) return
        const inner = zerlegeAusdruck(t.ausdruck, modulNamen)
        erg.tokens.push(...inner.tokens)
        erg.module.push(...inner.module)
        erg.dynamisch.push(...inner.dynamisch)
        const nurModul = inner.module.length > 0 && inner.tokens.length === 0
        const davorNah = t.stat.length > 0 && !/\s$/.test(t.stat)
        const danachNah = (teile[k + 1]?.stat ?? '').length > 0 && !/^\s/.test(teile[k + 1].stat)
        if (!nurModul && (davorNah || danachNah)) erg.dynamisch.push(`Vorlage mit \${…} mitten im Klassennamen: …${t.stat.slice(-12)}\${${t.ausdruck.trim()}}`)
      })
      i = z.ende
    } else if (/[A-Za-z_$]/.test(c)) {
      let j = i
      while (j < text.length && /[\w$]/.test(text[j])) j++
      const name = text.slice(i, j)
      if (modulNamen.has(name)) {
        const m = /^\s*(?:\.([A-Za-z_$][\w$]*)|\[\s*['"]([^'"]+)['"]\s*\])/.exec(text.slice(j))
        if (m) { erg.module.push({ name, klasse: m[1] ?? m[2] }); j += m[0].length }
      }
      i = j
    } else i++
  }
  return erg
}

/** Findet alle Klassen-Ausdrücke in einer `.tsx`: { zeile, quelle, ausdruck }. */
export function findeKlassenAusdruecke(text) {
  const liste = []
  const zeileAn = (idx) => text.slice(0, idx).split('\n').length
  for (const m of text.matchAll(/\bclassName\s*=\s*/g)) {
    const start = m.index + m[0].length
    const c = text[start]
    if (c === '"' || c === "'") { const z = liesZeichenkette(text, start); liste.push({ zeile: zeileAn(m.index), quelle: 'className', ausdruck: text.slice(start, z.ende) }) }
    else if (c === '{') { const ende = ueberspringeKlammer(text, start); liste.push({ zeile: zeileAn(m.index), quelle: 'className', ausdruck: text.slice(start + 1, ende - 1) }) }
  }
  for (const m of text.matchAll(/\b([A-Za-z0-9_]*Klassen)\s*(?::[^=\n]+)?=\s*/g)) {
    const start = m.index + m[0].length
    const c = text[start]
    if (c === '"' || c === "'" || c === '`') { const z = liesZeichenkette(text, start); liste.push({ zeile: zeileAn(m.index), quelle: m[1], ausdruck: text.slice(start, z.ende) }) }
  }
  return liste.sort((a, b) => a.zeile - b.zeile)
}

/** Prüft ein einzelnes Token auf Verbote; `erzeugt` sagt, ob Tailwind für das Token eine Regel erzeugt. Gibt Gründe zurück. */
export function pruefeToken(token, ctx, erzeugt) {
  const gruende = []
  const { varianten, utility } = teileToken(token)
  for (const v of varianten) {
    const name = v.replace(/^(?:max|min)-/, '')
    if (v === 'dark') gruende.push('Variante `dark:` ist abgelehnt (Themen laufen über data-theme, E-6)')
    else if (BREAKPOINT_NAMEN.has(name)) gruende.push(`Breakpoint-Name \`${v}:\` ist verboten (E-5); erlaubt sind die Namen aus breakpoints.ts`)
  }
  if (token.startsWith('tw:')) gruende.push('Präfix `tw:` ist verboten')
  const u = utility.replace(/^!/, '').replace(/!$/, '').replace(/^-/, '')
  // Freie Werte
  if (/-\[|\/\[/.test(u) && /\[/.test(u)) gruende.push('freier Wert in eckigen Klammern (-[…])')
  // Variable in Klammern: nur mit definierter Variable (E-1, @GS-004)
  const vars = [...u.matchAll(/\((--[A-Za-z0-9_-]+)\)/g)].map((m) => m[1])
  for (const v of vars) if (!ctx.variablen.has(v)) gruende.push(`Variable ${v} steht nicht in der globalen Stildatei`)
  const ohneVariable = u.replace(/\(--[A-Za-z0-9_-]+\)/g, '')
  // Standardpalette mit Stufe (auch ohne erzeugte Regel)
  if (PALETTE_MUSTER.test(ohneVariable)) gruende.push('Standardpalette mit Stufe (red-500); erlaubt sind nur Token-Namen')
  // Nackte Zahlen, Brüche, Deckkraft, px: nur wenn Tailwind dafür eine Regel erzeugt (sonst Bestandsname)
  else if (!/\[/.test(u)) {
    const nackt = /-\d/.test(ohneVariable) || /\/\d/.test(ohneVariable) || /-px(?:$|\/)/.test(ohneVariable)
    const nurNull = /-0$/.test(ohneVariable) && !/\/\d/.test(ohneVariable) && !/-\d.*-\d/.test(ohneVariable) && !/-\d\d/.test(ohneVariable)
    if (nackt && !nurNull && erzeugt) {
      if (/\/\d/.test(ohneVariable)) gruende.push('Deckkraft-Kurzschreibung oder Bruch (/50, 1/2)')
      else gruende.push('nackte Zahl (Tailwind-Skala statt Token); nur die Null ohne Einheit ist erlaubt (E-7)')
    }
  }
  return gruende
}

/** Probe-Werte: gehört der Teil vor der Zahl zu einer Tailwind-Utility, erzeugt sie mit einem dieser Werte eine Regel (`min-w-10` → `min-w-md`). */
const PROBEN = ['md', 'primary', 'xs', 'full', 'auto', '0']

/** Ist das Token eine Tailwind-Klasse, auch wenn Tailwind für den gewählten Wert keine Regel erzeugt (min-w-10 braucht --spacing)? */
function istNutzklasse(token, ctx) {
  if (ctx.erzeugtFuer(token)) return true
  const basis = token.replace(/-[\d.]+(?:\/[\d.]+)?$/, '')
  return basis !== token && PROBEN.some((p) => ctx.erzeugtFuer(`${basis}-${p}`))
}

/** Ist das Token eine Farb-Klasse (Präfix + Farbname aus den Token)? */
function istFarbKlasse(token, farben) {
  const { utility } = teileToken(token)
  const u = utility.replace(/^!/, '')
  for (const p of FARB_PRAEFIXE) {
    if (u.startsWith(`${p}-`)) {
      const rest = u.slice(p.length + 1).replace(/\/.*$/, '')
      if (farben.has(rest)) return true
    }
  }
  return false
}

/**
 * Misst je Token, ob der (kumulative) Übersetzer eine Regel erzeugt: die Ausgabe wird länger. Wirft `build`, gilt das Token als „nicht erzeugt“
 * und die Messung bleibt unverändert (sonst würde das nächste Token falsch gemessen, Review PR 611, H2).
 */
export function machErzeugtFuer(build, startLaenge) {
  const erzeugt = new Map()
  let laenge = startLaenge
  return (token) => {
    if (!erzeugt.has(token)) {
      let neu = null
      try { neu = build(token).length } catch { neu = null }
      erzeugt.set(token, neu !== null && neu !== laenge)
      if (neu !== null) laenge = neu
    }
    return erzeugt.get(token)
  }
}

/**
 * Baut den Kontext: die Eintrittsdatei von Tailwind wird einmal übersetzt; `erzeugtFuer(tokens)` sagt je Token, ob Tailwind eine Regel erzeugt,
 * `eigenschaften(token)` liefert die Eigenschaften-Familien der Utility.
 */
export async function ladeKontext(wurzel) {
  const eintritt = resolve(wurzel, 'src/styles/tailwind.css')
  const eintrittText = readFileSync(eintritt, 'utf8')
  const uebersetze = () => compile(eintrittText, { base: dirname(eintritt), onDependency: () => undefined })
  const kompiliert = await uebersetze()
  const global = readFileSync(resolve(wurzel, 'src/styles/global.css'), 'utf8')
  // `build` des Übersetzers ist kumulativ (jede Klasse kommt zur Ausgabe hinzu): ein Token erzeugt eine Regel, wenn die Ausgabe wächst.
  const erzeugtFuer = machErzeugtFuer((token) => kompiliert.build([token]), kompiliert.build([]).length)
  const eigenschaften = async (token) => {
    const frisch = await uebersetze()
    return eigenschaftenDerUtility(frisch.build([token]))
  }
  return { wurzel, variablen: definierteVariablen(global), farben: farbNamen(global), erzeugtFuer, eigenschaften }
}

/**
 * Scannt Quellen. `quellen` = [{ datei (Pfad relativ zur Wurzel, mit /), text }]. Gibt Befunde zurück:
 * [{ datei, zeile, klasse, grund }], ohne die in AUSNAHMEN geführten.
 */
export async function scanneQuellen(quellen, ctx, ausnahmen = AUSNAHMEN) {
  const befunde = await scanneRoh(quellen, ctx)
  return befunde.filter((b) => !ausnahmen.some((a) => trifft(a, b)))
}

/** Eine Ausnahme trifft einen Befund: gleiche Datei, genau gleiche Klasse, Begründung vorhanden. */
function trifft(a, b) {
  return typeof a.grund === 'string' && a.grund.trim() !== '' && a.datei === b.datei && a.klasse === b.klasse
}

/** Ausnahmen, die am gegebenen Bestand keinen Befund unterdrücken (veraltet, oder ohne Begründung). */
export async function veralteteAusnahmen(quellen, ctx, ausnahmen = AUSNAHMEN) {
  const roh = await scanneRoh(quellen, ctx)
  return ausnahmen.filter((a) => !roh.some((b) => trifft(a, b)))
}

async function scanneRoh(quellen, ctx) {
  const befunde = []
  const melde = (datei, zeile, klasse, grund) => befunde.push({ datei, zeile, klasse, grund })
  for (const { datei, text } of quellen) {
    if (/\.module\.css$/.test(datei)) {
      text.split('\n').forEach((z, i) => { if (/@apply\b|@reference\b/.test(z.replace(/\/\*.*?\*\//g, ''))) melde(datei, i + 1, z.trim(), '`@apply`/`@reference` im Stilbogen ist verboten') })
      continue
    }
    if (!/\.tsx$/.test(datei)) continue
    const module = modulImporte(text)
    const modulNamen = new Set(module.keys())
    const erlaubterOrt = ERLAUBTE_ORTE.test(datei)
    for (const a of findeKlassenAusdruecke(text)) {
      const z = zerlegeAusdruck(a.ausdruck, modulNamen)
      const tokens = [...new Set(z.tokens)]
      for (const d of z.dynamisch) melde(datei, a.zeile, d, 'dynamisch zusammengesetzte Klassennamen sind verboten (ganze Klassen als Zeichenketten)')
      for (const t of tokens) {
        for (const g of pruefeToken(t, ctx, istNutzklasse(t, ctx))) melde(datei, a.zeile, t, g)
        if (!erlaubterOrt && ctx.erzeugtFuer(t)) melde(datei, a.zeile, t, 'Klasse außerhalb von ui/atoms, ui/molecules, layout und dev: Seiten und Features setzen Bausteine zusammen (E-3)')
      }
      // Themen-Variante zusammen mit Farb-Klasse
      const themen = tokens.filter((t) => teileToken(t).varianten.some((v) => THEMEN_VARIANTEN.has(v)))
      const farbige = tokens.filter((t) => istFarbKlasse(t, ctx.farben))
      if (themen.length > 0 && farbige.length > 0) melde(datei, a.zeile, `${themen[0]} + ${farbige[0]}`, 'Themen-Variante zusammen mit einer Farb-Klasse im selben Klassentext (Farben wechseln über die Variablen, nie über Varianten)')
      // Doppelweg: Modul-Klasse und Utility für dieselbe Eigenschaft (@GS-008, R1)
      if (z.module.length > 0) {
        const nutz = tokens.filter((t) => ctx.erzeugtFuer(t))
        for (const mk of z.module) {
          const css = modulCss(ctx.wurzel, datei, module.get(mk.name), quellen)
          if (css === null) continue
          const props = eigenschaftenDerModulKlasse(css, mk.klasse)
          for (const t of nutz) {
            const gemeinsam = [...(await ctx.eigenschaften(t))].filter((p) => [...props].some((q) => ueberlappen(p, q)))
            if (gemeinsam.length > 0) melde(datei, a.zeile, `${t} + ${mk.name}.${mk.klasse}`, `Doppelweg: Modul-Klasse und Klasse setzen dieselbe Eigenschaft (${gemeinsam.join(', ')}), Regel R1`)
          }
        }
      }
    }
  }
  return befunde
}

/** CSS-Text des Stilbogens: aus den übergebenen Quellen (Tests) oder von der Platte. */
function modulCss(wurzel, datei, importPfad, quellen) {
  if (!importPfad) return null
  const ziel = join(dirname(datei), importPfad).replace(/\\/g, '/')
  const norm = ziel.replace(/^\.\//, '')
  const imSatz = quellen.find((q) => q.datei === norm)
  if (imSatz) return imSatz.text
  const voll = resolve(wurzel, norm)
  return existsSync(voll) ? readFileSync(voll, 'utf8') : null
}

/** Sammelt die zu prüfenden Quellen unter `src` (ohne `__tests__` und `*.test.*`; nur `.tsx` und `*.module.css`). */
export function sammleQuellen(wurzel) {
  const liste = []
  const lauf = (ordner) => {
    for (const e of readdirSync(ordner, { withFileTypes: true })) {
      const pfad = join(ordner, e.name)
      if (e.isDirectory()) { if (e.name !== '__tests__' && e.name !== '__fixtures__' && e.name !== 'node_modules') lauf(pfad) }
      else if ((/\.tsx$/.test(e.name) || /\.module\.css$/.test(e.name)) && !/\.test\./.test(e.name)) liste.push({ datei: relative(wurzel, pfad).replace(/\\/g, '/'), text: readFileSync(pfad, 'utf8') })
    }
  }
  lauf(join(wurzel, 'src'))
  return liste
}
