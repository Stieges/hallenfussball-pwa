// @TA-048 (plattform/2026-10-03_testabdeckung-und-szenario-tests): Die Cloud-Tests laufen in zwei Teilen, jeder Test genau
// einmal, und das Ergebnis behält seinen Namen. Statische Prüfung von playwright.config.ts und e2e-cloud.yml; das
// Gate-Skript läuft zusätzlich in bash. Die Laufzeit je Teil misst niemand hier – sie zeigt nur der echte CI-Lauf.
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parse } from 'yaml'

const WURZEL = resolve(__dirname, '..', '..')
const CLOUD = join(WURZEL, 'tests', 'e2e', 'cloud')
const NAME = 'Cloud E2E Tests (lokaler Supabase-Stack)'
const PROJEKTE = ['cloud-desktop', 'cloud-mobile']

/** Alle Dateien, die Playwright in den cloud-Projekten als Test lädt (`__tests__` sind Vitest-Dateien). */
const SPECS = readdirSync(CLOUD, { recursive: true, encoding: 'utf8' })
  .filter((d) => /\.(spec|test)\.ts$/.test(d) && !d.split(/[\\/]/).includes('__tests__'))
  .map((d) => join(CLOUD, d))
  .sort()

interface Projekt {
  name?: string
  testMatch?: RegExp | RegExp[]
  testIgnore?: RegExp | RegExp[]
}

const muster = (m: Projekt['testMatch']) => (m === undefined ? [] : [m].flat())

/** Die Projekte aus playwright.config.ts so, wie ein Lauf mit diesem CLOUD_TEIL sie sieht. */
async function projekte(teil: string | undefined): Promise<Projekt[]> {
  vi.resetModules()
  vi.stubEnv('E2E_OHNE_CLOUD_SERVER', '1') // sonst fragt die Konfiguration die Supabase-CLI
  vi.stubEnv('CLOUD_TEIL', teil)
  const { default: konfig } = (await import('../../playwright.config')) as unknown as { default: { projects: Projekt[] } }
  return konfig.projects
}

async function dateien(teil: string | undefined, projekt: string): Promise<string[]> {
  const p = (await projekte(teil)).find((x) => x.name === projekt)
  if (!p) throw new Error(`Projekt ${projekt} fehlt`)
  return SPECS.filter(
    (d) => (p.testMatch === undefined || muster(p.testMatch).some((m) => m.test(d))) && !muster(p.testIgnore).some((m) => m.test(d)),
  )
}

afterEach(() => vi.unstubAllEnvs())

describe('@TA-048 playwright.config.ts: die zwei Teile', () => {
  it.each(PROJEKTE)('@TA-048 „jeder Test, der vorher lief, läuft weiter genau einmal“: %s', async (projekt) => {
    const alle = await dateien(undefined, projekt)
    const eins = await dateien('1', projekt)
    const zwei = await dateien('2', projekt)
    expect(alle).toEqual(SPECS) // ohne CLOUD_TEIL (lokal) läuft wie vorher alles
    expect(eins.length).toBeGreaterThan(0)
    expect(zwei.length).toBeGreaterThan(0)
    expect([...eins, ...zwei].sort()).toEqual(alle)
  })

  it('@TA-048 jeder Eintrag der Liste für Teil 1 ist eine vorhandene Datei (ein Tippfehler verschöbe sie still)', async () => {
    const { CLOUD_TEIL_1 } = await import('../../tests/e2e/cloud/cloudTeile')
    expect(CLOUD_TEIL_1.length).toBeGreaterThan(0)
    for (const datei of CLOUD_TEIL_1) expect(SPECS, datei).toContain(join(CLOUD, datei))
    expect((await dateien('1', 'cloud-desktop')).length).toBe(CLOUD_TEIL_1.length)
  })

  it('@TA-048 die Anmeldung (cloud-setup) läuft in beiden Teilen unverändert', async () => {
    for (const teil of ['1', '2']) {
      const setup = (await projekte(teil)).find((p) => p.name === 'cloud-setup')
      expect(setup?.testMatch).toEqual(/auth\.setup\.ts/)
      expect(muster(setup?.testIgnore)).toEqual([])
    }
  })

  it('@TA-048 Gegenbeispiel: ein unbekannter Teil bricht ab, statt alles oder nichts zu prüfen', async () => {
    await expect(projekte('3')).rejects.toThrow('CLOUD_TEIL')
  })
})

