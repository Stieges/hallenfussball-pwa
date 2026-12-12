// @TA-041 (plattform/2026-10-03_testabdeckung-und-szenario-tests): Die Systempakete für den Browser werden in jedem
// CI-Lauf gefunden. Je Beispielzeile des Szenarios ein maßgeblicher Test; Ebene: Workflow-Datei (statische Prüfung).
// Das echte Verhalten auf dem Runner und „ein erneuter Start gilt nicht als Behebung“ belegt die CI selbst (Inspektion).
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
// @ts-expect-error -- ESM-Hilfsmodul ohne Typen
import { pruefeSystempakete } from '../ci/systempaketePruefung.mjs'

const WORKFLOWS = resolve(__dirname, '..', '..', '.github', 'workflows')
const dateien = readdirSync(WORKFLOWS).filter((d) => d.endsWith('.yml'))
const pruefe = pruefeSystempakete as (text: string, datei?: string) => string[]

const schritt = (zeile: string) => `    steps:\n      - name: Install\n        run: |\n          ${zeile}\n`

describe('@TA-041 Systempakete im CI-Lauf (Workflow-Dateien)', () => {
  it('@TA-041 „Dann aktualisiert er vorher die Paketlisten“ [Workflow-Datei]: jede Installation hat vorher apt-get update im selben Schritt', () => {
    const verstoesse = dateien.flatMap((d) => pruefe(readFileSync(join(WORKFLOWS, d), 'utf8'), d))
    expect(verstoesse.filter((v) => v.includes('ohne vorheriges'))).toEqual([])
  })

  it('@TA-041 „mit und ohne Treffer im Browser-Cache“ [Workflow-Datei]: beide Varianten (install-deps und --with-deps) stehen hinter dem Update', () => {
    const text = readFileSync(join(WORKFLOWS, 'ci.yml'), 'utf8')
    expect(text).toMatch(/CMD="sudo apt-get update && npx playwright install-deps/)
    expect(text).toMatch(/CMD="sudo apt-get update && npx playwright install --with-deps/)
    expect(pruefe(text, 'ci.yml')).toEqual([])
  })

  it('@TA-041 „für jeden Job, der diese Pakete installiert“ [Workflow-Datei]: ci, e2e-cloud und prod-smoke installieren sie und werden geprüft', () => {
    const mitInstallation = dateien.filter((d) => /playwright install(-deps| --with-deps)/.test(readFileSync(join(WORKFLOWS, d), 'utf8')))
    expect(mitInstallation).toEqual(expect.arrayContaining(['ci.yml', 'e2e-cloud.yml', 'prod-smoke.yml']))
    for (const d of mitInstallation) expect(pruefe(readFileSync(join(WORKFLOWS, d), 'utf8'), d)).toEqual([])
  })

  it('@TA-041 „bricht der Schritt mit dieser Meldung ab“ [Workflow-Datei]: das Update ist nirgends mit „|| true“ entschärft', () => {
    const verstoesse = dateien.flatMap((d) => pruefe(readFileSync(join(WORKFLOWS, d), 'utf8'), d))
    expect(verstoesse.filter((v) => v.includes('|| true'))).toEqual([])
  })

  it('@TA-041 Gegenbeispiel [Prüffunktion]: Installation ohne Update wird erkannt', () => {
    expect(pruefe(schritt('npx playwright install --with-deps chromium'), 'x.yml')).toHaveLength(1)
    expect(pruefe(schritt('npx playwright install-deps chromium'), 'x.yml')).toHaveLength(1)
  })

  it('@TA-041 Gegenbeispiel [Prüffunktion]: Update nach der Installation oder mit „|| true“ wird erkannt', () => {
    expect(pruefe(schritt('npx playwright install-deps chromium; sudo apt-get update'), 'x.yml')).toHaveLength(1)
    expect(pruefe(schritt('sudo apt-get update || true; npx playwright install-deps chromium'), 'x.yml')).toHaveLength(1)
  })

  it('@TA-041 Gegenbeispiel [Prüffunktion]: Update vor der Installation ist in Ordnung', () => {
    expect(pruefe(schritt('sudo apt-get update && npx playwright install-deps chromium'), 'x.yml')).toEqual([])
  })
})
