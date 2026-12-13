/**
 * Saat „K.-o.-Folgespiel angepfiffen“ (@SL-266; Plan Spiel fortsetzen, PR-9 Teil B): Testdaten für die Messung, keine Verhaltensänderung der App.
 * Frische Erzeugung gleich Datei, Turnier-Schema der App, Kennzahlen (Halbfinale 1 beendet, Spiel um Platz 3 auf Feld 2 läuft, Herkunft des Verlierers zeigt auf Halbfinale 1).
 * Titel: Ebene `[Saat]` (Datentest; die Verhaltenstests stehen in `useEndstandFortsetzen.koFolgespiel.test.tsx`).
 * Neu erzeugen: `TZ=Europe/Berlin npx tsx scripts/visual-metrics/saat/erzeuge-ko-folgespiel.ts`.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { TournamentSchema } from '../../../../src/core/models/schemas/TournamentSchema'
import { FAELLE, erzeugeDatei } from '../erzeuge-ko-folgespiel'
import { NEU_ERZEUGEN, vergleicheSaat } from '../saat-vergleich'

type Spiel = { id: string; matchNumber: number; field: number; matchStatus?: string; originA?: { kind: string; matchId?: string; role?: string } }
type Datei = { datenbanken: { store: string; eintraege: Record<string, unknown> }[] }
const lies = (name: string): Datei => JSON.parse(readFileSync(join(__dirname, '..', `${name}.json`), 'utf8')) as Datei
const spiele = (name: string): Spiel[] => (lies(name).datenbanken[0].eintraege.tournaments as { matches: Spiel[] }[])[0].matches
const NEU = 'TZ=Europe/Berlin npx tsx scripts/visual-metrics/saat/erzeuge-ko-folgespiel.ts'
const NAME = FAELLE[0].name
const ZWEI = FAELLE[1].name
const kopien = (name: string): { matchId: string; rejected: { code: string; detail: unknown }[] }[] => Object.values(lies(name).datenbanken.find((d) => d.store === 'matches')?.eintraege ?? {}) as { matchId: string; rejected: { code: string; detail: unknown }[] }[]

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

describe('Saat K.-o.-Folgespiel (@SL-266)', () => {
  it.each(FAELLE.map((f) => [f.name] as const))('[Saat] %s: die eingefrorene Datei entspricht einer frischen Erzeugung (sonst neu erzeugen)', (n) => {
    expect(vergleicheSaat(lies(n), frisch[n]).replace(NEU_ERZEUGEN, NEU)).toBe('')
  })

  it.each(FAELLE.map((f) => [f.name] as const))('[Saat] %s: das Turnier entspricht dem Schema der App', (n) => {
    const geladen = JSON.parse(JSON.stringify((lies(n).datenbanken[0].eintraege.tournaments as unknown[])[0]).replace(/"@heute"/g, '"2026-12-13"').replace(/"@jetzt[+-]\d+s"/g, '"2026-12-13T08:04:00.000Z"')) as unknown
    const r = TournamentSchema.safeParse(geladen)
    expect(r.success, r.success ? '' : JSON.stringify(r.error.issues.slice(0, 3))).toBe(true)
  })

  it('[Saat] @SL-266 Zeile 4: Halbfinale 1 (Feld 1) ist beendet, das Spiel um Platz 3 steht auf Feld 2, läuft, und sein Platz kommt als Verlierer aus Halbfinale 1', () => {
    const s = spiele(NAME)
    const halbfinale = s.find((m) => m.matchNumber === 13)
    const platzDrei = s.find((m) => m.matchNumber === 15)
    expect([halbfinale?.field, halbfinale?.matchStatus]).toEqual([1, 'finished'])
    expect([platzDrei?.field, platzDrei?.matchStatus]).toEqual([2, 'running'])
    expect(platzDrei?.originA).toMatchObject({ kind: 'matchResult', matchId: halbfinale?.id, role: 'loser' })
  })

  it('[Saat] @SL-267 Zeile 2: Spiel 13 läuft wieder, das eigene Fortsetzen liegt abgelehnt mit ALREADY_CONTINUED in der Ablehnungsliste, das Spiel um Platz 3 ist nicht angepfiffen', () => {
    const s = spiele(ZWEI)
    const halbfinale = s.find((m) => m.matchNumber === 13)
    expect(halbfinale?.matchStatus).toBe('running')
    expect(s.find((m) => m.matchNumber === 15)?.matchStatus).not.toBe('running')
    const abgelehnt = kopien(ZWEI).find((k) => k.matchId === halbfinale?.id.toLowerCase())?.rejected ?? []
    expect(abgelehnt).toMatchObject([{ code: 'INVALID_TRANSITION', detail: { reason: 'ALREADY_CONTINUED' } }])
  })
})
