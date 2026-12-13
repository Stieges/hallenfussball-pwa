/**
 * Erzeuger der Saat für „Folgespiel eines K.-o.-Spiels angepfiffen“ (@SL-266, Plan Spiel fortsetzen, PR-9 Teil B; Testdaten für die Messung, keine Verhaltensänderung
 * der App). Zwei Felder, 8 Teams in 2 Gruppen (lange Namen `LANG_A`/`LANG_B`), Finalrunde Top 4 mit Spiel um Platz 3. Alle Gruppenspiele und Halbfinale 2 sind beendet;
 * Halbfinale 1 (Spiel 13, Feld 1) ist eben beendet (2:1, Endstand steht, bis hierhin wäre „Spiel fortsetzen“ da). Auf Feld 2 läuft das Spiel um Platz 3 (Spiel 15) seit
 * 1 Minute (Verlierer von Halbfinale 1 gegen den Verlierer von Halbfinale 2): Der Verlierer von Spiel 13 steht dort.
 *  - `ko-folgespiel-laeuft`: Das Cockpit auf Feld 1 zeigt Spiel 13 mit Endstand; mit der Sperre fehlt „Spiel fortsetzen“, „Korrigieren“ bleibt (@SL-266 Zeile 4).
 *  - `ko-folgespiel-fortgesetzt`: Spiel 13 läuft wieder (ein anderes Gerät war schneller), das eigene „Spiel fortsetzen“ liegt abgelehnt in der Ablehnungsliste
 *    (`INVALID_TRANSITION`, `ALREADY_CONTINUED`, @SL-267 Zeile 2); das Spiel um Platz 3 ist noch nicht angepfiffen.
 * Das Turnier entsteht über die ECHTE Erzeugung (`TournamentCreationService.publish`), die Gruppen über den echten lokalen Abschluss, die Stände über die echte
 * Spiel-Engine (`wendeEngineAn`). Abhängigkeit: Datenbank-Gerüst und localStorage aus `hallencup-messlauf.json`.
 * Neu erzeugen: `TZ=Europe/Berlin npx tsx scripts/visual-metrics/saat/erzeuge-ko-folgespiel.ts`. Wird nie von `src/` importiert.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { TournamentCreationService } from '../../../src/core/services/TournamentCreationService'
import type { ITournamentRepository } from '../../../src/core/repositories/ITournamentRepository'
import { resolveBracketAfterPlayoffMatch } from '../../../src/core/generators'
import { matchCopyKey } from '../../../src/core/match/client/matchCopy'
import { DEFAULT_MATCH_COCKPIT_SETTINGS, type Match, type Team, type Tournament } from '../../../src/types/tournament'
import { halbfinaleVon, schliesseGruppenAb, wendeEngineAn, type EngineKopie } from './erzeuge-saat'

const HIER = dirname(fileURLToPath(import.meta.url))
const ZEIT = '2026-12-13T08:00:00.000Z'
// lange Namen ohne Bindestrich im Wortinneren (die Messung bricht einen Namen an „Nordheim-Süd“ als Wortbruch)
const NAMEN = ['Sportgemeinschaft Fußballfreunde Nordheim Süd 1921', 'Eintracht Oberweiler Niederstetten 1919', 'FC Nordstadt', 'SV Südpark', 'Turn- und Sportverein Ost', 'TSV Westtal', 'BSC Ostring', 'Sportvereinigung Nordheim']
const ERGEBNISSE: [number, number][] = [[3, 1], [2, 2], [0, 1], [4, 0], [1, 1], [2, 0], [2, 1], [0, 0], [3, 2], [1, 0], [2, 2], [0, 3]]
const keinSpeicher = { get: () => Promise.resolve(null), save: () => Promise.resolve(), updateMatches: () => Promise.resolve() } as unknown as ITournamentRepository

export interface KoFolgespielFall { art: 'gesperrt' | 'fortgesetzt'; name: string; id: string; code: string; beschreibung: string }
export const FAELLE: KoFolgespielFall[] = [
  { art: 'gesperrt', name: 'ko-folgespiel-laeuft', id: 'ko-folgespiel-laeuft', code: 'KOFL26', beschreibung: 'K.-o.-Folgespiel: zwei Felder, Halbfinale 1 (Spiel 13, Feld 1) eben beendet 2:1, das Spiel um Platz 3 (Spiel 15, Feld 2) mit seinem Verlierer läuft seit 1 Minute; das Cockpit auf Feld 1 zeigt den Endstand von Spiel 13 ohne „Spiel fortsetzen“' },
  { art: 'fortgesetzt', name: 'ko-folgespiel-fortgesetzt', id: 'ko-folgespiel-fortgesetzt', code: 'KOFF26', beschreibung: 'Schon fortgesetzt: Halbfinale 1 (Spiel 13, Feld 1) läuft wieder seit 1 Minute (ein anderes Gerät hat fortgesetzt), das eigene Fortsetzen liegt abgelehnt in der Ablehnungsliste; das Spiel um Platz 3 ist noch nicht angepfiffen' },
]

const seite = (m: Match, s: 'slotA' | 'slotB'): string => {
  const sl = m[s]
  if (sl.kind !== 'team') { throw new Error(`Seite ${s} von ${m.id} ist nicht besetzt`) }
  return sl.teamId
}

/** Feste Ereignis-Kennungen: die Engine-Kopien tragen sonst Kennungen aus einem prozessweiten Zähler (die Datei muss bei jeder Erzeugung gleich sein). */
const festeIds = (kopie: EngineKopie, nr: number): EngineKopie => ({ ...kopie, confirmed: kopie.confirmed.map((e, i) => ({ ...e, id: `0000000e-0012-4000-8000-${String(nr * 1000 + i + 1).padStart(12, '0')}` })) })

