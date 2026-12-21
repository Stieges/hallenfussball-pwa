/**
 * Erzeuger der Saaten für das hängende Spiel (@SL-264, @SL-276; Plan Spiel fortsetzen, PR-8; Testdaten für die Messung, keine Verhaltensänderung
 * der App). Ein Feld, 8 Teams (lange Namen `LANG_A`/`LANG_B`), 2 Gruppen, Finalrunde; Spiele 1 bis 8 und 10 sind beendet, Spiel 9 wurde vor 35 Minuten
 * angepfiffen und läuft noch (Abpfiff vergessen), danach wurde Spiel 11 angepfiffen:
 *  - `haengend-laeuft`: Spiel 11 läuft (seit 5 Minuten, 1:0)                                   (@SL-264 Zeile 2, @SL-276 Zeile 2)
 *  - `haengend-beendet`: Spiel 11 ist eben beendet (2:1, Endstand steht, „Spiel fortsetzen“)   (@SL-264 Zeile 2, @SL-276 Zeile 3)
 *  - `wiederOeffnen`: nichts hängt, Spiele 1 bis 11 sind lange beendet, Spiel 12 ist nicht angepfiffen: Spiel 11 hat „Wieder öffnen“ der Turnierleitung (@SL-075, @FU-133)
 * Das Turnier entsteht über die ECHTE Erzeugung (`TournamentCreationService.publish`); Stände entstehen über die echte Spiel-Engine (`wendeEngineAn`).
 * Das automatische Beenden ist aus, sonst beendete das Cockpit das vergessene Spiel 9 von selbst. Abhängigkeit: Datenbank-Gerüst und localStorage kommen aus
 * `hallencup-messlauf.json`. Neu erzeugen: `TZ=Europe/Berlin npx tsx scripts/visual-metrics/saat/erzeuge-haengend.ts`. Wird nie von `src/` importiert.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { TournamentCreationService } from '../../../src/core/services/TournamentCreationService'
import type { ITournamentRepository } from '../../../src/core/repositories/ITournamentRepository'
import { matchCopyKey } from '../../../src/core/match/client/matchCopy'
import { DEFAULT_MATCH_COCKPIT_SETTINGS, type Match, type Team, type Tournament } from '../../../src/types/tournament'
import { LANG_A, LANG_B, wendeEngineAn, type EngineKopie, type EreignisPlanEingabe } from './erzeuge-saat'

const HIER = dirname(fileURLToPath(import.meta.url))
const ZEIT = '2026-12-09T08:00:00.000Z'
const MINUTEN_JE_SPIEL = 10
const SEKUNDEN_JE_SLOT = (MINUTEN_JE_SPIEL + 2) * 60

export type HaengendArt = 'laeuft' | 'beendet' | 'wiederOeffnen'
export interface HaengendFall { art: HaengendArt; name: string; id: string; code: string; beschreibung: string }

export const FAELLE: HaengendFall[] = [
  { art: 'laeuft', name: 'haengend-laeuft', id: 'haengend-laeuft', code: 'HAEL26', beschreibung: 'Hängendes Spiel: ein Feld, Spiel 9 läuft seit 35 Minuten (Abpfiff vergessen), Spiel 11 läuft seit 5 Minuten (1:0); das Cockpit zeigt Spiel 11 mit der Zeile zu Spiel 9' },
  { art: 'beendet', name: 'haengend-beendet', id: 'haengend-beendet', code: 'HAEB26', beschreibung: 'Hängendes Spiel: ein Feld, Spiel 9 läuft seit 35 Minuten (Abpfiff vergessen), Spiel 11 ist eben beendet (2:1); das Cockpit zeigt Spiel 11 mit Endstand und „Spiel fortsetzen“ und die Zeile zu Spiel 9' },
  { art: 'wiederOeffnen', name: 'wieder-oeffnen', id: 'wieder-oeffnen', code: 'WIOE26', beschreibung: 'Wieder öffnen: ein Feld, die Spiele 1 bis 11 sind lange beendet (Spiel 11 mit 2:1), Spiel 12 ist nicht angepfiffen; das Cockpit zeigt Spiel 11 mit „Wieder öffnen“ der Turnierleitung statt „Spiel fortsetzen“' },
]

const keinSpeicher = { get: () => Promise.resolve(null), save: () => Promise.resolve(), updateMatches: () => Promise.resolve() } as unknown as ITournamentRepository
const marke = (sekunden: number): string => `@jetzt${sekunden >= 0 ? '+' : '-'}${String(Math.abs(sekunden))}s`
const NAMEN = [LANG_A, LANG_B, 'FC Nordstadt', 'SV Südpark', 'Turn- und Sportverein Ost', 'TSV Westtal', 'BSC Ostring', 'Sportvereinigung Nordheim']

const seite = (m: Match, s: 'slotA' | 'slotB'): string => {
  const sl = m[s]
  if (sl.kind !== 'team') { throw new Error(`Seite ${s} von ${m.id} ist nicht besetzt`) }
  return sl.teamId
}

/** Fester Ereignis-Zähler je Fall: die Engine-Kopien tragen sonst Kennungen aus einem prozessweiten Zähler (Datei muss bei jeder Erzeugung gleich sein). */
function festeEreignisIds(kopie: EngineKopie, nr: number): EngineKopie {
  return { ...kopie, confirmed: kopie.confirmed.map((e, i) => ({ ...e, id: `0000000e-0002-4000-8000-${String(nr * 1000 + i + 1).padStart(12, '0')}` })) }
}

