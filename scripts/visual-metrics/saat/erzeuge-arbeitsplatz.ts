/**
 * Erzeuger der Saaten für den Arbeitsplatz (Plan „Arbeitsplatz – erste sichtbare Scheibe“, S-0b; Testdaten für die Messung, keine Verhaltensänderung
 * der App). Je Fall ein Turnier mit 8 Teams (lange Namen `LANG_A`/`LANG_B` wie in allen Saaten), 2 Gruppen, 2 Feldern und Finalrunde:
 *  - `arbeitsplatz-zwei-felder`: auf Feld 1 und auf Feld 2 läuft je ein Spiel (zwei Engine-Kopien)                  (@AB-036, @AB-034, @AB-035)
 *  - `arbeitsplatz-feld2-ohne-spiel`: Feld 1 läuft, Feld 2 steht zwischen den Spielen                                 (@AB-045)
 *  - `arbeitsplatz-abgeschlossen`: Turnier `lifecycleStatus: 'finished'`, alle Spiele beendet, Endstand               (@AB-051 Z. 1, Ü-4 = @AB-067)
 *  - `arbeitsplatz-abgebrochen`: Turnier `lifecycleStatus: 'cancelled'`, ein Teil der Spiele beendet                  (@AB-051 Z. 2, Ü-4 = @AB-067)
 * Das Turnier entsteht über die ECHTE Erzeugung (`TournamentCreationService.publish`); Stände entstehen über die echte Spiel-Engine
 * (`wendeEngineAn`). Neu erzeugen: `TZ=Europe/Berlin npx tsx scripts/visual-metrics/saat/erzeuge-arbeitsplatz.ts`. Wird nie von `src/` importiert.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { TournamentCreationService } from '../../../src/core/services/TournamentCreationService'
import { resolveBracketAfterPlayoffMatch } from '../../../src/core/generators'
import type { ITournamentRepository } from '../../../src/core/repositories/ITournamentRepository'
import { matchCopyKey } from '../../../src/core/match/client/matchCopy'
import type { Match, Team, Tournament } from '../../../src/types/tournament'
import { LANG_A, LANG_B, halbfinaleVon, schliesseGruppenAb, wendeEngineAn, type EngineKopie, type EreignisPlanEingabe } from './erzeuge-saat'

const HIER = dirname(fileURLToPath(import.meta.url))
const ZEIT = '2026-12-08T08:00:00.000Z'
const MINUTEN_JE_SPIEL = 10
const SEKUNDEN_JE_SLOT = (MINUTEN_JE_SPIEL + 2) * 60

export type ArbeitsplatzArt = 'zwei-felder' | 'feld2-ohne-spiel' | 'abgeschlossen' | 'abgebrochen'
export interface ArbeitsplatzFall { art: ArbeitsplatzArt; name: string; id: string; code: string; beschreibung: string }

export const FAELLE: ArbeitsplatzFall[] = [
  { art: 'zwei-felder', name: 'arbeitsplatz-zwei-felder', id: 'arbeitsplatz-zwei-felder', code: 'ARBZ26', beschreibung: 'Arbeitsplatz: 2 Felder, auf Feld 1 (2:1, Restzeit 05:00) und auf Feld 2 (1:0, Restzeit 08:00) läuft je ein Spiel, lange Teamnamen.' },
  { art: 'feld2-ohne-spiel', name: 'arbeitsplatz-feld2-ohne-spiel', id: 'arbeitsplatz-feld2-ohne-spiel', code: 'ARBO26', beschreibung: 'Arbeitsplatz: 2 Felder, auf Feld 1 läuft ein Spiel, Feld 2 steht zwischen den Spielen (nächstes Spiel in drei Minuten).' },
  { art: 'abgeschlossen', name: 'arbeitsplatz-abgeschlossen', id: 'arbeitsplatz-abgeschlossen', code: 'ARBA26', beschreibung: 'Arbeitsplatz: Turnier abgeschlossen (lifecycleStatus finished), alle Spiele beendet, Endstand.' },
  { art: 'abgebrochen', name: 'arbeitsplatz-abgebrochen', id: 'arbeitsplatz-abgebrochen', code: 'ARBB26', beschreibung: 'Arbeitsplatz: Turnier abgebrochen (lifecycleStatus cancelled), die ersten sechs Gruppenspiele beendet, der Rest offen.' },
]

const keinSpeicher = { get: () => Promise.resolve(null), save: () => Promise.resolve(), updateMatches: () => Promise.resolve() } as unknown as ITournamentRepository
const uuid = (n: number): string => `0000000d-0001-4000-8000-${String(n).padStart(12, '0')}`
const marke = (sekunden: number): string => `@jetzt${sekunden >= 0 ? '+' : '-'}${String(Math.abs(sekunden))}s`

const NAMEN = [LANG_A, 'Turn- und Sportverein Ost', 'FC Nordstadt', 'SV Südpark', LANG_B, 'TSV Westtal', 'BSC Ostring', 'Sportvereinigung Nordheim']

const seite = (m: Match, s: 'slotA' | 'slotB'): string => {
  const sl = m[s]
  if (sl.kind !== 'team') { throw new Error(`Seite ${s} von ${m.id} ist nicht besetzt`) }
  return sl.teamId
}

/** Spiele je Feld in Anpfiffreihenfolge (Plätze 0, 1, 2 …) */
function jeFeld(t: Tournament, feld: number): Match[] {
  return t.matches.filter((m) => m.field === feld).sort((x, y) => new Date(x.scheduledTime ?? 0).getTime() - new Date(y.scheduledTime ?? 0).getTime() || x.matchNumber - y.matchNumber)
}

