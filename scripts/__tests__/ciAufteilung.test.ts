// @TA-042 (plattform/2026-10-03_testabdeckung-und-szenario-tests): Die zwei Testläufe der CI laufen nebeneinander, und
// keine Prüfung entfällt. Statische Prüfung von .github/workflows/ci.yml; das Gate-Skript wird zusätzlich in bash
// ausgeführt. Die Zeitersparnis (mindestens 10 Minuten) misst niemand hier – sie zeigt nur der echte CI-Lauf.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

interface Schritt {
  name?: string
  run?: string
  uses?: string
  if?: string
  shell?: string
  with?: Record<string, unknown>
  env?: Record<string, string>
  'continue-on-error'?: unknown
}
interface Job {
  name: string
  needs?: string | string[]
  if?: string
  steps: Schritt[]
  'continue-on-error'?: unknown
  'timeout-minutes'?: number
  strategy?: { 'fail-fast'?: boolean; matrix: { include: Abschnitt[] } }
}
interface Abschnitt {
  project: string
  abschnitt?: string
  shard?: string
}
type Jobs = Record<string, Job>

const CI = resolve(__dirname, '..', '..', '.github', 'workflows', 'ci.yml')
const jobs = (parse(readFileSync(CI, 'utf8')) as { jobs: Jobs }).jobs

/** Die Prüfungen, die vor der Aufteilung im Job „Unit Tests“ liefen: je Eintrag genau ein `run`- bzw. Upload-Schritt. */
const PRUEFUNGEN: Record<string, (s: Schritt) => boolean> = {
  'Token-Abgleich': (s) => s.run?.trim() === 'npm run tokens:check',
  Begriffe: (s) => s.run?.trim() === 'npm run terms:check',
  ESLint: (s) => s.run?.trim() === 'npm run lint',
  'Testlauf ohne Messung': (s) => s.run?.trim() === 'npm test -- --run --reporter=verbose',
  'Testlauf mit Messung': (s) => /npm run test:coverage -- [^\n]*> coverage-summary\.txt[\s\S]*exit \$s\s*$/.test(s.run ?? ''),
  'Untergrenzen mit Ratchet': (s) => s.run?.trim() === 'node scripts/coverage-report.mjs --base origin/main',
  'Szenario-Abdeckung': (s) => s.run?.trim() === 'npm run test:scenarios -- --base origin/main 2>&1 | tee scenario-bericht.txt',
  'Playwright-Pins': (s) => s.run?.trim() === 'npx tsx scripts/check-playwright-pins.ts',
  'Berichte hochladen': (s) => s.with?.name === 'coverage-report',
}

const liste = (n: Job['needs']) => (n === undefined ? [] : [n].flat())
const jobMit = (alle: Jobs, pruefung: string) =>
  Object.keys(alle).filter((id) => alle[id].steps.some(PRUEFUNGEN[pruefung]))

