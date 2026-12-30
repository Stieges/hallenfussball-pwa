/**
 * @W3-046, @W3-045: „SR neu verteilen“ setzt niemanden doppelt ein – nicht bei weniger Schiedsrichtern als Feldern und
 * nicht bei verschobenen Zeiten, in denen sich Spiele nur zum Teil überschneiden.
 */
import { describe, it, expect } from 'vitest';
import type { Match, Tournament } from '../../../../types/tournament';
import { matchDurationMinutes } from '../../../../core/services/scheduleShift';
import { redistributeOpenReferees } from '../refereeRedistribution';
import { at, hallencup, spiel } from './draftFixture';

/** Plan nach dem Neuverteilen. */
function neu(t: Tournament): Match[] {
  const { step } = redistributeOpenReferees(t);
  return t.matches.map((m) => {
    const patch = step?.patches.find((p) => p.matchId === m.id);
    return patch?.referee === undefined ? m : { ...m, referee: patch.referee ?? undefined };
  });
}

/** Paare, die ein Schiedsrichter gleichzeitig pfeifen müsste (Ende = Anpfiff zählt nicht). */
function doppelt(t: Tournament, plan: readonly Match[]): string[] {
  const von = (m: Match): number => new Date(m.scheduledTime!).getTime();
  const bis = (m: Match): number => von(m) + matchDurationMinutes(m, t) * 60000;
  return plan.flatMap((a) => plan
    .filter((b) => a.id < b.id && a.referee !== undefined && a.referee === b.referee && von(a) < bis(b) && von(b) < bis(a))
    .map((b) => `${a.id}+${b.id}: SR ${String(a.referee)}`));
}

const offen = (plan: readonly Match[]): string[] => plan.filter((m) => m.referee === undefined).map((m) => m.id);

/** Feld 2 um `minuten` später als in der Fixture. */
const feld2Versetzt = (minuten: number): Record<number, Partial<Match>> =>
  Object.fromEntries([2, 4, 6, 8].map((n) => [n, { scheduledTime: at((n / 2 - 1) * 12 + minuten) }]));

const sr = (numberOfReferees: number): Partial<Tournament> => ({ refereeConfig: { mode: 'organizer', numberOfReferees } });

describe('@W3-046 neu verteilen mit einem Schiedsrichter auf 2 Feldern', () => {
  it('nie doppelt, je Anstoß bleibt genau ein Spiel offen', () => {
    const t = hallencup(sr(1));
    const plan = neu(t);
    expect(doppelt(t, plan)).toEqual([]);
    expect(offen(plan)).toEqual(['s2', 's4', 's6', 's8']);
  });
});

describe('@W3-045 neu verteilen nach verschobenen Zeiten', () => {
  it.each([1, 2, 3])('%i Schiedsrichter, Feld 2 fünf Minuten später: niemand pfeift zwei überlappende Spiele', (anzahl) => {
    const t = hallencup(sr(anzahl), feld2Versetzt(5));
    expect(doppelt(t, neu(t))).toEqual([]);
  });

  it('die Halbzeitpause zählt zur Spieldauer', () => {
    // 10 Minuten Spielzeit + 3 Minuten Halbzeitpause = 13 Minuten: das Spiel nach 12 Minuten überschneidet sich
    const t = hallencup({ ...sr(2), gamePeriods: 2, groupPhaseGameDuration: 10, halftimeBreak: 3 });
    expect(doppelt(t, neu(t))).toEqual([]);
    expect(offen(neu(t)).length).toBeGreaterThan(0);
  });

  it('Finalspiele zählen mit ihrer eigenen Spieldauer', () => {
    const final = { isFinal: true, phase: 'final' as const };
    const t = hallencup(
      { ...sr(1), finalRoundGameDuration: 20, matches: [spiel(1, final), spiel(3, { ...final, scheduledTime: at(15) })] },
    );
    expect(offen(neu(t))).toEqual(['s3']);
  });

  it('Gegenbeispiel: Abpfiff und Anpfiff im selben Moment ist keine Überschneidung', () => {
    const t = hallencup({ ...sr(1), groupPhaseGameDuration: 12, matches: [spiel(1), spiel(3), spiel(5)] });
    expect(offen(neu(t))).toEqual([]);
  });

  it('Spiele ohne Anstoßzeit (Import) bekommen weiter Schiedsrichter, je Runde ohne Doppeleinsatz', () => {
    const ohneZeit = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [i + 1, { scheduledTime: undefined }]));
    const t = hallencup(sr(3), ohneZeit);
    const plan = neu(t);
    expect(offen(plan)).toEqual([]);
    expect(plan.filter((a) => plan.some((b) => a.id !== b.id && a.round === b.round && a.referee === b.referee))).toEqual([]);
  });
});