interface Schritt {
  name?: string
  run?: string
  uses?: string
  if?: string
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
  strategy?: { 'fail-fast'?: boolean; matrix: { teil: number[]; exclude?: unknown; include?: unknown } }
}
type Jobs = Record<string, Job>

const jobs = (parse(readFileSync(join(WURZEL, '.github', 'workflows', 'e2e-cloud.yml'), 'utf8')) as { jobs: Jobs }).jobs
const TEIL = '${{ matrix.teil }}'
const SKRIPT = (JSON.parse(readFileSync(join(WURZEL, 'package.json'), 'utf8')) as { scripts: Record<string, string> }).scripts['test:e2e:cloud']
/** Bei rotem und bei abgebrochenem Teil (Zeitgrenze) einsammeln, bei Erfolg nicht. */
const BEI_NICHT_GRUEN = 'failure() || cancelled()'

/** Alle Verstöße gegen @TA-048 im Workflow; leer = in Ordnung. */
function verstoesse(alle: Jobs, skript: string = SKRIPT): string[] {
  const funde: string[] = []
  const teile = alle['e2e-cloud-teil']
  const gesamt = alle['e2e-cloud']
  if (!teile || !gesamt) return ['Jobs e2e-cloud-teil und e2e-cloud fehlen']
  if (Object.keys(alle).length !== 2) funde.push('fremder Job im Workflow')
  if (gesamt.name !== NAME || Object.values(alle).filter((j) => j.name === NAME).length !== 1) funde.push('Name der Pflicht-Prüfung')
  // die Matrix als Ganzes: `exclude`/`include` nähme oder ergänzte Teile, ohne `teil` zu ändern
  if (JSON.stringify(teile.strategy?.matrix) !== '{"teil":[1,2]}') funde.push('nicht genau die Teile 1 und 2')
  if (teile.strategy?.['fail-fast'] !== false) funde.push('fail-fast nicht false')
  if (teile.if !== undefined) funde.push('Teile mit Job-Bedingung')
  if (teile['timeout-minutes'] !== 40) funde.push('Zeitgrenze nicht 40 Minuten')
  const lauf = teile.steps.filter((s) => s.run?.includes('npm run test:e2e:cloud'))
  if (lauf.length !== 1 || lauf[0].run?.trim() !== 'npm run test:e2e:cloud' || lauf[0].env?.CLOUD_TEIL !== TEIL || lauf[0].if !== undefined) {
    funde.push('Testschritt reicht den Teil nicht weiter')
  }
  const projekte = [...skript.matchAll(/--project[= ](\S+)/g)].map((m) => m[1]).sort()
  if (JSON.stringify(projekte) !== '["cloud-desktop","cloud-mobile","cloud-setup"]') funde.push('Testskript fährt nicht genau die drei cloud-Projekte')
  const diagnose = teile.steps.filter((s) => s.name?.startsWith('Supabase-Diagnose'))
  if (diagnose.length !== 2 || diagnose.some((s) => s.if !== BEI_NICHT_GRUEN)) funde.push('Diagnose fehlt bei rotem oder abgebrochenem Teil')
  const belege = teile.steps.filter((s) => s.name === 'Playwright-Report hochladen' || s.name?.startsWith('Belege gescheiterter Versuche'))
  if (belege.length !== 2 || belege.some((s) => s.if !== `${BEI_NICHT_GRUEN} || (always() && steps.belege.outputs.vorhanden == 'true')`)) {
    funde.push('Belege fehlen bei rotem oder abgebrochenem Teil')
  }
  for (const job of [teile, gesamt]) {
    if (job['continue-on-error'] !== undefined || job.steps.some((s) => s['continue-on-error'] !== undefined)) funde.push('continue-on-error')
  }
  const namen = teile.steps.filter((s) => s.uses?.startsWith('actions/upload-artifact@')).map((s) => String(s.with?.name))
  for (const n of namen) if (!n.includes(`teil${TEIL}`)) funde.push(`Artefakt-Name je Teil nicht eindeutig: ${n}`)
  if (new Set(namen).size !== namen.length) funde.push('zwei Artefakte mit gleichem Namen')
  if (JSON.stringify([gesamt.needs].flat()) !== '["e2e-cloud-teil"]') funde.push('Ergebnis hängt nicht an den Teilen')
  if (gesamt.if !== '${{ always() }}') funde.push('Ergebnis läuft nicht mit always()')
  const gate = gesamt.steps[0]
  if (gesamt.steps.length !== 1 || gate.if !== undefined || gate.env?.TEILE !== '${{ needs.e2e-cloud-teil.result }}') funde.push('Gate-Schritt')
  return funde
}

