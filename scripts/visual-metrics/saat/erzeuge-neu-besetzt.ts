/**
 * Erzeuger der Saat `neu-besetzt` (@TM-165, PR B): dieselben Daten wie die Playwright-Probe `marke-neu-besetzt-tm165.spec.ts`
 * (`tests/e2e/helpers/neuBesetztTurnier.ts`), aber mit Zeit-Marken relativ zu „jetzt“, damit der Anstoß des Finales nie „überfällig“ ist.
 * Turnier-ID `tm165-neu-besetzt`, Zuschauer-Code `NEU165`. Neu erzeugen: `TZ=Europe/Berlin npx tsx scripts/visual-metrics/saat/erzeuge-neu-besetzt.ts`.
 * Testdaten für die Messung, wird nie von `src/` importiert.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ID, neuBesetztTurnier } from '../../../tests/e2e/helpers/neuBesetztTurnier'

const HIER = dirname(fileURLToPath(import.meta.url))
const turnier = neuBesetztTurnier({ date: '@heute', semis: '@jetzt-3600s', finale: '@jetzt+600s', platz3: '@jetzt+1800s', gesetzt: '@jetzt-300s' })
const vorlage = JSON.parse(readFileSync(join(HIER, 'arbeitsplatz-zwei-felder.json'), 'utf8')) as Record<string, unknown> & { localStorage?: unknown }
const saat = {
  formatVersion: 1,
  name: 'neu-besetzt',
  beschreibung: `Marke „neu besetzt“ (@TM-165): Finale und Spiel um Platz 3 nach einer Korrektur von Halbfinale 1 neu besetzt, nicht angepfiffen (${ID})`,
  localStorage: vorlage.localStorage ?? { 'app:consent': { necessary: true } },
  datenbanken: [{ name: 'hallenfussball', version: 1, store: 'cache', eintraege: { tournaments: [turnier] } }],
}
writeFileSync(join(HIER, 'neu-besetzt.json'), `${JSON.stringify(saat, null, 2)}\n`)
