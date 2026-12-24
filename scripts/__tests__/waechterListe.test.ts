// @TA-044: Ein Test, der andere Dateien direkt liest, findet sich nicht über den Importbaum. Er muss auf der Liste der
// Wächter-Tests stehen, sonst läuft er beim Einchecken nicht mit.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
// @ts-expect-error -- ESM-Hilfsmodul ohne Typen
import { alleTestdateien } from '../pre-commit/betroffen.mjs'
// @ts-expect-error -- ESM-Hilfsmodul ohne Typen
import { leseListe, liestDateien, vergleicheListe } from '../pre-commit/waechter.mjs'
import { schreibe } from './skriptHilfen'

const REPO = resolve(__dirname, '..', '..')
const ordner: string[] = []
afterEach(() => { for (const o of ordner.splice(0)) rmSync(o, { recursive: true, force: true }) })
const temp = () => { const o = mkdtempSync(join(tmpdir(), 'waechter-')); ordner.push(o); return o }

describe('@TA-044 Liste der Wächter-Tests', () => {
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

  it('@TA-044 ein fehlender Eintrag und ein toter Eintrag werden je beim Namen genannt', () => {
    const vorhanden = ['src/a.test.ts', 'src/b.test.ts', 'src/c.test.ts']
    expect(vergleicheListe(['src/a.test.ts'], ['src/a.test.ts', 'src/b.test.ts'], vorhanden)).toEqual({ fehlt: ['src/b.test.ts'], tot: [] })
    expect(vergleicheListe(['src/a.test.ts', 'src/weg.test.ts'], ['src/a.test.ts'], vorhanden)).toEqual({ fehlt: [], tot: ['src/weg.test.ts'] })
    // Gegenbeispiel: ein zusätzlich eingetragener, vorhandener Test ist erlaubt
    expect(vergleicheListe(['src/a.test.ts', 'src/c.test.ts'], ['src/a.test.ts'], vorhanden)).toEqual({ fehlt: [], tot: [] })
  })

  it('@TA-044 im Repo steht jeder Datei lesende Test auf der Liste, und kein Eintrag ist tot', async () => {
    const vorhanden: string[] = await alleTestdateien(REPO)
    const lesende = vorhanden.filter((t) => liestDateien(REPO, t))
    const stand = vergleicheListe(leseListe(REPO), lesende, vorhanden)
    expect(stand, 'scripts/pre-commit/waechter-tests.txt: fehlende Tests eintragen, tote Einträge entfernen').toEqual({ fehlt: [], tot: [] })
    expect(leseListe(REPO)).toContain('scripts/__tests__/waechterListe.test.ts')
  }, 120_000)
})
