#!/usr/bin/env node
// Stil-Vergleich (@GS-002, Plan Schritt 1b): "Bestand bleibt sichtbar gleich", gemessen an berechneten Stilen.
//
// Je Ansicht aus scripts/visual-metrics/ansichten.json und je Thema (dark, light, high-contrast) werden die
// berechneten Stile aller Elemente (auch ::before/::after) erfasst, dazu einmal der Zustand "Tab auf das erste
// Bedienelement" (Fokusring). Erfassen läuft getrennt für Hauptzweig und Zweig; dann werden die Dateien verglichen.
//
// Aufrufe:
//   node scripts/tailwind/stilvergleich.mjs erfassen --wurzel <worktree> --aus <datei.json> [--themen dark,light,high-contrast]
//        [--ansichten alle|pflicht] [--nur id,id] [--profil handy-390[,desktop-1440]] [--nur-app] [--fokus] [--voll]
//   node scripts/tailwind/stilvergleich.mjs vergleichen <basis.json> <zweig.json>   (Exit 1 bei jeder Abweichung)
//   node scripts/tailwind/stilvergleich.mjs --basis <worktree-main> --ansichten alle --themen dark,light,high-contrast --fokus
//        (erfasst beide Seiten nacheinander im selben Prozess und vergleicht; der Zweig ist das Arbeitsverzeichnis)
//
// Bestimmtheit: Uhr festgesetzt, reduzierte Bewegung, Dienstarbeiter gesperrt, Thema VOR dem Laden gespeichert.
// Ausschlussliste (scripts/tailwind/stilvergleich-ausschluss.json): Eigenschaften und Elemente, die zwischen zwei
// Läufen auf demselben Stand schwanken (Rauschen); jede Zeile mit Grund.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createServer } from 'node:net'
import { chromium } from '@playwright/test'
import { erfasseStile } from './stilvergleich-seite.mjs'
import { eigenschaftsUnterschiede, sammleProbleme, summeAbweichungen, vergleicheLaeufe } from './stilvergleich-kern.mjs'

const HIER = dirname(fileURLToPath(import.meta.url))
const AUSSCHLUSS = join(HIER, 'stilvergleich-ausschluss.json')
const THEMEN = ['dark', 'light', 'high-contrast']
const FESTE_ZEIT = '2026-12-04T10:00:00'
const THEMA_SCHLUESSEL = 'hallenfussball-theme'

function parse(argv) {
  const o = { themen: THEMEN, ansichten: 'alle', profil: 'handy-390', fokus: false, voll: false, befehl: null, rest: [] }
  const args = [...argv]
  if (args[0] && !args[0].startsWith('--')) o.befehl = args.shift()
  while (args.length) {
    const a = args.shift()
    const wert = () => {
      const v = args.shift()
      if (v === undefined) throw new Error(`Wert für ${a} fehlt`)
      return v
    }
    if (a === '--wurzel') o.wurzel = resolve(wert())
    else if (a === '--basis') o.basis = resolve(wert())
    else if (a === '--aus') o.aus = resolve(wert())
    else if (a === '--themen') o.themen = wert().split(',').map((s) => s.trim())
    else if (a === '--ansichten') o.ansichten = wert()
    else if (a === '--nur') o.nur = new Set(wert().split(','))
    else if (a === '--profil') o.profil = wert()
    else if (a === '--nur-app') o.nurApp = true
    else if (a === '--ausschluss') o.ausschlussDatei = resolve(wert())
    else if (a === '--fokus') o.fokus = true
    else if (a === '--voll') o.voll = true
    else if (a.startsWith('--')) throw new Error(`Unbekannte Option ${a}`)
    else o.rest.push(a)
  }
  for (const t of o.themen) if (!THEMEN.includes(t)) throw new Error(`Thema "${t}" unbekannt (${THEMEN.join(', ')})`)
  return o
}

export function ladeAusschluss(datei = AUSSCHLUSS) {
  return existsSync(datei) ? JSON.parse(readFileSync(datei, 'utf8')) : { eigenschaften: [], elemente: [] }
}

function freierPort() {
  return new Promise((ok, fehler) => {
    const s = createServer()
    s.unref()
    s.on('error', fehler)
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address()
      s.close(() => ok(port))
    })
  })
}