const kopie = () => structuredClone(jobs)

describe('@TA-048 e2e-cloud.yml', () => {
  it('@TA-048 „behält ihren Namen“, beide Teile, eindeutige Artefakte: keine Verstöße', () => {
    expect(verstoesse(jobs)).toEqual([])
  })

  it.each([
    ['success', 0],
    ['failure', 1],
    ['cancelled', 1],
    ['skipped', 1],
  ])('@TA-048 „ist nur ein Teil rot oder abgebrochen“: Ergebnis der Teile „%s“ → Gate endet mit %i', (ergebnis, status) => {
    const gate = jobs['e2e-cloud'].steps[0]
    const lauf = spawnSync('bash', ['-e', '-c', gate.run ?? 'exit 99'], { env: { ...process.env, TEILE: ergebnis } })
    expect(lauf.status).toBe(status)
  })

  it.each<[string, (k: Jobs) => void, string]>([
    ['fehlender zweiter Teil', (k) => (k['e2e-cloud-teil'].strategy!.matrix.teil = [1]), 'nicht genau die Teile 1 und 2'],
    ['zweimal Teil 1', (k) => (k['e2e-cloud-teil'].strategy!.matrix.teil = [1, 1]), 'nicht genau die Teile 1 und 2'],
    ['umbenannte Prüfung', (k) => (k['e2e-cloud'].name = 'Cloud E2E'), 'Name der Pflicht-Prüfung'],
    ['Ergebnis ohne needs', (k) => delete k['e2e-cloud'].needs, 'Ergebnis hängt nicht an den Teilen'],
    ['Ergebnis ohne always()', (k) => delete k['e2e-cloud'].if, 'Ergebnis läuft nicht mit always()'],
    ['Teil nicht weitergereicht', (k) => k['e2e-cloud-teil'].steps.forEach((s) => delete s.env?.CLOUD_TEIL), 'Testschritt reicht den Teil nicht weiter'],
    [
      'gleicher Artefakt-Name',
      (k) => (k['e2e-cloud-teil'].steps.find((s) => s.with?.name)!.with!.name = 'wk-bilder'),
      'Artefakt-Name je Teil nicht eindeutig: wk-bilder',
    ],
    ['Teil 2 per exclude', (k) => (k['e2e-cloud-teil'].strategy!.matrix.exclude = [{ teil: 2 }]), 'nicht genau die Teile 1 und 2'],
    ['Diagnose nur bei failure', (k) => k['e2e-cloud-teil'].steps.forEach((s) => s.name?.startsWith('Supabase-Diagnose') && (s.if = 'failure()')), 'Diagnose fehlt bei rotem oder abgebrochenem Teil'],
    ['Belege ohne cancelled', (k) => (k['e2e-cloud-teil'].steps.find((s) => s.name === 'Playwright-Report hochladen')!.if = 'failure()'), 'Belege fehlen bei rotem oder abgebrochenem Teil'],
  ])('@TA-048 Gegenprobe: %s wird erkannt', (_was, verbiegen, fund) => {
    const k = kopie()
    verbiegen(k)
    expect(verstoesse(k)).toContain(fund)
  })

  it.each(['cloud-setup', 'cloud-desktop', 'cloud-mobile'])('@TA-048 Gegenprobe: Testskript ohne %s wird erkannt', (projekt) => {
    expect(SKRIPT).toContain(`--project=${projekt}`)
    const ohne = SKRIPT.replace(`--project=${projekt}`, '')
    expect(verstoesse(jobs, ohne)).toContain('Testskript fährt nicht genau die drei cloud-Projekte')
  })
})