export async function erzeugeFall(fall: HaengendFall): Promise<{ turnier: Tournament; kopien: EngineKopie[] }> {
  const teams: Team[] = NAMEN.map((name, i) => ({ id: `0000000e-0003-4000-8000-${String(i + 1).padStart(12, '0')}`, name, group: i < 4 ? 'A' : 'B' }))
  const t = await new TournamentCreationService(keinSpeicher).publish({
    id: fall.id, title: 'Hängendes Spiel', ageClass: 'U11', date: '2026-12-09', startDate: '2026-12-09',
    startTime: '09:00', timeSlot: '09:00 - 16:00', location: { name: 'Sporthalle Nordheim' }, organizer: 'Turn- und Sportverein Ost',
    numberOfTeams: 8, numberOfGroups: 2, numberOfFields: 1, groupSystem: 'groupsAndFinals',
    groupPhaseGameDuration: MINUTEN_JE_SPIEL, groupPhaseBreakDuration: 2, finalRoundGameDuration: MINUTEN_JE_SPIEL, finalRoundBreakDuration: 2,
    breakBetweenPhases: 5, resultMode: 'goals', gamePeriods: 1, halftimeBreak: 1,
    teams, groups: [{ id: 'A', customName: 'Gruppe A' }, { id: 'B', customName: 'Gruppe B' }],
    fields: [{ id: 'field-1', defaultName: 'Feld 1' }] as Tournament['fields'],
    finalsConfig: { preset: 'top-4', tiebreaker: 'overtime-then-shootout', tiebreakerDuration: 5 },
    finals: { final: true, thirdPlace: true, fifthSixth: false, seventhEighth: false },
    isPublic: true, shareCode: fall.code, shareCodeCreatedAt: ZEIT, lastVisitedStep: 6,
    matchCockpitSettings: { ...DEFAULT_MATCH_COCKPIT_SETTINGS, autoFinishEnabled: false },
  })
  // Feste Spiel-Kennungen (die Erzeugung vergibt zufällige), auch in den Verweisen der Finalrunde
  const fallNr = FAELLE.indexOf(fall) + 1
  let text = JSON.stringify(t)
  t.matches.forEach((m, i) => { text = text.split(m.id).join(`0000000e-0004-4000-9000-${String(fallNr * 100 + i + 1).padStart(12, '0')}`) })
  Object.assign(t, JSON.parse(text) as Tournament)

  const start = Date.parse(ZEIT)
  const kopien: EngineKopie[] = []
  const ersetze = (alt: Match, neu: Match, kopie: EngineKopie): void => {
    t.matches = t.matches.map((m) => (m.id === alt.id ? neu : m))
    kopien.push(festeEreignisIds(kopie, fallNr * 100 + kopien.length + 1))
  }
  const tore = (m: Match, a: number, b: number): string[] => [...Array.from({ length: a }, () => seite(m, 'slotA')), ...Array.from({ length: b }, () => seite(m, 'slotB'))]
  const beende = (m: Match, a: number, b: number, nr: number): void => {
    const e = wendeEngineAn(t, m, seite(m, 'slotA'), seite(m, 'slotB'), { tore: tore(m, a, b), bis: 'ende' }, start - 86_400_000 + nr * 900_000)
    ersetze(m, e.match, e.kopie)
  }
  /** Läuft seit `vergangenSek` Sekunden; Tore verteilen sich über die ersten `toreBisSek` Sekunden */
  const laeuft = (m: Match, a: number, b: number, vergangenSek: number, toreBisSek: number, nr: number): void => {
    const plan: EreignisPlanEingabe = { tore: tore(m, a, b), bis: 'laeuft', toreBisMs: toreBisSek * 1000, jetztNachAnpfiffMs: vergangenSek * 1000 }
    const e = wendeEngineAn(t, m, seite(m, 'slotA'), seite(m, 'slotB'), plan, start + nr * 900_000)
    ersetze(m, e.match, e.kopie)
  }
  const eben = (m: Match, a: number, b: number, nr: number): void => {
    const e = wendeEngineAn(t, m, seite(m, 'slotA'), seite(m, 'slotB'), { tore: tore(m, a, b), bis: 'ende', ebenBeendet: true }, start + nr * 900_000)
    ersetze(m, e.match, e.kopie)
  }

  const gruppe = t.matches.filter((m) => m.isFinal !== true).sort((x, y) => (x.matchNumber ?? 0) - (y.matchNumber ?? 0))
  const TABELLE: [number, number][] = [[3, 1], [2, 2], [0, 1], [4, 0], [1, 1], [2, 0]]
  gruppe.forEach((m, i) => { if (i < 8 || i === 9) { beende(m, ...TABELLE[i % TABELLE.length], i) } })
  if (fall.art === 'wiederOeffnen') {
    // Nichts hängt: Spiel 9 und Spiel 11 sind lange beendet, auf dem Feld wurde nach Spiel 11 nichts angepfiffen (Regel D erlaubt „Wieder öffnen“)
    beende(gruppe[8], 1, 1, 8)
    beende(gruppe[10], 2, 1, 10)
  } else {
    laeuft(gruppe[8], 1, 1, 35 * 60, 300, 20)
    if (fall.art === 'laeuft') { laeuft(gruppe[10], 1, 0, 5 * 60, 240, 21) } else { eben(gruppe[10], 2, 1, 21) }
  }

  // Anpfiff laut Server (`actualStart`, Cloud-Modus): nur damit lässt sich das Spiel 9 mit dem später angepfiffenen Spiel 11 vergleichen, ohne dass die Engine
  // dieses Geräts Spiel 9 geladen hat (die Engine kennt nur die geöffneten Spiele). Aus dem MATCH_START der Engine-Kopie.
  const anpfiff = new Map(kopien.map((k) => [k.matchId, k.confirmed.find((e) => e.type === 'MATCH_START')?.at]))
  const alsMarke = (at: number | string | undefined): string | undefined => {
    if (typeof at === 'number') { return new Date(at).toISOString() }
    const ms = typeof at === 'string' ? /^@jetzt-ms([+-]\d+)$/.exec(at) : null
    return ms === null || ms === undefined ? undefined : marke(Math.round(Number(ms[1]) / 1000))
  }
  t.matches = t.matches.map((m) => { const a = alsMarke(anpfiff.get(m.id.toLowerCase())); return a === undefined ? m : { ...m, actualStart: a } })

  // Anstoßzeiten relativ zum Laden: Spiel 11 an der Stelle „jetzt“ (läuft seit 5 Minuten bzw. eben beendet), davor und danach im Takt der Slots
  const platz = gruppe.findIndex((m) => m.id === gruppe[10].id)
  const vergangen = fall.art === 'laeuft' ? 5 * 60 : 11 * 60
  const marken = new Map(t.matches.sort((x, y) => (x.matchNumber ?? 0) - (y.matchNumber ?? 0)).map((m, i) => [m.id, marke((i - platz) * SEKUNDEN_JE_SLOT - vergangen)]))
  t.matches = t.matches.map((m) => ({ ...m, scheduledTime: marken.get(m.id) as unknown as Match['scheduledTime'] }))
  t.lifecycleStatus = 'fixed'
  Object.assign(t, { createdAt: ZEIT, updatedAt: ZEIT, publishedAt: ZEIT, date: '@heute', startDate: '@heute' })
  return { turnier: t, kopien }
}