/** Baut den Stand eines Arbeitsverzeichnisses ohne .env (leeres envDir, keine Datenbank) und startet `vite preview`. */
export async function starteApp(wurzel, cacheName) {
  const cache = join(wurzel, 'node_modules', '.cache', 'stilvergleich')
  const envLeer = join(cache, 'env-leer')
  mkdirSync(envLeer, { recursive: true })
  const outDir = join(cache, cacheName)
  const { build, preview } = await import(pathToFileURL(join(wurzel, 'node_modules', 'vite', 'dist', 'node', 'index.js')).href)
  process.stderr.write(`Baue ${wurzel} …\n`)
  const t0 = Date.now()
  await build({ root: wurzel, configFile: join(wurzel, 'vite.config.ts'), envDir: envLeer, mode: 'production', logLevel: 'error', build: { outDir, emptyOutDir: true, sourcemap: false } })
  process.stderr.write(`Bauzeit ${wurzel}: ${((Date.now() - t0) / 1000).toFixed(1)} s\n`)
  const port = await freierPort()
  const server = await preview({ root: wurzel, configFile: join(wurzel, 'vite.config.ts'), envDir: envLeer, logLevel: 'error', build: { outDir }, preview: { port, strictPort: true, host: '127.0.0.1', open: false } })
  return { basisUrl: `http://127.0.0.1:${port}`, stop: () => new Promise((ok) => server.httpServer.close(() => ok())) }
}

async function ladeSaatHelfer(wurzel) {
  return import(pathToFileURL(join(wurzel, 'scripts', 'visual-metrics', 'saat', 'lader.mjs')).href)
}

async function ladeProfile(wurzel) {
  return (await import(pathToFileURL(join(wurzel, 'scripts', 'visual-metrics', 'profile.mjs')).href)).PROFILE
}

/** Vorbedingungen wie in messen.mjs: Klick, warte:<ms>, fill:<sel>::<text>, scroll:oben. */
export async function fuehreVorbedingungen(page, klicks, probleme, id, vorwaerts, hinweise) {
  // Die Seitenuhr steht fest (Bestimmtheit). Manche Bausteine sperren sich nach dem Öffnen für Millisekunden
  // (z. B. 300 ms, @SL-021) und vergleichen dazu Date.now(): darum rückt die feste Uhr bei jedem Schritt um eine
  // feste Zeit vor, bei "warte:<ms>" um diese Zeit. So bleibt der Lauf wiederholbar.
  for (const k of klicks ?? []) {
    const warte = /^warte:(\d+)$/.exec(k)
    if (warte) { await page.waitForTimeout(Number(warte[1])); await vorwaerts(Number(warte[1])); continue }
    await vorwaerts(500)
    const fuell = /^fill:(.+?)::(.*)$/.exec(k)
    if (fuell) {
      try { await page.locator(fuell[1]).first().fill(fuell[2], { timeout: 5000 }) } catch { probleme.push(`${id}: Eingabe in ${fuell[1]} nicht möglich`) }
      continue
    }
    if (k === 'scroll:oben') {
      await page.evaluate(() => { window.scrollTo(0, 0); for (const el of document.querySelectorAll('*')) if (el.scrollTop > 0) el.scrollTop = 0 })
      await page.waitForTimeout(100)
      continue
    }
    try {
      await page.locator(k).first().click({ timeout: 5000 })
      await page.waitForLoadState('networkidle')
    } catch {
      // Ein Dialog liegt im Dokument hinter dem Inhalt: die Rollen-Suche findet zuerst die verdeckte Schaltfläche der Seite
      // dahinter (inert, vom Hintergrund verdeckt). Zweiter Versuch mit dem letzten Treffer, dem Dialog.
      try {
        await page.locator(k).last().click({ timeout: 5000 })
        await page.waitForLoadState('networkidle')
        hinweise.push(`${id}: Klick auf ${k} nur mit dem letzten Treffer (Rückfall)`)
      } catch {
        probleme.push(`${id}: Klick auf ${k} nicht möglich`)
      }
    }
  }
}

