// Commit-Prüfung (scripts/pre-commit) gegen das Gherkin @TA-043 im Record plattform/2026-10-03_testabdeckung-und-szenario-
// tests: erst die Auswahl als reine Funktion (je Beispielzeile ein Fall), dann der echte Ablauf in einem Wegwerf-Repo mit
// echtem git-Haken und echtem Vitest (Importbaum, Abbruch bei rotem Test).
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
// @ts-expect-error -- ESM-Hilfsmodul ohne Typen
import { leseVorgemerkte, waehleLauf } from '../pre-commit/auswahl.mjs'
// @ts-expect-error -- ESM-Hilfsmodul ohne Typen
import { plane } from '../pre-commit/test-lauf.mjs'
import { git, sauberEnv, schreibe } from './skriptHilfen'

const REPO = resolve(__dirname, '..', '..')
const START = join(REPO, 'scripts', 'pre-commit', 'start.mjs')
const LAUF_MS = 120_000

const m = (pfad: string, status = 'M', alt?: string) => ({ status, pfad, alt })

describe('@TA-043 Auswahl des Testlaufs', () => {
  it('@TA-043 eine Datei unter src/features/: betroffene Tests (dazu immer die Wächter)', () => {
    expect(waehleLauf([m('src/features/a/b.tsx')])).toMatchObject({ voll: false, quellen: ['src/features/a/b.tsx'], tests: [] })
  })
  it('@TA-043 neue Datei unter src/ zählt wie eine geänderte', () => {
    expect(waehleLauf([m('src/core/neu.ts', 'A')])).toMatchObject({ voll: false, quellen: ['src/core/neu.ts'] })
  })
  it('@TA-043 nur eine Testdatei: diese Testdatei', () => {
    for (const t of ['src/a/__tests__/x.test.tsx', 'src/a/x.spec.ts', 'scripts/__tests__/x.test.ts', 'tests/e2e/cloud/__tests__/x.test.ts', 'src/i18n/__tests__/x.test.ts', 'src/test/__tests__/x.test.ts']) {
      expect(waehleLauf([m(t)]), t).toMatchObject({ voll: false, tests: [t], quellen: [] })
    }
  })
  it.each([
    ['Konfiguration', 'vite.config.ts'], ['Konfiguration', 'vitest.config.ts'], ['Konfiguration', 'eslint.config.js'],
    ['Konfiguration', 'tsconfig.json'], ['Konfiguration', 'coverage-floors.json'], ['Konfiguration', 'src/a/x.config.ts'],
    ['package.json', 'package.json'], ['package-lock.json', 'package-lock.json'],
    ['Übersetzung', 'src/i18n/locales/de/common.json'], ['Übersetzung', 'src/i18n/index.ts'],
    ['supabase', 'supabase/migrations/20261224_001_x.sql'], ['supabase', 'supabase/functions/x/index.ts'],
    ['Testvorlage', 'src/test/factories.ts'], ['Testvorlage', 'src/test/setup.ts'], ['Testvorlage', 'src/core/match/__fixtures__/01.json'],
    ['Testhelfer', 'src/lib/pdf/__tests__/pdfText.ts'], ['Testhelfer', 'src/__tests__/helpers/h.tsx'], ['Testhelfer', 'scripts/__tests__/skriptHilfen.ts'],
    ['Testvorlage', 'src/test-data/mockTournament.ts'], ['Testvorlage', 'src/a/matchFixtures.ts'],
    ['unbekannt außerhalb src', 'index.html'], ['unbekannt außerhalb src', 'public/favicon.svg'], ['unbekannt außerhalb src', '.husky/pre-commit'],
    ['unbekannt außerhalb src', '.github/workflows/ci.yml'], ['unbekannt außerhalb src', 'scripts/pre-commit/auswahl.mjs'],
    ['unbekannt außerhalb src', 'tests/meta/mvp-kennungen.json'],
    ['Hilfsdatei der Playwright-Tests', 'tests/e2e/cloud/testData.ts'], ['Hilfsdatei der Playwright-Tests', 'tests/e2e/helpers/test-fixtures.ts'],
    ['Hilfsdatei der Playwright-Tests', 'tests/e2e/cloud/turniertag/steps/d1.ts'], ['unter cloud/__tests__', 'tests/e2e/cloud/__tests__/bild.png'],
    ['Skript', 'scripts/visual-metrics/messen.mjs'], ['andere Datei unter public', 'public/THIRD_PARTY_NOTICES.html'],
  ])('@TA-043 %s (%s): voller Lauf', (_art, pfad) => {
    const lauf = waehleLauf([m('src/features/a/b.tsx'), m(pfad)])
    expect(lauf.voll).toBe(true)
    expect(lauf.grund).toContain(pfad)
  })
  it('@TA-043 gelöschte oder umbenannte Datei unter src/: voller Lauf', () => {
    expect(waehleLauf([m('src/a/b.ts', 'D')]).voll).toBe(true)
    expect(waehleLauf([m('src/a/neu.ts', 'R', 'src/a/alt.ts')]).voll).toBe(true)
    expect(waehleLauf([m('docs/neu.md', 'R', 'src/a/alt.md')]).voll).toBe(true)
    expect(waehleLauf([m('src/a/__tests__/x.test.ts', 'D')]).voll).toBe(true)
  })
  it('@TA-043 nicht bestimmbar: Merge, nichts vorgemerkt, unbekannter Status: voller Lauf', () => {
    expect(waehleLauf([m('src/a/b.ts')], { merge: true }).voll).toBe(true)
    expect(waehleLauf([]).voll).toBe(true)
    expect(waehleLauf([m('src/a/b.ts', 'T')]).voll).toBe(true)
  })
  it('@TA-043 Gegenbeispiel: nur Doku geändert, die Wächter genügen', () => {
    expect(waehleLauf([m('docs/x.png', 'A'), m('README.md'), m('.claude/conventions/LAYERING.md'), m('docs/alt.md', 'D'), m('src/design-tokens/README.md')])).toMatchObject({ voll: false, quellen: [], tests: [] })
  })
  it.each([
    'tests/e2e/flows/smoke.spec.ts', 'tests/e2e/cockpit.spec.ts', 'tests/e2e/visual/__screenshots__/visual-desktop/a.spec.ts/admin.png',
    'public/THIRD_PARTY_NOTICES.txt', 'public/lizenzen/ISC-Lucide.txt', 'scripts/visual-metrics/ansichten.json',
  ])('@TA-043 %s neu oder geändert: die Wächter genügen; gelöscht oder umbenannt: voller Lauf', (pfad) => {
    for (const status of ['A', 'M']) expect(waehleLauf([m(pfad, status)]), status).toMatchObject({ voll: false, quellen: [], tests: [] })
    expect(waehleLauf([m(pfad, 'D')]).voll).toBe(true)
    expect(waehleLauf([m(pfad, 'R', `${pfad}.alt`)]).voll).toBe(true)
    // neben einer Quelldatei bleibt es bei deren Tests
    expect(waehleLauf([m(pfad), m('src/a/b.ts')])).toMatchObject({ voll: false, quellen: ['src/a/b.ts'], tests: [] })
  })
  it('@TA-043 die Dateiliste aus git -z: Umbenennung, Leerzeichen, Umlaute, eckige Klammern', () => {
    expect(leseVorgemerkte('M\0src/a b/ü [x].ts\0R087\0src/alt.ts\0src/neu.ts\0D\0docs/z.md\0')).toEqual([
      { status: 'M', pfad: 'src/a b/ü [x].ts' }, { status: 'R', pfad: 'src/neu.ts', alt: 'src/alt.ts' }, { status: 'D', pfad: 'docs/z.md' },
    ])
  })
})