export async function erzeugeFall(fall: KoFolgespielFall): Promise<{ turnier: Tournament; kopien: EngineKopie[] }> {
  const teams: Team[] = NAMEN.map((name, i) => ({ id: `0000000e-0013-4000-8000-${String(i + 1).padStart(12, '0')}`, name, group: i < 4 ? 'A' : 'B' }))
  const t = await new TournamentCreationService(keinSpeicher).publish({
    id: fall.id, title: 'Folgespiel Hallencup', ageClass: 'U11', date: '2026-12-13', startDate: '2026-12-13',
    startTime: '09:00', timeSlot: '09:00 - 16:00', location: { name: 'Sporthalle Nordheim' }, organizer: 'Turn- und Sportverein Ost',
    numberOfTeams: 8, numberOfGroups: 2, numberOfFields: 2, groupSystem: 'groupsAndFinals',
    groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, finalRoundGameDuration: 10, finalRoundBreakDuration: 2,
    breakBetweenPhases: 5, resultMode: 'goals', gamePeriods: 1, halftimeBreak: 1,
    teams, groups: [{ id: 'A', customName: 'Gruppe A' }, { id: 'B', customName: 'Gruppe B' }],
    fields: [{ id: 'field-1', defaultName: 'Feld 1' }, { id: 'field-2', defaultName: 'Feld 2' }] as Tournament['fields'],
    finalsConfig: { preset: 'top-4', tiebreaker: 'overtime-then-shootout', tiebreakerDuration: 5 },
    finals: { final: true, thirdPlace: true, fifthSixth: false, seventhEighth: false },
    isPublic: true, shareCode: fall.code, shareCodeCreatedAt: ZEIT, lastVisitedStep: 6,
    matchCockpitSettings: { ...DEFAULT_MATCH_COCKPIT_SETTINGS, autoFinishEnabled: false },
  })
  // Feste Spiel-Kennungen (die Erzeugung vergibt zufällige), auch in den Herkunftsverweisen der Finalrunde (`originA`/`originB`)
  let text = JSON.stringify(t)
  t.matches.forEach((m, i) => { text = text.split(m.id).join(`0000000e-0014-4000-9000-${String(i + 1).padStart(12, '0')}`) })
  Object.assign(t, JSON.parse(text) as Tournament)

  const start = Date.parse(ZEIT)
  const kopien: EngineKopie[] = []
  const ersetze = (alt: Match, e: { match: Match; kopie: EngineKopie }): void => {
    t.matches = t.matches.map((m) => (m.id === alt.id ? e.match : m))
    kopien.push(festeIds(e.kopie, kopien.length + 1))
  }
  const tore = (m: Match, a: number, b: number): string[] => [...Array.from({ length: a }, () => seite(m, 'slotA')), ...Array.from({ length: b }, () => seite(m, 'slotB'))]

  const gruppe = t.matches.filter((m) => m.isFinal !== true).sort((x, y) => (x.matchNumber ?? 0) - (y.matchNumber ?? 0))
  gruppe.forEach((m, i) => { ersetze(m, wendeEngineAn(t, m, seite(m, 'slotA'), seite(m, 'slotB'), { tore: tore(m, ...ERGEBNISSE[i]), bis: 'ende' }, start + i * 900_000)) })
  schliesseGruppenAb(t)
  t.groupCompletions = t.groupCompletions?.map((c) => ({ ...c, completedAt: ZEIT })) // der Abschluss trägt sonst die Wanduhr

  const [hf1, hf2] = halbfinaleVon(t)
  ersetze(hf2, wendeEngineAn(t, hf2, seite(hf2, 'slotA'), seite(hf2, 'slotB'), { tore: tore(hf2, 1, 0), bis: 'ende' }, start + 20_000_000))
  if (fall.art === 'gesperrt') {
    ersetze(hf1, wendeEngineAn(t, hf1, seite(hf1, 'slotA'), seite(hf1, 'slotB'), { tore: tore(hf1, 2, 1), bis: 'ende', ebenBeendet: true }, start + 21_000_000))
  } else {
    ersetze(hf1, wendeEngineAn(t, hf1, seite(hf1, 'slotA'), seite(hf1, 'slotB'), { tore: tore(hf1, 2, 1), bis: 'laeuft', toreBisMs: 240_000, jetztNachAnpfiffMs: 360_000 }, start + 21_000_000))
    // das eigene „Spiel fortsetzen“ kam zu spät: der Server hat es abgelehnt (zweites Gerät, @SL-267 Z. 2)
    const kopie = kopien[kopien.length - 1]
    const reopen = { id: '0000000e-0015-4000-8000-000000000001', type: 'REOPEN', actor: 'helper', at: '@jetzt-ms-5000', section: 1, clockMs: 350_000, teamId: null, targetId: null, payload: {} }
    kopie.rejected = [{ event: reopen, code: 'INVALID_TRANSITION', detail: { reason: 'ALREADY_CONTINUED' }, rejectedAt: '@jetzt-ms-3000' }] as never[]
  }
  resolveBracketAfterPlayoffMatch(t)
  const platzDrei = t.matches.find((m) => m.finalType === 'thirdPlace')
  if (platzDrei === undefined) { throw new Error('Spiel um Platz 3 fehlt') }
  if (fall.art === 'gesperrt') {
    ersetze(platzDrei, wendeEngineAn(t, platzDrei, seite(platzDrei, 'slotA'), seite(platzDrei, 'slotB'),
      { tore: tore(platzDrei, 1, 0), bis: 'laeuft', toreBisMs: 90_000, jetztNachAnpfiffMs: 60_000 }, start + 22_000_000))
  }
  // Felder: Halbfinale 1 auf Feld 1, das Spiel um Platz 3 auf Feld 2 (anderes Feld als das beendete Spiel)
  t.matches = t.matches.map((m) => (m.id === hf1.id ? { ...m, field: 1 } : m.id === platzDrei.id ? { ...m, field: 2 } : m))
  t.lifecycleStatus = 'fixed'
  Object.assign(t, { createdAt: ZEIT, updatedAt: ZEIT, publishedAt: ZEIT, date: '@heute', startDate: '@heute' })
  return { turnier: t, kopien }
}

interface Messlauf { datenbanken: { name: string; version: number; store: string; eintraege: Record<string, unknown> }[]; localStorage: Record<string, unknown> }

export async function erzeugeDatei(fall: KoFolgespielFall): Promise<Record<string, unknown>> {
  const messlauf = JSON.parse(readFileSync(join(HIER, 'hallencup-messlauf.json'), 'utf8')) as Messlauf
  const { turnier, kopien } = await erzeugeFall(fall)
  return JSON.parse(JSON.stringify({
    formatVersion: 1,
    name: fall.name,
    beschreibung: fall.beschreibung,
    datenbanken: messlauf.datenbanken.map((d) => (d.store === 'cache'
      ? { ...d, eintraege: { tournaments: [turnier] } }
      : { ...d, eintraege: Object.fromEntries(kopien.map((k) => [matchCopyKey(k.accountId, k.matchId), k])) })),
    localStorage: messlauf.localStorage,
    kennzahlen: { turnierId: turnier.id, shareCode: fall.code, felder: 2, spiele: turnier.matches.length, engineKopien: kopien.length },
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