export async function erfasse(o, stand = process.stderr) {
  const wurzel = o.wurzel
  const daten = JSON.parse(readFileSync(join(wurzel, 'scripts', 'visual-metrics', 'ansichten.json'), 'utf8'))
  let liste = daten.ansichten.filter((a) => o.ansichten === 'alle' || a.gruppen.includes(o.ansichten))
  if (o.nurApp) liste = liste.filter((a) => a.profil === 'app')
  if (o.nur) liste = liste.filter((a) => o.nur.has(a.id))
  const ausschluss = ladeAusschluss(o.ausschlussDatei)
  const { leseSaat, installiereSaat } = await ladeSaatHelfer(wurzel)
  const PROFILE = await ladeProfile(wurzel)
  const app = await starteApp(wurzel, 'dist')
  const browser = await chromium.launch()
  const ergebnis = { werkzeug: 'scripts/tailwind/stilvergleich.mjs', wurzel, zeit: new Date().toISOString(), themen: o.themen, fokus: o.fokus, voll: o.voll, ansichten: {}, probleme: [], hinweise: [] }
  const start = Date.now()
  try {
    // App-Ansichten laufen in jedem Profil der Liste (`--profil handy-390,desktop-1440`); bei mehreren Profilen steht es im Schlüssel.
    const profilListe = String(o.profil).split(',').filter(Boolean)
    const eintraege = liste.flatMap((a) => (a.profil === 'app' ? profilListe : [a.profil === 'monitor' ? 'monitor-1080-rand0' : a.profil]).map((profilName) => ({ a, profilName })))
    for (const { a, profilName } of eintraege) {
      const profil = PROFILE[profilName]
      if (!profil) { ergebnis.probleme.push(`${a.id}: Profil ${profilName} unbekannt`); continue }
      const schluesselId = a.profil === 'app' && profilListe.length > 1 ? `${a.id}@${profilName}` : a.id
      const saatName = a.saat === false ? null : typeof a.saat === 'string' ? a.saat : daten.saat
      const saat = saatName ? leseSaat(saatName) : null
      for (const thema of o.themen) {
        const ctx = await browser.newContext({
          viewport: { width: profil.breite, height: profil.hoehe },
          deviceScaleFactor: profil.dpr ?? 1,
          colorScheme: thema === 'light' ? 'light' : 'dark',
          locale: 'de-DE',
          timezoneId: 'Europe/Berlin',
          reducedMotion: 'reduce',
          serviceWorkers: 'block',
        })
        let uhr = new Date(FESTE_ZEIT).getTime()
        await ctx.clock.setFixedTime(uhr)
        const vorwaerts = async (ms) => { uhr += ms; await ctx.clock.setFixedTime(uhr) }
        // Thema VOR dem Laden speichern (useTheme.tsx setzt Attribut und Klasse bei jedem Effekt neu)
        await ctx.addInitScript(({ t, schluessel }) => {
          try {
            localStorage.setItem(schluessel, JSON.stringify(t))
            localStorage.setItem('highContrastMode', String(t === 'high-contrast'))
          } catch { /* gesperrt */ }
        }, { t: thema, schluessel: THEMA_SCHLUESSEL })
        if (saat) await installiereSaat(ctx, saat)
        const page = await ctx.newPage()
        const id = `${schluesselId}|${thema}`
        try {
          await page.goto(new URL(a.app, app.basisUrl).href, { waitUntil: 'networkidle' })
          await fuehreVorbedingungen(page, a.klick, ergebnis.probleme, id, vorwaerts, ergebnis.hinweise)
          try {
            await page.locator(a.erwarte).first().waitFor({ state: 'visible', timeout: 10000 })
          } catch {
            ergebnis.probleme.push(`${id}: erwartete Ansicht ${a.erwarte} nicht sichtbar`)
          }
          await page.evaluate(() => document.fonts.ready.then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))))
          const gesetzt = await page.evaluate(() => document.documentElement.getAttribute('data-theme'))
          await page.waitForTimeout(2000)
          const spaeter = await page.evaluate(() => document.documentElement.getAttribute('data-theme'))
          if (gesetzt !== thema || spaeter !== thema) ergebnis.probleme.push(`${id}: Thema ${thema} nicht gesetzt (nach Laden ${gesetzt}, nach 2 s ${spaeter})`)
          const normal = await page.evaluate(erfasseStile, { ausschluss, voll: o.voll, ansicht: a.id })
          ergebnis.ansichten[`${id}|normal`] = normal.elemente
          if (o.fokus) {
            await page.keyboard.press('Tab')
            await page.waitForTimeout(150)
            const fokus = await page.evaluate(erfasseStile, { ausschluss, voll: o.voll, ansicht: a.id })
            ergebnis.ansichten[`${id}|fokus`] = fokus.elemente
          }
        } catch (e) {
          ergebnis.probleme.push(`${id}: ${e.message.split('\n')[0]}`)
        }
        await ctx.close()
      }
      stand.write(`  ${schluesselId} fertig (${Math.round((Date.now() - start) / 1000)} s)\n`)
    }
  } finally {
    await browser.close()
    await app.stop()
  }
  ergebnis.dauerSekunden = Math.round((Date.now() - start) / 1000)
  return ergebnis
}

function istVoll(lauf) {
  return lauf.voll === true
}