/** Anstoßzeiten relativ zum Laden: je Feld hängt alles an Platz `platz` (läuft seit `vergangen` Sekunden bzw. beginnt in `-vergangen` Sekunden). */
function setzeZeiten(t: Tournament, lage: Record<number, { platz: number; vergangen: number }>): void {
  const marken = new Map<string, string>()
  for (const feld of new Set(t.matches.map((m) => m.field))) {
    const l = lage[feld] ?? { platz: 0, vergangen: 0 }
    jeFeld(t, feld).forEach((m, i) => marken.set(m.id, marke((i - l.platz) * SEKUNDEN_JE_SLOT - l.vergangen)))
  }
  t.matches = t.matches.map((m) => ({ ...m, scheduledTime: marken.get(m.id) as unknown as Match['scheduledTime'] }))
}

/** Fester Ereignis-Zähler je Fall: die Engine-Kopien tragen sonst Kennungen aus einem prozessweiten Zähler (Datei muss bei jeder Erzeugung gleich sein). */
function festeEreignisIds(kopie: EngineKopie, nr: number): EngineKopie {
  return { ...kopie, confirmed: kopie.confirmed.map((e, i) => ({ ...e, id: `0000000d-0002-4000-8000-${String(nr * 1000 + i + 1).padStart(12, '0')}` })) }
}

