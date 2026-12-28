/**
 * @W3-036: Die Wahl von Hand steht im fertigen Turnier – die Automatik darf denselben Schiedsrichter deshalb nicht still
 * gleichzeitig auf ein zweites Spiel setzen. Gilt, solange mindestens so viele Schiedsrichter wie Felder da sind und die
 * Wahl selbst ohne Zeitkonflikt-Rückfrage auskam (sonst hat die Turnierleitung entschieden, @W3-011).
 * Echter Spielplan-Erzeuger.
 */
import { describe, it, expect } from 'vitest';
import type { Tournament } from '../../../types/tournament';
import { TournamentCreationService } from '../../services/TournamentCreationService';
import { generateFullSchedule, type ScheduledMatch } from '../scheduleGenerator';
import { withHandReferee } from '../handReferees';

const team = (i: number) => ({ id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, name: `Team ${String(i)}` });

const turnier = (teams: number, felder: number, sr: number, mehr: Partial<Tournament> = {}): Tournament =>
  new TournamentCreationService({} as never).createDraft({
    title: 'Cup', date: '2030-01-05', timeSlot: '09:00', numberOfFields: felder, numberOfTeams: teams, groupSystem: 'roundRobin',
    refereeConfig: { mode: 'organizer', numberOfReferees: sr, maxConsecutiveMatches: 1 },
    teams: Array.from({ length: teams }, (_, i) => ({ ...team(i + 1), ...(mehr.groupSystem === 'groupsAndFinals' ? { group: i % 2 === 0 ? 'A' : 'B' } : {}) })),
    ...mehr,
  });

const ueberschneiden = (a: ScheduledMatch, b: ScheduledMatch): boolean =>
  a.id !== b.id && a.startTime < b.endTime && b.startTime < a.endTime;

/** Schiedsrichter, die gleichzeitig zwei Spiele pfeifen. */
const doppelt = (plan: readonly ScheduledMatch[]): string[] =>
  plan.flatMap((a) => plan.filter((b) => a.matchNumber < b.matchNumber && ueberschneiden(a, b) && a.referee !== undefined && a.referee === b.referee)
    .map((b) => `SR ${String(a.referee)}: Spiel ${String(a.matchNumber)} und ${String(b.matchNumber)}`));

const waehle = (t: Tournament, spiel: number, sr: number): Tournament => {
  const plan = generateFullSchedule(t).allMatches;
  return { ...t, refereeConfig: withHandReferee(t, plan, plan.find((m) => m.matchNumber === spiel)!.id, sr) };
};

/** Fester Zufall: gleiche Saat, gleiche Folge. */
const zufall = (saat: number) => (n: number): number => {
  saat = (saat * 48271) % 2147483647;
  return saat % n;
};

describe('@W3-036 Automatik neben der Handwahl', () => {
  it('Beispiel: 7 Teams, 2 Felder, 3 Schiedsrichter – Spiel 14 → SR 3, danach Spiel 12 → SR 2', () => {
    const fertig = generateFullSchedule(waehle(waehle(turnier(7, 2, 3), 14, 3), 12, 2)).allMatches;
    const sr = (nr: number) => fertig.find((m) => m.matchNumber === nr)?.referee;
    expect([sr(14), sr(12)]).toEqual([3, 2]);
    expect(doppelt(fertig)).toEqual([]);
  });

  const formen: Array<[string, Partial<Tournament>]> = [
    ['Jeder gegen jeden', {}],
    ['mit Gruppen und Halbfinale', { groupSystem: 'groupsAndFinals', finalsConfig: { preset: 'top-4' } }],
  ];

  it.each(formen)('Folgen aus 2–4 Wahlen ohne Rückfrage: nie gleichzeitig doppelt (%s)', (_name, mehr) => {
    const wuerfel = zufall(4711);
    const befunde: string[] = [];
    // Stichprobe klein halten: unter Abdeckungsmessung läuft jeder Spielplan ein Vielfaches länger.
    for (let lauf = 0; lauf < 25; lauf++) {
      const felder = 2 + wuerfel(2);
      const sr = felder + wuerfel(6 - felder);
      const teams = mehr.groupSystem ? 8 + 2 * wuerfel(2) : 4 + wuerfel(6);
      let t = turnier(teams, felder, sr, mehr);
      const gewaehlt = new Set<number>();
      for (let wahl = 0; wahl < 2 + wuerfel(3); wahl++) {
        const plan = generateFullSchedule(t).allMatches;
        const spiel = plan[wuerfel(plan.length)];
        // nur, was keine Rückfrage auslöst
        const frei = Array.from({ length: sr }, (_, i) => i + 1).filter((n) => !plan.some((m) => m.referee === n && ueberschneiden(m, spiel)));
        if (frei.length === 0 || gewaehlt.has(spiel.matchNumber)) { continue; }
        gewaehlt.add(spiel.matchNumber);
        t = waehle(t, spiel.matchNumber, frei[wuerfel(frei.length)]);
        const fehler = doppelt(generateFullSchedule(t).allMatches);
        if (fehler.length > 0) { befunde.push(`Lauf ${String(lauf)} (${String(teams)}/${String(felder)}/${String(sr)}): ${fehler[0]}`); break; }
      }
    }
    expect(befunde).toEqual([]);
  }, 30000);
});