/** Druckt die Tabelle und gibt die Summe der Abweichungen zurück. */
export function berichte(basis, zweig, ausgabe = process.stdout) {
  const zeilen = vergleicheLaeufe(
    istVoll(basis) ? fuerVolle(basis) : basis,
    istVoll(zweig) ? fuerVolle(zweig) : zweig,
  )
  const summe = summeAbweichungen(zeilen)
  const proAnsicht = new Map()
  for (const z of zeilen) {
    const [id, thema] = z.schluessel.split('|')
    const k = `${id}|${thema}`
    const alt = proAnsicht.get(k) ?? 0
    proAnsicht.set(k, alt + z.abweichend + z.nurBasis + z.nurZweig)
  }
  const abweichende = [...proAnsicht].filter(([, n]) => n > 0)
  ausgabe.write(`Stil-Vergleich: ${zeilen.length} Erfassungen verglichen, ${summe} abweichende Elemente in ${abweichende.length} Ansicht/Thema-Paaren.\n`)
  for (const [k, n] of abweichende) ausgabe.write(`  ${k}: ${n}\n`)
  for (const z of zeilen.filter((x) => x.fehlt)) ausgabe.write(`  FEHLT auf ${z.fehlt}: ${z.schluessel}\n`)
  if (istVoll(basis) && istVoll(zweig)) druckeEigenschaften(basis, zweig, ausgabe)
  return summe
}

/** Vollständige Erfassungen auf { k, h }-Form bringen (Pfadtext als Schlüssel, Eigenschaften als Hash-Text). */
function fuerVolle(lauf) {
  const ansichten = {}
  for (const [k, liste] of Object.entries(lauf.ansichten)) {
    ansichten[k] = liste.map((e) => ({ k: e.pfad, h: JSON.stringify(Object.entries(e.eigenschaften).sort()) }))
  }
  return { ansichten }
}

function druckeEigenschaften(basis, zweig, ausgabe) {
  const ausschluss = ladeAusschluss()
  for (const [schluessel, liste] of Object.entries(basis.ansichten)) {
    const gegen = new Map((zweig.ansichten[schluessel] ?? []).map((e) => [e.pfad, e.eigenschaften]))
    for (const e of liste) {
      const g = gegen.get(e.pfad)
      if (!g) continue
      const unterschiede = eigenschaftsUnterschiede(e.eigenschaften, g, ausschluss)
      if (unterschiede.length) ausgabe.write(`  ${schluessel} ${e.pfad}: ${unterschiede.map((u) => `${u.eigenschaft} ${u.basis} -> ${u.zweig}`).join('; ')}\n`)
    }
  }
}

/** Vergleich plus Probleme beider Läufe: Probleme werden ausgegeben und zählen als Fehler (Exit 1). */
export function bewerte(basis, zweig, ausgabe = process.stdout) {
  const summe = berichte(basis, zweig, ausgabe)
  const probleme = sammleProbleme(basis, zweig)
  ausgabe.write(`Probleme: ${probleme.length} (Basis ${(basis.probleme ?? []).length}, Zweig ${(zweig.probleme ?? []).length})\n${probleme.map((p) => `  PROBLEM ${p}`).join('\n')}${probleme.length ? '\n' : ''}`)
  const rueckfaelle = [...(basis.hinweise ?? []), ...(zweig.hinweise ?? [])]
  if (rueckfaelle.length) ausgabe.write(`Rückfälle beim Klicken: ${rueckfaelle.length}\n${rueckfaelle.map((h) => `  HINWEIS ${h}`).join('\n')}\n`)
  return summe > 0 || probleme.length > 0 ? 1 : 0
}

async function main(argv) {
  const o = parse(argv)
  if (o.befehl === 'erfassen') {
    if (!o.wurzel || !o.aus) throw new Error('erfassen braucht --wurzel und --aus')
    const r = await erfasse(o)
    mkdirSync(dirname(o.aus), { recursive: true })
    writeFileSync(o.aus, JSON.stringify(r))
    process.stdout.write(`Erfasst: ${Object.keys(r.ansichten).length} Erfassungen in ${r.dauerSekunden} s, ${r.probleme.length} Probleme.\n${r.probleme.map((p) => `  PROBLEM ${p}`).join('\n')}\n`)
    return r.probleme.length ? 1 : 0
  }
  if (o.befehl === 'vergleichen') {
    const [a, b] = o.rest
    if (!a || !b) throw new Error('vergleichen braucht zwei Dateien')
    return bewerte(JSON.parse(readFileSync(a, 'utf8')), JSON.parse(readFileSync(b, 'utf8')))
  }
  if (o.basis) {
    const zweigWurzel = resolve(HIER, '..', '..')
    const basis = await erfasse({ ...o, wurzel: o.basis })
    const zweig = await erfasse({ ...o, wurzel: zweigWurzel })
    return bewerte(basis, zweig)
  }
  throw new Error('Aufruf: erfassen | vergleichen | --basis <worktree>')
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).then(
    (code) => { process.exitCode = code },
    (e) => { process.stderr.write(`Fehler: ${e?.stack ?? e}\n`); process.exitCode = 4 },
  )
}
