/**
 * Saaten für das hängende Spiel (@SL-264, @SL-276; Plan Spiel fortsetzen, PR-8): Testdaten für die Messung, keine Verhaltensänderung der App.
 * Je eingefrorene Datei: frische Erzeugung gleich Datei, Turnier-Schema der App, Kennzahlen (Spiel 9 läuft und ist früher angepfiffen als Spiel 11).
 * Titel: Kennung, Beispielzeile und Ebene `[Saat]` (Datentest; die Verhaltenstests stehen in `ManagementTab.haengend.test.tsx`).
 * Neu erzeugen: `TZ=Europe/Berlin npx tsx scripts/visual-metrics/saat/erzeuge-haengend.ts`.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { TournamentSchema } from '../../../../src/core/models/schemas/TournamentSchema'
import { FAELLE, erzeugeDatei } from '../erzeuge-haengend'
import { NEU_ERZEUGEN, vergleicheSaat } from '../saat-vergleich'

type Spiel = { id: string; matchNumber: number; matchStatus?: string; actualStart?: string }
type Kopie = { matchId: string; confirmed: { type: string; at: number | string }[] }
type Datei = { datenbanken: { store: string; eintraege: Record<string, unknown> }[]; kennzahlen: Record<string, unknown> }
const lies = (name: string): Datei => JSON.parse(readFileSync(join(__dirname, '..', `${name}.json`), 'utf8')) as Datei
const turnier = (name: string): { matches: Spiel[] } => (lies(name).datenbanken[0].eintraege.tournaments as { matches: Spiel[] }[])[0]
const kopien = (name: string): Kopie[] => Object.values(lies(name).datenbanken.find((d) => d.store === 'matches')?.eintraege ?? {}) as Kopie[]
const NEU = 'TZ=Europe/Berlin npx tsx scripts/visual-metrics/saat/erzeuge-haengend.ts'
/** „@jetzt-ms-2100000“ = vor 2100 s angepfiffen; größer = früher */
const anpfiffVorMs = (n: string, nummer: number): number => {
  const spiel = turnier(n).matches.find((m) => m.matchNumber === nummer)
  const at = kopien(n).find((k) => k.matchId === spiel?.id.toLowerCase())?.confirmed.find((e) => e.type === 'MATCH_START')?.at
  return Number(/^@jetzt-ms-(\d+)$/.exec(String(at))?.[1])
}

let frisch: Record<string, Record<string, unknown>>
let zeitzoneAlt: string | undefined
beforeAll(async () => {
  zeitzoneAlt = process.env.TZ
  process.env.TZ = 'Europe/Berlin'
  frisch = {}
  for (const fall of FAELLE) { frisch[fall.name] = await erzeugeDatei(fall) }
})
afterAll(() => {
  if (zeitzoneAlt === undefined) { delete process.env.TZ } else { process.env.TZ = zeitzoneAlt }
})

describe('Saat hängendes Spiel (@SL-264, @SL-276)', () => {
  it.each(FAELLE.map((f) => [f.name] as const))('[Saat] %s: die eingefrorene Datei entspricht einer frischen Erzeugung (sonst neu erzeugen)', (n) => {
    expect(vergleicheSaat(lies(n), frisch[n]).replace(NEU_ERZEUGEN, NEU)).toBe('')
  })

  it.each(FAELLE.map((f) => [f.name] as const))('[Saat] %s: das Turnier entspricht dem Schema der App', (n) => {
    const geladen = JSON.parse(JSON.stringify((lies(n).datenbanken[0].eintraege.tournaments as unknown[])[0]).replace(/"@heute"/g, '"2026-12-09"').replace(/"@jetzt[+-]\d+s"/g, '"2026-12-09T08:04:00.000Z"')) as unknown
    const r = TournamentSchema.safeParse(geladen)
    expect(r.success, r.success ? '' : JSON.stringify(r.error.issues.slice(0, 3))).toBe(true)
  })

  it('[Saat] @SL-264 Zeile 2 / @SL-276 Zeile 2: Spiel 9 läuft seit 35 Minuten, Spiel 11 läuft seit 5 Minuten – Spiel 9 wurde früher angepfiffen', () => {
    const laufend = turnier('haengend-laeuft').matches.filter((m) => m.matchStatus === 'running').map((m) => m.matchNumber)
    expect(laufend).toEqual([9, 11])
    expect(anpfiffVorMs('haengend-laeuft', 9)).toBe(35 * 60_000)
    expect(anpfiffVorMs('haengend-laeuft', 11)).toBeLessThan(anpfiffVorMs('haengend-laeuft', 9))
  })

  it('[Saat] @SL-264: jedes angepfiffene Spiel trägt den Anpfiff laut Server (`actualStart`), Spiel 9 früher als Spiel 11 – so erkennt ein Gerät das hängende Spiel ohne geladene Engine', () => {
    const t = turnier('haengend-laeuft').matches
    const sek = (nr: number): number => Number(/^@jetzt(-\d+)s$/.exec(t.find((m) => m.matchNumber === nr)?.actualStart ?? '')?.[1])
    expect(sek(9)).toBe(-35 * 60)
    expect(sek(11)).toBeGreaterThan(sek(9))
    expect(t.find((m) => m.matchNumber === 12)?.actualStart).toBeUndefined()
  })

  it('[Saat] @SL-276 Zeile 3: Spiel 9 läuft noch, Spiel 11 ist beendet und später angepfiffen', () => {
    const t = turnier('haengend-beendet').matches
    expect(t.find((m) => m.matchNumber === 9)?.matchStatus).toBe('running')
    expect(t.find((m) => m.matchNumber === 11)?.matchStatus).toBe('finished')
    expect(anpfiffVorMs('haengend-beendet', 11)).toBeLessThan(anpfiffVorMs('haengend-beendet', 9))
  })

  it('[Saat] @FU-133: Spiel 11 ist beendet und nach ihm ist auf demselben Feld nichts angepfiffen – „Wieder öffnen“ bleibt möglich', () => {
    const t = turnier('wieder-oeffnen').matches
    const sp11 = t.find((m) => m.matchNumber === 11)
    expect(sp11?.matchStatus).toBe('finished')
    // alle Spiele stehen auf einem Feld; nach Spiel 11 ist keines angepfiffen
    const spaeter = t.filter((m) => m.matchNumber > 11 && m.actualStart !== undefined)
    expect(spaeter).toEqual([])
  })

  it('Gegenbeispiel: ein geänderter Wert in der Datei macht den Vergleich rot, die Meldung nennt den Befehl dieser Saat', () => {
    const alt = lies('haengend-laeuft')
    ;(alt.datenbanken[0].eintraege.tournaments as { teams: { name: string }[] }[])[0].teams[0].name = 'Anders'
    const meldung = vergleicheSaat(alt, frisch['haengend-laeuft']).replace(NEU_ERZEUGEN, NEU)
    expect(meldung).toContain(NEU)
  })
})
