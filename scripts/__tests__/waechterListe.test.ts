// @TA-044: Ein Test, der andere Dateien direkt liest, findet sich nicht über den Importbaum. Der Haken erkennt ihn beim
// Lauf als Wächter-Test; was die Erkennung nicht sieht, steht auf der kurzen Handliste.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
// @ts-expect-error -- ESM-Hilfsmodul ohne Typen
import { alleTestdateien } from '../pre-commit/betroffen.mjs'
// @ts-expect-error -- ESM-Hilfsmodul ohne Typen
import { leseListe, liestDateien, toteEintraege } from '../pre-commit/waechter.mjs'
import { schreibe } from './skriptHilfen'

const REPO = resolve(__dirname, '..', '..')
const ordner: string[] = []
afterEach(() => { for (const o of ordner.splice(0)) rmSync(o, { recursive: true, force: true }) })
const temp = () => { const o = mkdtempSync(join(tmpdir(), 'waechter-')); ordner.push(o); return o }

describe('@TA-044 Erkennung und Handliste', () => {
  it('@TA-044 erkennt direktes Lesen, auch über einen Testhelfer', () => {
    const w = temp()
    schreibe(w, 'src/direkt.test.ts', "import { readFileSync } from 'node:fs'\n")
    schreibe(w, 'src/befehl.test.ts', "import { spawnSync } from 'child_process'\n")
    schreibe(w, 'src/dynamisch.test.ts', "const fs = await import('node:fs/promises')\n")
    schreibe(w, 'src/__tests__/helfer.ts', "import * as fs from 'fs'\nexport const lies = fs.readFileSync\n")
    schreibe(w, 'src/__tests__/indirekt.test.ts', "import { lies } from './helfer'\n")
    schreibe(w, 'src/kette.ts', "export * from './__tests__/helfer'\n")
    schreibe(w, 'src/kette.test.ts', "import { lies } from './kette'\n")
    schreibe(w, 'src/rein.ts', 'export const x = 1\n')
    schreibe(w, 'src/rein.test.ts', "import { x } from './rein'\n")
    const tests = ['src/direkt.test.ts', 'src/befehl.test.ts', 'src/dynamisch.test.ts', 'src/__tests__/indirekt.test.ts', 'src/kette.test.ts', 'src/rein.test.ts']
    expect(tests.filter((t) => liestDateien(w, t))).toEqual(tests.slice(0, -1))
  })

  it('@TA-044 ein Eintrag der Handliste, den es nicht mehr gibt, wird beim Namen genannt', () => {
    expect(toteEintraege(['src/a.test.ts', 'src/weg.test.ts'], ['src/a.test.ts', 'src/b.test.ts'])).toEqual(['src/weg.test.ts'])
    expect(toteEintraege([], ['src/a.test.ts'])).toEqual([])
  })

  it('@TA-044 im Repo: die Erkennung findet Wächter, und kein Eintrag der Handliste ist tot', async () => {
    const vorhanden: string[] = await alleTestdateien(REPO)
    expect(toteEintraege(leseListe(REPO), vorhanden), 'scripts/pre-commit/waechter-tests.txt: tote Einträge entfernen').toEqual([])
    expect(vorhanden.filter((t) => liestDateien(REPO, t))).toContain('scripts/__tests__/waechterListe.test.ts')
    // lesen über das Paket „eslint“: die Erkennung sieht das nicht
    expect(leseListe(REPO)).toEqual(expect.arrayContaining(['src/lib/pdf/surface/__tests__/lintGrenze.test.ts', 'src/i18n/__tests__/eslintSportTerms.test.ts']))
  }, 120_000)
})