const ordner: string[] = []
afterEach(() => { for (const o of ordner.splice(0)) rmSync(o, { recursive: true, force: true }) })

const HANDLISTE = 'scripts/pre-commit/waechter-tests.txt'
/** Test, der eine Datei vom Datenträger liest (Wächter ohne Eintrag). */
const leser = (name: string, datei: string, inhalt: string) =>
  `import { expect, it } from 'vitest'\nimport { readFileSync } from 'node:fs'\nit('${name}', () => expect(readFileSync('${datei}', 'utf8')).toContain('${inhalt}'))\n`

/** Wegwerf-Repo mit zwei Quellen, je einem Test, einem Wächter und dem echten Haken-Skript als pre-commit. */
function aufbau() {
  // aufgelöst wie process.cwd() im Haken (macOS: /var → /private/var)
  const wurzel = realpathSync(mkdtempSync(join(tmpdir(), 'precommit ü-')))
  ordner.push(wurzel)
  git(wurzel, 'init', '-q', '-b', 'main')
  symlinkSync(join(REPO, 'node_modules'), join(wurzel, 'node_modules'))
  schreibe(wurzel, '.gitignore', 'node_modules\n')
  schreibe(wurzel, 'package.json', JSON.stringify({ name: 'probe', private: true, type: 'module', scripts: { test: 'vitest' } }))
  schreibe(wurzel, 'vitest.config.mjs', "export default { test: { include: ['src/**/*.test.ts'] } }\n")
  const test = (name: string, quelle: string) =>
    `import { expect, it } from 'vitest'\nimport { wert } from '${quelle}'\nit('${name}', () => expect(wert).toBe(1))\n`
  schreibe(wurzel, 'src/a.ts', 'export const wert = 1\n')
  schreibe(wurzel, 'src/b.ts', 'export const wert = 1\n')
  // über einen Zwischenschritt und dynamisch: der Importbaum muss beides finden
  schreibe(wurzel, 'src/mitte.ts', "export const wert = (await import('./a')).wert\n")
  schreibe(wurzel, 'src/a.test.ts', test('a', './mitte'))
  schreibe(wurzel, 'src/b [x].test.ts', test('b', './b'))
  schreibe(wurzel, 'docs/x.md', 'ok\n')
  schreibe(wurzel, 'src/waechter.test.ts', leser('wache', 'docs/x.md', 'ok'))
  schreibe(wurzel, 'src/hand.test.ts', "import { expect, it } from 'vitest'\nit('hand', () => expect(1).toBe(1))\n")
  schreibe(wurzel, HANDLISTE, '# Kommentar\nsrc/hand.test.ts\n')
  git(wurzel, 'add', '-A')
  git(wurzel, 'commit', '-q', '-m', 'grund')
  schreibe(wurzel, 'haken/pre-commit', `#!/bin/sh\nexec node "${START}"\n`)
  spawnSync('chmod', ['+x', join(wurzel, 'haken/pre-commit')])
  git(wurzel, 'config', 'core.hooksPath', join(wurzel, 'haken'))
  return wurzel
}

