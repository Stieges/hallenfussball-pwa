/**
 * Saaten für den Arbeitsplatz (Plan „Arbeitsplatz – erste sichtbare Scheibe“, S-0b): Testdaten für die Messung, keine Verhaltensänderung der App.
 * Je eingefrorene Datei: frische Erzeugung gleich Datei, Turnier-Schema der App, Kennzahlen (Zustand, Felder, je laufendem Spiel genau eine
 * Engine-Kopie mit dem erwarteten Stand, Restzeit und Feld). Die Fälle sind Testwerte aus dem Record, nicht aus dem Code.
 * Titel: Kennung, Beispielzeile und Ebene `[Saat]` (Datentest; die Verhaltenstests der Ansicht kommen mit PR-A und PR-C).
 * Neu erzeugen: `TZ=Europe/Berlin npx tsx scripts/visual-metrics/saat/erzeuge-arbeitsplatz.ts`.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { TournamentSchema } from '../../../../src/core/models/schemas/TournamentSchema'
import { LANG_A, LANG_B } from '../erzeuge-saat'
import { FAELLE, erzeugeDatei, type ArbeitsplatzArt } from '../erzeuge-arbeitsplatz'
import { NEU_ERZEUGEN, vergleicheSaat } from '../saat-vergleich'

type Seite = { kind: string; teamId?: string }
type Spiel = { id: string; field: number; scheduledTime?: string; matchStatus?: string; scoreA?: number; scoreB?: number; finalType?: string; slotA: Seite; slotB: Seite }
type Turnier = { id: string; lifecycleStatus?: string; fields: unknown[]; teams: { id: string; name: string }[]; matches: Spiel[] }
type Kopie = { matchId: string; confirmed: { type: string; at: number | string }[] }
type Datei = { datenbanken: { store: string; eintraege: Record<string, unknown> }[]; kennzahlen: Record<string, unknown> }
const lies = (name: string): Datei => JSON.parse(readFileSync(join(__dirname, '..', `${name}.json`), 'utf8')) as Datei
const turnier = (name: string): Turnier => (lies(name).datenbanken[0].eintraege.tournaments as Turnier[])[0]
const kopien = (name: string): Kopie[] => Object.values(lies(name).datenbanken.find((d) => d.store === 'matches')?.eintraege ?? {}) as Kopie[]
const NEU = 'TZ=Europe/Berlin npx tsx scripts/visual-metrics/saat/erzeuge-arbeitsplatz.ts'
const name = (art: ArbeitsplatzArt): string => {
  const fall = FAELLE.find((f) => f.art === art)
  if (fall === undefined) { throw new Error(`Fall ${art} fehlt`) }
  return fall.name
}
const laufend = (n: string): Spiel[] => turnier(n).matches.filter((m) => m.matchStatus === 'running')
const feld = (n: string, f: number): Spiel | undefined => laufend(n).find((m) => m.field === f)
/** Restzeit in Sekunden aus dem MATCH_START der Engine-Kopie („@jetzt-ms-300000“ = vor 300 s angepfiffen), Spieldauer 10 Minuten */
const restzeitSekunden = (n: string, spiel: Spiel | undefined): number => {
  const start = kopien(n).find((k) => k.matchId === spiel?.id.toLowerCase())?.confirmed.find((e) => e.type === 'MATCH_START')?.at
  const vergangen = Number(/^@jetzt-ms-(\d+)$/.exec(String(start))?.[1]) / 1000
  return 600 - vergangen
}
const offen = (m: Spiel): boolean => m.matchStatus !== 'finished' && m.matchStatus !== 'running'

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
  it.each(FAELLE.map((f) => [f.name] as const))('%s: die eingefrorene Datei entspricht einer frischen Erzeugung (sonst neu erzeugen)', (n) => {
    expect(vergleicheSaat(lies(n), frisch[n]).replace(NEU_ERZEUGEN, NEU)).toBe('')
  })

  it('Gegenbeispiel: ein geänderter Wert in der Datei macht den Vergleich rot, die Meldung nennt den Befehl dieser Saat', () => {
    const alt = lies('arbeitsplatz-zwei-felder')
    ;(alt.datenbanken[0].eintraege.tournaments as Turnier[])[0].teams[0].name = 'Anders'
    const meldung = vergleicheSaat(alt, frisch['arbeitsplatz-zwei-felder']).replace(NEU_ERZEUGEN, NEU)
    expect(meldung).toMatch(/teams\[0\]\.name/)
    expect(meldung).toContain(NEU)
    expect(meldung).not.toContain('SAAT_NEU=1')
  })

  it.each(FAELLE.map((f) => [f.name] as const))('%s besteht das Turnier-Schema der App (mit aufgelösten Marken)', (n) => {
    const geladen = JSON.parse(JSON.stringify(turnier(n)).replace(/"@heute"/g, '"2026-12-08"').replace(/"@jetzt[+-]\d+s"/g, '"2026-12-08T08:04:00.000Z"')) as unknown
    const r = TournamentSchema.safeParse(geladen)
    expect(r.success, r.success ? '' : JSON.stringify(r.error.issues.slice(0, 3))).toBe(true)
  })

  it('@AB-034 Z. 3 [Saat]: zwei Felder, auf beiden läuft ein Spiel; Stand und Restzeit je Feld, je Spiel genau eine Engine-Kopie mit den Toren des Stands', () => {
    const n = name('zwei-felder')
    expect(turnier(n).fields).toHaveLength(2)
    expect(laufend(n)).toHaveLength(2)
    const [f1, f2] = [feld(n, 1), feld(n, 2)]
    expect([f1?.scoreA, f1?.scoreB, restzeitSekunden(n, f1)]).toEqual([2, 1, 300])
    expect([f2?.scoreA, f2?.scoreB, restzeitSekunden(n, f2)]).toEqual([1, 0, 480])
    for (const m of laufend(n)) { expect(kopien(n).filter((k) => k.matchId === m.id.toLowerCase()), m.id).toHaveLength(1) }
    const tore = (m: Spiel | undefined): number => kopien(n).find((k) => k.matchId === m?.id.toLowerCase())?.confirmed.filter((e) => e.type === 'GOAL').length ?? -1
    expect([tore(f1), tore(f2)]).toEqual([3, 1])
  })

  it('@AB-034 Z. 2 [Saat]: Feld 1 läuft mit 1 : 0 bei 4:10 Restzeit, auf Feld 2 steht das nächste Spiel bereit (zwischen den Spielen, Beginn in drei Minuten)', () => {
    const n = name('feld2-zwischen-spielen')
    const f1 = feld(n, 1)
    expect(laufend(n)).toHaveLength(1)
    expect([f1?.scoreA, f1?.scoreB, restzeitSekunden(n, f1)]).toEqual([1, 0, 250])
    const feld2 = turnier(n).matches.filter((m) => m.field === 2)
    expect(feld2.some((m) => m.matchStatus === 'finished')).toBe(true)
    const beginn = feld2.filter(offen).map((m) => Number(/([+-]\d+)s$/.exec(String(m.scheduledTime))?.[1]))
    expect(Math.min(...beginn)).toBe(180)
    expect(kopien(n).filter((k) => k.matchId === f1?.id.toLowerCase())).toHaveLength(1)
  })

  it('@AB-035 [Saat]: zwei Felder, und Feld 2 hat ein eigenes laufendes Spiel (Feldwahl und Neuladen sind prüfbar)', () => {
    const n = name('zwei-felder')
    expect(turnier(n).fields).toHaveLength(2)
    expect(feld(n, 2)).toBeDefined()
    expect(feld(n, 1)).toBeDefined()
  })

  it('@AB-036 Z. 3 [Saat]: zwei Felder, auf beiden läuft ein Spiel (die Wahl „zuletzt gesehen“ setzt der Test der Ansicht)', () => {
    const n = name('zwei-felder')
    expect(laufend(n).map((m) => m.field).sort()).toEqual([1, 2])
    expect(turnier(n).lifecycleStatus).not.toBe('finished')
  })

  it('@AB-036 Z. 2 [Saat]: auf Feld 2 läuft ein Spiel, auf Feld 1 keins', () => {
    const n = name('feld1-zwischen-spielen')
    expect(turnier(n).fields).toHaveLength(2)
    expect(laufend(n).map((m) => m.field)).toEqual([2])
    expect(turnier(n).matches.filter((m) => m.field === 1).some(offen)).toBe(true)
    expect(kopien(n).filter((k) => k.matchId === feld(n, 2)?.id.toLowerCase())).toHaveLength(1)
  })

  it('@AB-036 Z. 4 [Saat]: zwei Felder, auf keinem läuft ein Spiel, das Turnier ist nicht abgeschlossen', () => {
    const n = name('kein-spiel-laeuft')
    const t = turnier(n)
    expect(t.fields).toHaveLength(2)
    expect(laufend(n)).toHaveLength(0)
    expect(t.lifecycleStatus).not.toBe('finished')
    expect(t.lifecycleStatus).not.toBe('cancelled')
    expect(t.matches.some(offen)).toBe(true)
    expect(t.matches.some((m) => m.matchStatus === 'finished')).toBe(true)
  })

  it('@AB-038 Gegeben [Saat]: in jedem laufenden Spiel aller Fälle spielt ein Team mit langem Namen (LANG_A oder LANG_B)', () => {
    let gesehen = 0
    for (const f of FAELLE) {
      const t = turnier(f.name)
      const namen = new Map(t.teams.map((x) => [x.id, x.name]))
      expect(t.teams.map((x) => x.name), f.name).toEqual(expect.arrayContaining([LANG_A, LANG_B]))
      for (const m of laufend(f.name)) {
        const beide = [namen.get(m.slotA.teamId ?? ''), namen.get(m.slotB.teamId ?? '')]
        expect(beide.some((x) => x === LANG_A || x === LANG_B), `${f.name} Spiel ${m.id}`).toBe(true)
        gesehen++
      }
    }
    expect(gesehen).toBe(5)
  })

  it('@AB-045 Z. 1 [Saat]: Feld 1 läuft (das Finale), auf Feld 2 steht kein Spiel mehr an (alle Spiele von Feld 2 beendet)', () => {
    const n = name('feld2-ohne-spiel')
    const t = turnier(n)
    expect(t.fields).toHaveLength(2)
    expect(laufend(n).map((m) => [m.field, m.finalType])).toEqual([[1, 'final']])
    const feld2 = t.matches.filter((m) => m.field === 2)
    expect(feld2.length).toBeGreaterThan(0)
    expect(feld2.every((m) => m.matchStatus === 'finished')).toBe(true)
    expect(kopien(n).filter((k) => k.matchId === laufend(n)[0]?.id.toLowerCase())).toHaveLength(1)
  })

  it('@AB-051 Z. 1 [Saat]: abgeschlossen (finished), alle Spiele beendet, Endstand des Finales 3:2', () => {
    const n = name('abgeschlossen')
    const t = turnier(n)
    expect(t.lifecycleStatus).toBe('finished')
    expect(t.fields).toHaveLength(2)
    expect(t.matches.every((m) => m.matchStatus === 'finished')).toBe(true)
    const finale = t.matches.find((m) => m.finalType === 'final')
    expect([finale?.scoreA, finale?.scoreB]).toEqual([3, 2])
    expect(kopien(n)).toHaveLength(t.matches.length)
  })

  it('@AB-051 Z. 2 [Saat]: abgebrochen (cancelled), die ersten sechs Gruppenspiele beendet, der Rest offen (`scheduled`), nichts läuft', () => {
    const n = name('abgebrochen')
    const t = turnier(n)
    expect(t.lifecycleStatus).toBe('cancelled')
    expect(t.fields).toHaveLength(2)
    expect(t.matches.filter((m) => m.matchStatus === 'finished')).toHaveLength(6)
    expect(t.matches.filter((m) => m.matchStatus === 'running')).toHaveLength(0)
    expect(t.matches.filter((m) => m.matchStatus === 'scheduled')).toHaveLength(t.matches.length - 6)
    expect(kopien(n)).toHaveLength(6)
  })

  it('@AB-067 Z. 2 [Saat]: für die Lage „Turnier abgeschlossen“ gibt es eine Saat mit Zustand finished und Endstand', () => {
    expect(turnier(name('abgeschlossen')).lifecycleStatus).toBe('finished')
  })

  it('@AB-067 Z. 3 [Saat]: für die Lage „Turnier abgebrochen“ gibt es eine Saat mit Zustand cancelled', () => {
    expect(turnier(name('abgebrochen')).lifecycleStatus).toBe('cancelled')
  })

  it('jede Saat hat eigene Turnier-Kennung und eigenen Teilnahme-Code', () => {
    expect(new Set(FAELLE.map((f) => turnier(f.name).id)).size).toBe(FAELLE.length)
    expect(new Set(FAELLE.map((f) => lies(f.name).kennzahlen.shareCode)).size).toBe(FAELLE.length)
  })
})