interface Messlauf { datenbanken: { name: string; version: number; store: string; eintraege: Record<string, unknown> }[]; localStorage: Record<string, unknown> }

/** Die ganze Saat-Datei eines Falls (Aufbau wie bei den anderen Saaten) */
export async function erzeugeDatei(fall: HaengendFall): Promise<Record<string, unknown>> {
  const messlauf = JSON.parse(readFileSync(join(HIER, 'hallencup-messlauf.json'), 'utf8')) as Messlauf
  const { turnier, kopien } = await erzeugeFall(fall)
  const laufend = turnier.matches.filter((m) => m.matchStatus === 'running').map((m) => ({ spielId: m.id, nummer: m.matchNumber }))
  return JSON.parse(JSON.stringify({
    formatVersion: 1,
    name: fall.name,
    beschreibung: fall.beschreibung,
    datenbanken: messlauf.datenbanken.map((d) => (d.store === 'cache'
      ? { ...d, eintraege: { tournaments: [turnier] } }
      : { ...d, eintraege: Object.fromEntries(kopien.map((k) => [matchCopyKey(k.accountId, k.matchId), k])) })),
    localStorage: messlauf.localStorage,
    kennzahlen: { turnierId: turnier.id, shareCode: fall.code, felder: 1, spiele: turnier.matches.length, engineKopien: kopien.length, laufend },
  })) as Record<string, unknown>
}

export async function main(): Promise<void> {
  for (const fall of FAELLE) {
    writeFileSync(join(HIER, `${fall.name}.json`), `${JSON.stringify(await erzeugeDatei(fall), null, 2)}\n`)
  }
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  await main()
}