/** git commit mit Haken; ohne die Variablen des äußeren Testlaufs. */
function commit(wurzel: string) {
  const env = Object.fromEntries(Object.entries(sauberEnv(wurzel)).filter(([k]) => !k.startsWith('VITEST')))
  git(wurzel, 'add', '-A', '--', 'src', 'docs')
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'x'], { cwd: wurzel, encoding: 'utf8', env })
  return { status: r.status, text: r.stdout + r.stderr }
}
const kopf = (wurzel: string) => git(wurzel, 'rev-parse', 'HEAD').stdout.trim()

describe('@TA-043 Ablauf beim Einchecken', () => {
  it('@TA-043 betroffene Tests über den Importbaum und die Wächter; die Ausgabe nennt Lauf, Grund und Anzahl', () => {
    const w = aufbau()
    schreibe(w, 'src/a.ts', 'export const wert = 1 // neu\n')
    const r = commit(w)
    expect(r.status, r.text).toBe(0)
    expect(r.text).toContain('betroffene Tests')
    expect(r.text).toContain('3 Testdateien')
    expect(r.text).not.toContain('b [x].test.ts')
  }, LAUF_MS)

  it('@TA-043 ist ein betroffener Test rot, wird nicht eingecheckt', () => {
    const w = aufbau()
    const vorher = kopf(w)
    schreibe(w, 'src/a.ts', 'export const wert = 2\n')
    const r = commit(w)
    expect(r.status, r.text).not.toBe(0)
    expect(kopf(w)).toBe(vorher)
    expect(r.text).toContain('a.test.ts')
  }, LAUF_MS)

  it('@TA-043 eine Datei, für die sich kein Test bestimmen lässt: voller Lauf', () => {
    const w = aufbau()
    schreibe(w, 'src/ohneTest.ts', 'export const x = 1\n')
    const r = commit(w)
    expect(r.status, r.text).toBe(0)
    expect(r.text).toContain('voller Testlauf')
    expect(r.text).toContain('src/ohneTest.ts')
    expect(r.text).toContain('4 Testdateien')
  }, LAUF_MS)

  it('@TA-043 scheitert die Auswahl, läuft der volle Lauf und ein roter Test darin lehnt den Commit ab', () => {
    const w = aufbau()
    rmSync(join(w, HANDLISTE))
    schreibe(w, 'src/b.ts', 'export const wert = 2\n')
    const r = commit(w)
    expect(r.status, r.text).not.toBe(0)
    expect(r.text).toContain('voller Testlauf')
  }, LAUF_MS)
})

