/**
 * Saaten für den Arbeitsplatz (Plan „Arbeitsplatz – erste sichtbare Scheibe“, S-0b): Testdaten für die Messung, keine Verhaltensänderung der App.
 * Je eingefrorene Datei: frische Erzeugung gleich Datei, Turnier-Schema der App, Kennzahlen (Zustand, Felder, je laufendem Spiel genau eine
 * Engine-Kopie mit dem erwarteten Stand und Feld). Die Fälle sind Testwerte aus dem Plan, nicht aus dem Code.
 * Neu erzeugen: `TZ=Europe/Berlin npx tsx scripts/visual-metrics/saat/erzeuge-arbeitsplatz.ts`.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { TournamentSchema } from '../../../../src/core/models/schemas/TournamentSchema'
import { LANG_A, LANG_B } from '../erzeuge-saat'
import { FAELLE, erzeugeDatei, type ArbeitsplatzArt } from '../erzeuge-arbeitsplatz'
import { vergleicheSaat } from '../saat-vergleich'

type Spiel = { id: string; field: number; matchStatus: string; scoreA?: number; scoreB?: number; isFinal?: boolean; finalType?: string }
type Turnier = { id: string; lifecycleStatus?: string; fields: unknown[]; teams: { name: string }[]; matches: Spiel[] }
type Datei = { datenbanken: { store: string; eintraege: Record<string, unknown> }[]; kennzahlen: Record<string, unknown> }
const lies = (name: string): Datei => JSON.parse(readFileSync(join(__dirname, '..', `${name}.json`), 'utf8')) as Datei
const turnier = (name: string): Turnier => (lies(name).datenbanken[0].eintraege.tournaments as Turnier[])[0]
const kopien = (name: string): { matchId: string; confirmed: { type: string; teamId?: string }[]; ctx: { teamAId: string; teamBId: string } }[] =>
  Object.values(lies(name).datenbanken.find((d) => d.store === 'matches')?.eintraege ?? {}) as ReturnType<typeof kopien>
const FALL = (art: ArbeitsplatzArt) => FAELLE.find((f) => f.art === art)!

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

describe('Saat Arbeitsplatz (S-0b)', () => {
  it.each(FAELLE.map((f) => [f.name] as const))('%s: die eingefrorene Datei entspricht einer frischen Erzeugung (sonst neu erzeugen)', (name) => {
    expect(vergleicheSaat(lies(name), frisch[name])).toBe('')
  })

  it('Gegenbeispiel: ein geänderter Wert in der Datei macht den Vergleich rot', () => {
    const alt = lies('arbeitsplatz-zwei-felder')
    ;(alt.datenbanken[0].eintraege.tournaments as Turnier[])[0].teams[0].name = 'Anders'
    expect(vergleicheSaat(alt, frisch['arbeitsplatz-zwei-felder'])).toMatch(/teams\[0\]\.name/)
  })

  it.each(FAELLE.map((f) => [f.name] as const))('%s besteht das Turnier-Schema der App (mit aufgelösten Marken)', (name) => {
    const geladen = JSON.parse(JSON.stringify(turnier(name)).replace(/"@heute"/g, '"2026-12-08"').replace(/"@jetzt[+-]\d+s"/g, '"2026-12-08T08:04:00.000Z"')) as unknown
    const r = TournamentSchema.safeParse(geladen)
    expect(r.success, r.success ? '' : JSON.stringify(r.error.issues.slice(0, 3))).toBe(true)
  })

  it('@AB-036, @AB-034, @AB-035: zwei Felder, auf Feld 1 und Feld 2 läuft je ein Spiel, je Spiel genau eine Engine-Kopie mit dem erwarteten Stand', () => {
    const name = FALL('zwei-felder').name
    const t = turnier(name)
    expect(t.fields).toHaveLength(2)
    const laufend = t.matches.filter((m) => m.matchStatus === 'running')
    expect(laufend.map((m) => [m.field, m.scoreA, m.scoreB]).sort()).toEqual([[1, 2, 1], [2, 1, 0]])
    const k = kopien(name)
    for (const m of laufend) {
      expect(k.filter((x) => x.matchId === m.id.toLowerCase()), m.id).toHaveLength(1)
    }
    const tore = (feld: number): number => k.find((x) => x.matchId === laufend.find((m) => m.field === feld)?.id.toLowerCase())?.confirmed.filter((e) => e.type === 'GOAL').length ?? -1
    expect([tore(1), tore(2)]).toEqual([3, 1])
    expect(t.lifecycleStatus).not.toBe('finished')
  })

  it('@AB-036: lange Teamnamen sind dieselben wie in den übrigen Saaten (LANG_A, LANG_B)', () => {
    for (const f of FAELLE) { expect(turnier(f.name).teams.map((x) => x.name), f.name).toEqual(expect.arrayContaining([LANG_A, LANG_B])) }
  })

  it('@AB-045: Feld 1 läuft, Feld 2 hat kein laufendes Spiel (zwischen den Spielen: beendete davor, geplante danach)', () => {
    const name = FALL('feld2-ohne-spiel').name
    const t = turnier(name)
    expect(t.fields).toHaveLength(2)
    expect(t.matches.filter((m) => m.matchStatus === 'running').map((m) => m.field)).toEqual([1])
    const feld2 = t.matches.filter((m) => m.field === 2).map((m) => m.matchStatus)
    expect(feld2).not.toContain('running')
    expect(feld2).toContain('finished')
    expect(feld2.some((x) => x !== 'finished' && x !== 'running'), 'noch offene Spiele (ohne Status) folgen').toBe(true)
    const laufend = t.matches.find((m) => m.matchStatus === 'running')
    expect(kopien(name).filter((x) => x.matchId === laufend?.id.toLowerCase())).toHaveLength(1)
  })

  it('@AB-051 Z. 1, @AB-067: abgeschlossen (finished), alle Spiele beendet, Endstand des Finales 3:2', () => {
    const name = FALL('abgeschlossen').name
    const t = turnier(name)
    expect(t.lifecycleStatus).toBe('finished')
    expect(t.fields).toHaveLength(2)
    expect(t.matches.every((m) => m.matchStatus === 'finished')).toBe(true)
    const finale = t.matches.find((m) => m.finalType === 'final')
    expect([finale?.scoreA, finale?.scoreB]).toEqual([3, 2])
    expect(kopien(name)).toHaveLength(t.matches.length)
  })

  it('@AB-051 Z. 2, @AB-067: abgebrochen (cancelled), die ersten sechs Gruppenspiele beendet, der Rest offen, nichts läuft', () => {
    const name = FALL('abgebrochen').name
    const t = turnier(name)
    expect(t.lifecycleStatus).toBe('cancelled')
    expect(t.fields).toHaveLength(2)
    expect(t.matches.filter((m) => m.matchStatus === 'finished')).toHaveLength(6)
    expect(t.matches.filter((m) => m.matchStatus === 'running')).toHaveLength(0)
    expect(t.matches.filter((m) => m.matchStatus !== 'finished' && m.matchStatus !== 'running')).toHaveLength(t.matches.length - 6)
    expect(kopien(name)).toHaveLength(6)
  })

  it('jede Saat hat eigene Turnier-Kennung und eigenen Teilnahme-Code', () => {
    expect(new Set(FAELLE.map((f) => turnier(f.name).id)).size).toBe(FAELLE.length)
    expect(new Set(FAELLE.map((f) => lies(f.name).kennzahlen.shareCode)).size).toBe(FAELLE.length)
  })
})