/** Alle Verstöße gegen @TA-042 in einer Job-Sammlung; leer = in Ordnung. */
function verstoesse(alle: Jobs): string[] {
  const funde: string[] = []
  for (const [name, passt] of Object.entries(PRUEFUNGEN)) {
    const n = Object.values(alle).flatMap((j) => j.steps).filter(passt).length
    if (n !== 1) funde.push(`${name}: ${n}-mal statt genau einmal`)
  }
  const [ohne] = jobMit(alle, 'Testlauf ohne Messung')
  const [mit] = jobMit(alle, 'Testlauf mit Messung')
  if (!ohne || !mit) return [...funde, 'ein Testlauf fehlt']
  if (ohne === mit) return [...funde, 'beide Testläufe im selben Job']

  if (alle[ohne].name !== 'Unit Tests') funde.push('der Job ohne Messung heißt nicht „Unit Tests“')
  if (Object.values(alle).filter((j) => j.name === 'Unit Tests').length !== 1) funde.push('„Unit Tests“ nicht genau einmal')
  for (const [name] of Object.entries(PRUEFUNGEN)) {
    for (const id of jobMit(alle, name)) if (id !== ohne && id !== mit) funde.push(`${name}: in fremdem Job ${id}`)
  }
  for (const id of [ohne, mit]) {
    const job = alle[id]
    if (liste(job.needs).length > 0) funde.push(`${id}: hat needs und läuft damit nicht nebeneinander`)
    if (job.if !== undefined) funde.push(`${id}: Job-Bedingung`)
    if (job['continue-on-error'] !== undefined) funde.push(`${id}: continue-on-error am Job`)
    if (job.steps.some((s) => s['continue-on-error'] !== undefined)) funde.push(`${id}: continue-on-error am Schritt`)
    if (job.steps.find((s) => s.uses?.startsWith('actions/checkout@'))?.with?.['fetch-depth'] !== 0) {
      funde.push(`${id}: Checkout ohne fetch-depth 0`)
    }
    if (!liste(alle.build?.needs).includes(id)) funde.push(`${id}: fehlt in build.needs`)
  }
  // Ohne „shell: bash“ fehlt pipefail: der Exit-Code käme von tee statt von der Prüfung.
  if (Object.values(alle).flatMap((j) => j.steps).find(PRUEFUNGEN['Szenario-Abdeckung'])?.shell !== 'bash') {
    funde.push('Szenario-Abdeckung ohne shell: bash (pipefail)')
  }
  if (!/always\(\)/.test(alle.build?.if ?? '')) funde.push('build läuft nicht mit always()')
  return funde
}

const kopie = () => structuredClone(jobs)
const abdeckungsJob = () => jobMit(jobs, 'Testlauf mit Messung')[0]

describe('@TA-042 ci.yml', () => {
  it('@TA-042 „in zwei Abschnitten gleichzeitig“, „genau einmal“, „behält ihren Namen“: keine Verstöße', () => {
    expect(verstoesse(jobs)).toEqual([])
  })

  it('@TA-042 Gegenprobe: Abdeckungs-Job nicht in build.needs wird erkannt', () => {
    const k = kopie()
    const id = abdeckungsJob()
    k.build.needs = liste(k.build.needs).filter((n) => n !== id)
    expect(verstoesse(k)).toContain(`${id}: fehlt in build.needs`)
  })

  it.each(Object.keys(PRUEFUNGEN))('@TA-042 Gegenprobe: gelöschter Schritt „%s“ wird erkannt', (name) => {
    const k = kopie()
    for (const job of Object.values(k)) job.steps = job.steps.filter((s) => !PRUEFUNGEN[name](s))
    expect(verstoesse(k)).toContain(`${name}: 0-mal statt genau einmal`)
  })

  it('@TA-042 Gegenprobe: needs zwischen beiden Jobs wird erkannt', () => {
    const k = kopie()
    k[abdeckungsJob()].needs = ['unit-tests']
    expect(verstoesse(k)).toContain(`${abdeckungsJob()}: hat needs und läuft damit nicht nebeneinander`)
  })

  it.each([
    ['success success success', 0],
    ['success success success success', 0],
    ['success success cancelled', 1],
    ['success skipped success', 1],
    ['success failure success success', 1],
  ])('@TA-042 „ist auch die Pflicht-Prüfung Build rot“: Gate-Skript mit „%s“ endet mit %i', (ergebnisse, status) => {
    const gate = jobs.build.steps[0]
    expect(gate.env?.VORJOBS).toBe("${{ join(needs.*.result, ' ') }}")
    expect(gate.if).toBeUndefined()
    const lauf = spawnSync('bash', ['-e', '-c', gate.run ?? 'exit 99'], { env: { ...process.env, VORJOBS: ergebnisse } })
    expect(lauf.status).toBe(status)
  })
})

/** Der angezeigte Name eines Matrix-Jobs: `matrix.abschnitt`, sonst das Projekt. */
const NAME_VORLAGE = 'E2E Tests (${{ matrix.abschnitt || matrix.project }})'
const BELEG_KENNUNG = '${{ matrix.abschnitt || matrix.project }}-v${{ github.run_attempt }}'