describe('@TA-043 Ablauf: nicht bestimmbar und Zwischenspeicher', () => {
  it('@TA-043 eine Datei, die beim ersten Versuch fehlte, gilt danach nicht als weiter fehlend (Zwischenspeicher)', () => {
    const w = aufbau()
    schreibe(w, 'src/dyn.test.ts', "import { expect, it } from 'vitest'\nit('spaet', async () => { const m = await import('./spaet'); expect(m.wert).toBe(1) })\n")
    schreibe(w, 'src/b.ts', 'export const wert = 1 // neu\n')
    const erster = commit(w)
    expect(erster.status, erster.text).not.toBe(0)
    schreibe(w, 'src/spaet.ts', 'export const wert = 1\nexport const name = "n"\n')
    schreibe(w, 'src/name.test.ts', "import { expect, it } from 'vitest'\nimport { name } from './spaet'\nit('name', () => expect(name).toBe('n'))\n")
    const zweiter = commit(w)
    expect(zweiter.status, zweiter.text).toBe(0)
    const vorher = kopf(w)
    schreibe(w, 'src/spaet.ts', 'export const wert = 2\nexport const name = "n"\n')
    const dritter = commit(w)
    expect(dritter.status, dritter.text).not.toBe(0)
    expect(kopf(w)).toBe(vorher)
    expect(dritter.text).toContain('dyn.test.ts')
  }, LAUF_MS)

  it('@TA-043 lässt sich die Auswahl gar nicht bestimmen, nennt die Ausgabe keine erfundene Anzahl', () => {
    const w = aufbau()
    schreibe(w, 'vitest.config.mjs', 'export default {\n')
    schreibe(w, 'src/b.ts', 'export const wert = 1 // neu\n')
    const r = commit(w)
    expect(r.status, r.text).not.toBe(0)
    expect(r.text).toContain('Auswahl gescheitert')
    expect(r.text).not.toContain('unbekannt')
  }, LAUF_MS)
})

describe('@TA-044 Wächter beim Lauf erkennen', () => {
  const nurDoku = [m('docs/x.md')]

  it('@TA-044 ein neuer Test, der Dateien liest, läuft ohne Eintrag bei jedem Einchecken mit', () => {
    const w = aufbau()
    schreibe(w, 'src/neu.test.ts', leser('neu', 'docs/y.md', 'ok'))
    schreibe(w, 'docs/y.md', 'ok\n')
    expect(commit(w).status).toBe(0)
    schreibe(w, 'docs/y.md', 'kaputt\n')
    const r = commit(w)
    expect(r.status, r.text).not.toBe(0)
    expect(r.text).toContain('neu.test.ts')
    expect(r.text).toContain('betroffene Tests')
  }, LAUF_MS)

  it('@TA-044 erkannte Wächter und Handliste laufen zusammen', async () => {
    const lauf = await plane(aufbau(), nurDoku)
    expect(lauf).toMatchObject({ voll: false, dateien: ['src/hand.test.ts', 'src/waechter.test.ts'], anzahl: 2 })
  }, LAUF_MS)

  it('@TA-044 toter Eintrag auf der Handliste: voller Lauf, der ihn nennt', async () => {
    const w = aufbau()
    schreibe(w, HANDLISTE, 'src/weg.test.ts\n')
    const lauf = await plane(w, nurDoku)
    expect(lauf).toMatchObject({ voll: true, anzahl: 4 })
    expect(lauf.grund).toContain('src/weg.test.ts')
  }, LAUF_MS)

  it('@TA-044 die Erkennung findet keinen Wächter oder bricht ab: voller Lauf mit Anzahl', async () => {
    const w = aufbau()
    expect(await plane(w, nurDoku, { erkenne: () => false })).toMatchObject({ voll: true, anzahl: 4 })
    const abbruch = await plane(w, nurDoku, { erkenne: () => { throw new Error('Lesefehler') } })
    expect(abbruch).toMatchObject({ voll: true, anzahl: 4 })
    expect(abbruch.grund).toContain('Lesefehler')
  }, LAUF_MS)
})

describe('@TA-043 der Haken des Repos', () => {
  const haken = readFileSync(join(REPO, '.husky', 'pre-commit'), 'utf8')
  it('@TA-043 ruft die Auswahl statt des vollen Laufs, die übrigen Schritte laufen davor wie bisher', () => {
    const stellen = ['npm run tokens:check', 'npm run terms:check', 'scripts/check-forbidden-terms.sh --staged', 'npx lint-staged', 'node scripts/pre-commit/start.mjs'].map((s) => haken.indexOf(s))
    expect(stellen).not.toContain(-1)
    expect([...stellen].sort((a, b) => a - b)).toEqual(stellen)
    expect(haken).not.toContain('npm run test')
    expect(haken.trimEnd().endsWith('node scripts/pre-commit/start.mjs')).toBe(true)
  })
})
