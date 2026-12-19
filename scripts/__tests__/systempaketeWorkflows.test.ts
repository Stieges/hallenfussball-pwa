// @TA-041 (plattform/2026-10-03_testabdeckung-und-szenario-tests): Die Systempakete für den Browser werden in jedem
// CI-Lauf gefunden. Je Beispielzeile des Szenarios ein maßgeblicher Test, Ebene im Titel. Diese Datei: statische Prüfung der
// Workflow-Dateien und des Skripts. Das Verhalten des Skripts gegen echtes apt prüft systempaketeContainer.test.ts.
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
// @ts-expect-error -- ESM-Hilfsmodul ohne Typen
import { pruefeSkript as pruefeSkriptRoh, pruefeWorkflow as pruefeWorkflowRoh, zaehleAufrufe as zaehleRoh } from '../ci/systempaketePruefung.mjs'

const WURZEL = resolve(__dirname, '..', '..')
const WORKFLOWS = join(WURZEL, '.github', 'workflows')
const pruefeWorkflow = pruefeWorkflowRoh as (text: string, datei?: string) => string[]
const pruefeSkript = pruefeSkriptRoh as (text: string) => string[]
const zaehle = zaehleRoh as (text: string) => number
const dateien = readdirSync(WORKFLOWS).filter((d) => d.endsWith('.yml'))
const lies = (d: string) => readFileSync(join(WORKFLOWS, d), 'utf8')
const skript = readFileSync(join(WURZEL, 'scripts', 'ci', 'playwright-systempakete.sh'), 'utf8')
const AUFRUF = 'bash scripts/ci/playwright-systempakete.sh chromium "$CACHE_HIT"'
const schritt = (zeilen: string) => `    steps:\n      - name: Install\n        run: |\n${zeilen.split('\n').map((z) => `          ${z}`).join('\n')}\n`

describe('@TA-041 Workflow-Dateien', () => {
  it('@TA-041 „Dann ergänzt er vorher die fehlenden Ubuntu-Quellen und aktualisiert“ [Workflow-Datei]: keine Datei installiert Systempakete direkt', () => {
    expect(dateien.flatMap((d) => pruefeWorkflow(lies(d), d))).toEqual([])
  })

  it('@TA-041 „für jeden Job, der diese Pakete installiert, mit und ohne Treffer im Browser-Cache“ [Workflow-Datei]: ci (2), e2e-cloud, prod-smoke rufen das Skript; beide Zweige laufen darüber', () => {
    expect(zaehle(lies('ci.yml'))).toBe(2)
    expect(zaehle(lies('e2e-cloud.yml'))).toBe(1)
    expect(zaehle(lies('prod-smoke.yml'))).toBe(1)
    for (const d of ['ci.yml', 'e2e-cloud.yml', 'prod-smoke.yml']) {
      expect(lies(d)).toMatch(/playwright-systempakete\.sh \S+ \$CACHE_HIT/) // Cache-Treffer wird übergeben, kein eigener Zweig daneben
    }
  })

  it('@TA-041 „bricht der Schritt ab, statt weiterzulaufen“ [Workflow-Datei]: Schleife mit „exit 1“ nach dem letzten Versuch, „exit 0“ nur beim Erfolg (maßgeblich für den Abbruch ist der Container-Test)', () => {
    for (const d of ['ci.yml', 'e2e-cloud.yml', 'prod-smoke.yml']) {
      const text = lies(d)
      const aufrufe = zaehle(text)
      expect(text).toContain('bash -c "$CMD"')
      const beiErfolg = text.match(/then exit 0; fi/g)?.length ?? 0
      expect(beiErfolg).toBeGreaterThanOrEqual(aufrufe)
      expect(text.match(/\bexit 0\b/g)?.length).toBe(beiErfolg) // kein „exit 0“ im Fehlerfall
      expect(text.match(/Playwright-Install nach 3 Versuchen gescheitert"\n\s+exit 1/g)?.length).toBe(aufrufe)
    }
  })
})

describe('@TA-041 Skript', () => {
  it('@TA-041 „ergänzt er vorher die fehlenden Ubuntu-Quellen“, „nennt die gelesenen Paketquellen“, „bricht ab“ [Skript, statisch]: Update vor Installation, harte Fehler, beide Zweige', () => {
    expect(pruefeSkript(skript)).toEqual([])
  })
})

describe('@TA-041 Gegenbeispiele der Prüffunktionen (Umgehungen)', () => {
  it('@TA-041 Gegenbeispiel [Prüffunktion Workflow]: direkte Installation im Zweig „Cache-Fehlschlag“ wird erkannt', () => {
    const z = 'if [ "$H" = "true" ]; then CMD="bash scripts/ci/playwright-systempakete.sh chromium true"; else CMD="npx playwright install --with-deps chromium"; fi'
    expect(pruefeWorkflow(schritt(z))).toHaveLength(1)
  })
  it('@TA-041 Gegenbeispiel [Prüffunktion Workflow]: direktes „install-deps“ mit „;“ vor dem Update wird erkannt', () => {
    expect(pruefeWorkflow(schritt('CMD="sudo apt-get update; npx playwright install-deps chromium"'))).toHaveLength(1)
  })
  it('@TA-041 Gegenbeispiel [Prüffunktion Workflow]: unbenannter Schritt oder „name:“ nicht als erster Schlüssel wird erkannt', () => {
    expect(pruefeWorkflow('    steps:\n      - run: npx playwright install-deps chromium\n')).toHaveLength(1)
    expect(pruefeWorkflow('    steps:\n      - if: always()\n        name: X\n        run: npx playwright install-deps chromium\n')).toHaveLength(1)
  })
  it('@TA-041 Gegenbeispiel [Prüffunktion Workflow]: „install chromium --with-deps“ (Option hinter dem Browser) wird erkannt', () => {
    expect(pruefeWorkflow(schritt('npx playwright install chromium --with-deps'))).toHaveLength(1)
  })
  it('@TA-041 Gegenbeispiel [Prüffunktion Workflow]: verschluckter oder verketteter Skript-Aufruf wird erkannt', () => {
    expect(pruefeWorkflow(schritt(`${AUFRUF} || true`))).toHaveLength(1)
    expect(pruefeWorkflow(schritt(`CMD="bash scripts/ci/playwright-systempakete.sh chromium true; true"`))).toHaveLength(1)
  })
  it('@TA-041 Gegenbeispiel [Prüffunktion Workflow]: ein Kommentar über „install-deps“ ist keine Installation, der gültige Aufruf ist in Ordnung', () => {
    expect(pruefeWorkflow(schritt(`# install-deps erklärt\nCMD="bash scripts/ci/playwright-systempakete.sh chromium $CACHE_HIT"; if [ x ]; then LIMIT=1; fi`))).toEqual([])
  })
  it('@TA-041 Gegenbeispiel [Prüffunktion Skript]: fehlendes Update, Update nach Installation, „|| true“ und fehlende Ergänzung werden erkannt', () => {
    expect(pruefeSkript(skript.replace('apt-get update --error-on=any', 'true'))).not.toEqual([])
    expect(pruefeSkript(skript.replace('set -euo pipefail', ''))).not.toEqual([])
    expect(pruefeSkript(skript.replace(/(apt-get update --error-on=any)/, '$1 || true'))).not.toEqual([])
    expect(pruefeSkript(skript.replace(/universe/g, 'x'))).not.toEqual([])
    expect(pruefeSkript(`set -euo pipefail\nnpx playwright install-deps a\nnpx playwright install --with-deps a\napt-get update --error-on=any\n`)).toContain('Skript: Update steht nicht vor der Installation')
  })
})