/** Alle Verstöße gegen @TA-046 (soweit statisch prüfbar); leer = in Ordnung. Laufzeiten misst nur der echte CI-Lauf. */
function verstoesseDesktop(alle: Jobs): string[] {
  const funde: string[] = []
  const e2e = alle['e2e-tests']
  if (e2e.name !== NAME_VORLAGE) funde.push('Job-Name folgt nicht der Vorlage')
  const teile = e2e.strategy?.matrix.include.filter((a) => a.project === 'desktop') ?? []
  const namen = teile.map((a) => `E2E Tests (${a.abschnitt ?? a.project})`)
  if (namen.filter((n) => n === 'E2E Tests (desktop)').length !== 1) funde.push('„E2E Tests (desktop)“ nicht genau einmal')
  if (new Set(namen).size !== namen.length) funde.push('Teile mit gleichem Namen')
  // Jeder Test genau einmal: entweder ein Lauf ohne Shard oder genau die Teile 1/n … n/n
  const erwartet = teile.length === 1 ? [undefined] : teile.map((_, i) => `${i + 1}/${teile.length}`)
  if (JSON.stringify(teile.map((a) => a.shard).sort()) !== JSON.stringify(erwartet)) funde.push('Teile decken die Tests nicht genau einmal ab')
  if (teile.length < 2) funde.push('„desktop“ ist nicht geteilt')
  const lauf = e2e.steps.filter((s) => s.run?.startsWith('npx playwright test'))
  if (lauf.length !== 1 || !lauf[0].run?.includes("${{ matrix.shard && format('--shard={0}', matrix.shard) || '' }}")) {
    funde.push('Playwright-Aufruf reicht den Teil nicht weiter')
  }
  for (const s of e2e.steps.filter((s) => s.uses?.startsWith('actions/upload-artifact@'))) {
    if (!String(s.with?.name).endsWith(BELEG_KENNUNG)) funde.push(`Beleg-Name je Teil nicht eindeutig: ${String(s.with?.name)}`)
  }
  if (e2e.strategy?.['fail-fast'] !== false) funde.push('fail-fast nicht false')
  if (e2e['timeout-minutes'] !== 25) funde.push('Zeitgrenze nicht 25 Minuten')
  if (!liste(alle.build?.needs).includes('e2e-tests')) funde.push('e2e-tests fehlt in build.needs')
  return funde
}

describe('@TA-046 ci.yml: der Abschnitt „desktop“ läuft in zwei Teilen', () => {
  const teile = (k: Jobs) => (k['e2e-tests'].strategy?.matrix.include ?? []).filter((a) => a.project === 'desktop')

  it('@TA-046 „jeder Test genau einmal“, „behält ihren Namen“, „Build ist rot“: keine Verstöße', () => {
    expect(verstoesseDesktop(jobs)).toEqual([])
  })

  it('@TA-046 Gegenprobe: fehlt der zweite Teil, laufen nicht mehr alle Tests', () => {
    const k = kopie()
    const include = k['e2e-tests'].strategy!.matrix.include
    include.splice(include.indexOf(teile(k)[1]), 1)
    expect(verstoesseDesktop(k)).toContain('Teile decken die Tests nicht genau einmal ab')
  })

  it('@TA-046 Gegenprobe: zweimal derselbe Teil wird erkannt', () => {
    const k = kopie()
    teile(k)[1].shard = '1/2'
    expect(verstoesseDesktop(k)).toContain('Teile decken die Tests nicht genau einmal ab')
  })

  it('@TA-046 Gegenprobe: umbenannte Pflicht-Prüfung wird erkannt', () => {
    const k = kopie()
    teile(k)[0].abschnitt = 'desktop-1'
    expect(verstoesseDesktop(k)).toContain('„E2E Tests (desktop)“ nicht genau einmal')
  })

  it('@TA-046 Gegenprobe: e2e-tests nicht in build.needs wird erkannt', () => {
    const k = kopie()
    k.build.needs = liste(k.build.needs).filter((n) => n !== 'e2e-tests')
    expect(verstoesseDesktop(k)).toContain('e2e-tests fehlt in build.needs')
  })
})
