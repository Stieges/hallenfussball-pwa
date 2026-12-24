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