export async function erzeugeFall(fall: ArbeitsplatzFall): Promise<{ turnier: Tournament; kopien: EngineKopie[] }> {
  const teams: Team[] = NAMEN.map((name, i) => ({ id: `0000000d-0003-4000-8000-${String(i + 1).padStart(12, '0')}`, name, group: i < 4 ? 'A' : 'B' }))
  const t = await new TournamentCreationService(keinSpeicher).publish({
    id: fall.id, title: 'Arbeitsplatz', ageClass: 'U11', date: '2026-12-08', startDate: '2026-12-08',
    startTime: '09:00', timeSlot: '09:00 - 16:00', location: { name: 'Sporthalle Nordheim' }, organizer: 'Turn- und Sportverein Ost',
    numberOfTeams: 8, numberOfGroups: 2, numberOfFields: 2, groupSystem: 'groupsAndFinals',
    groupPhaseGameDuration: MINUTEN_JE_SPIEL, groupPhaseBreakDuration: 2, finalRoundGameDuration: MINUTEN_JE_SPIEL, finalRoundBreakDuration: 2,
    breakBetweenPhases: 5, resultMode: 'goals', gamePeriods: 1, halftimeBreak: 1,
    teams, groups: [{ id: 'A', customName: 'Gruppe A' }, { id: 'B', customName: 'Gruppe B' }],
    fields: [{ id: 'field-1', defaultName: 'Feld 1' }, { id: 'field-2', defaultName: 'Feld 2' }] as Tournament['fields'],
    finalsConfig: { preset: 'top-4', tiebreaker: 'overtime-then-shootout', tiebreakerDuration: 5 },
    finals: { final: true, thirdPlace: true, fifthSixth: false, seventhEighth: false },
    isPublic: true, shareCode: fall.code, shareCodeCreatedAt: ZEIT, lastVisitedStep: 6,
  })
  // Feste Spiel-Kennungen (die Erzeugung vergibt zufällige), auch in den Verweisen der Finalrunde
  const fallNr = FAELLE.indexOf(fall) + 1
  let text = JSON.stringify(t)
  t.matches.forEach((m, i) => { text = text.split(m.id).join(`0000000d-0004-4000-9000-${String(fallNr * 100 + i + 1).padStart(12, '0')}`) })
  Object.assign(t, JSON.parse(text) as Tournament)

  const start = Date.parse(ZEIT)
  const kopien: EngineKopie[] = []
  const ersetze = (alt: Match, neu: Match, kopie?: EngineKopie): void => {
    t.matches = t.matches.map((m) => (m.id === alt.id ? neu : m))
    if (kopie !== undefined) { kopien.push(festeEreignisIds(kopie, fallNr * 100 + kopien.length + 1)) }
  }
  /** Beendet ein Spiel über die echte Engine: Heim a Tore, Gast b Tore */
  const beende = (m: Match, a: number, b: number, nr: number): void => {
    const [ta, tb] = [seite(m, 'slotA'), seite(m, 'slotB')]
    const tore = [...Array.from({ length: a }, () => ta), ...Array.from({ length: b }, () => tb)]
    const e = wendeEngineAn(t, m, ta, tb, { tore, bis: 'ende' }, start - 86_400_000 + nr * 900_000)
    ersetze(m, e.match, e.kopie)
  }
  const laeuft = (m: Match, a: number, b: number, vergangenSek: number, nr: number): void => {
    const [ta, tb] = [seite(m, 'slotA'), seite(m, 'slotB')]
    const plan: EreignisPlanEingabe = { tore: [...Array.from({ length: a }, () => ta), ...Array.from({ length: b }, () => tb)], bis: 'laeuft', toreBisMs: vergangenSek * 1000, jetztNachAnpfiffMs: vergangenSek * 1000 }
    const e = wendeEngineAn(t, m, ta, tb, plan, start + nr * 900_000)
    ersetze(m, e.match, e.kopie)
  }
  const gruppe = (): Match[] => t.matches.filter((m) => m.isFinal !== true)
  const ergebnis = (i: number): [number, number] => [[3, 1], [2, 2], [0, 1], [4, 0], [1, 1], [2, 0]][i % 6] as [number, number]

  if (fall.art === 'zwei-felder' || fall.art === 'feld2-ohne-spiel') {
    const f1 = jeFeld(t, 1)
    const f2 = jeFeld(t, 2)
    f1.slice(0, 2).forEach((m, i) => beende(m, ...ergebnis(i), i))
    f2.slice(0, 2).forEach((m, i) => beende(m, ...ergebnis(i + 2), i + 2))
    const platz1 = jeFeld(t, 1)[2]
    laeuft(platz1, 2, 1, 300, 10)
    if (fall.art === 'zwei-felder') {
      laeuft(jeFeld(t, 2)[2], 1, 0, 120, 11)
      setzeZeiten(t, { 1: { platz: 2, vergangen: 300 }, 2: { platz: 2, vergangen: 120 } })
    } else {
      // Feld 2: die Spiele davor sind beendet, das nächste beginnt in drei Minuten (zwischen den Spielen)
      setzeZeiten(t, { 1: { platz: 2, vergangen: 300 }, 2: { platz: 2, vergangen: -180 } })
    }
  } else if (fall.art === 'abgebrochen') {
    gruppe().sort((x, y) => x.matchNumber - y.matchNumber).slice(0, 6).forEach((m, i) => beende(m, ...ergebnis(i), i))
    setzeZeiten(t, { 1: { platz: 3, vergangen: 3600 }, 2: { platz: 3, vergangen: 3600 } })
    Object.assign(t, { lifecycleStatus: 'cancelled' })
  } else {
    gruppe().sort((x, y) => x.matchNumber - y.matchNumber).forEach((m, i) => beende(m, ...ergebnis(i), i))
    schliesseGruppenAb(t)
    t.groupCompletions = t.groupCompletions?.map((c) => ({ ...c, completedAt: ZEIT }))
    const [hf1, hf2] = halbfinaleVon(t)
    beende(hf1, 2, 1, 20)
    beende(hf2, 1, 0, 21)
    resolveBracketAfterPlayoffMatch(t)
    const drittes = t.matches.find((m) => m.finalType === 'thirdPlace')
    const finale = t.matches.find((m) => m.finalType === 'final')
    if (drittes === undefined || finale === undefined) { throw new Error('Finalrunde unvollständig') }
    beende(drittes, 2, 0, 22)
    beende(finale, 3, 2, 23)
    setzeZeiten(t, { 1: { platz: 99, vergangen: 0 }, 2: { platz: 99, vergangen: 0 } })
    Object.assign(t, { lifecycleStatus: 'finished', finishedAt: ZEIT })
  }
  Object.assign(t, { createdAt: ZEIT, updatedAt: ZEIT, publishedAt: ZEIT, date: '@heute', startDate: '@heute' })
  return { turnier: t, kopien }
}

interface Messlauf { datenbanken: { name: string; version: number; store: string; eintraege: Record<string, unknown> }[]; localStorage: Record<string, unknown> }

/** Die ganze Saat-Datei eines Falls (Aufbau wie bei den anderen Saaten) */
export async function erzeugeDatei(fall: ArbeitsplatzFall): Promise<Record<string, unknown>> {
  const messlauf = JSON.parse(readFileSync(join(HIER, 'hallencup-messlauf.json'), 'utf8')) as Messlauf
  const { turnier, kopien } = await erzeugeFall(fall)
  const teilnehmer = turnier.matches.filter((m) => m.matchStatus === 'running').map((m) => ({ spielId: m.id, feld: m.field }))
  return JSON.parse(JSON.stringify({
    formatVersion: 1,
    name: fall.name,
    beschreibung: fall.beschreibung,
    datenbanken: messlauf.datenbanken.map((d) => (d.store === 'cache'
      ? { ...d, eintraege: { tournaments: [turnier] } }
      : { ...d, eintraege: Object.fromEntries(kopien.map((k) => [matchCopyKey(k.accountId, k.matchId), k])) })),
    localStorage: messlauf.localStorage,
    kennzahlen: { turnierId: turnier.id, shareCode: fall.code, felder: 2, spiele: turnier.matches.length, engineKopien: kopien.length, laufend: teilnehmer },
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
