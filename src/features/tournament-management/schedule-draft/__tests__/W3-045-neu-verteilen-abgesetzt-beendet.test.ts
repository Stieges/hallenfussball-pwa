/**
 * @W3-046, @W3-034: „SR neu verteilen“ lässt kein Spiel leer, für das ein Schiedsrichter frei ist: Ein abgesetztes Spiel
 * verbraucht keinen, ein beendetes hält seinen nicht fest. Laufende Spiele belegen weiter (@W3-045).
 */
import { describe, it, expect } from 'vitest';
import type { Match, Tournament } from '../../../../types/tournament';
import { redistributeOpenReferees } from '../refereeRedistribution';
import { at, hallencup, spiel } from './draftFixture';

function neu(t: Tournament): Array<number | undefined> {
  const { step } = redistributeOpenReferees(t);
  return t.matches.map((m) => {
    const patch = step?.patches.find((p) => p.matchId === m.id);
    return patch?.referee === undefined ? m.referee : patch.referee ?? undefined;
  });
}

const turnier = (numberOfReferees: number, matches: Match[]): Tournament =>
  hallencup({ refereeConfig: { mode: 'organizer', numberOfReferees }, matches });

describe('neu verteilen: abgesetzte Spiele', () => {
  it('ein abgesetztes Spiel verbraucht keinen Schiedsrichter – das Spiel daneben bekommt ihn', () => {
    const t = turnier(1, [spiel(1, { matchStatus: 'skipped', referee: undefined }), spiel(2, { referee: undefined })]);
    expect(neu(t)).toEqual([undefined, 1]);
  });

  it('seine Zuteilung und seine Wahl von Hand bleiben unverändert und zählen nicht als Einsatz', () => {
    const t = hallencup({
      refereeConfig: { mode: 'organizer', numberOfReferees: 2, manualAssignments: { s1: 2 } },
      matches: [spiel(1, { matchStatus: 'skipped', referee: 2 }), spiel(2, { referee: undefined }), spiel(3, { referee: undefined })],
    });
    const { step } = redistributeOpenReferees(t);
    expect(step?.patches.map((p) => p.matchId)).not.toContain('s1');
    expect(Object.keys(step?.manual ?? {})).not.toContain('s1');
    // ohne das abgesetzte Spiel hat noch niemand gepfiffen: es beginnt Schiedsrichter 1
    expect(neu(t)).toEqual([2, 1, 2]);
  });
});

describe('neu verteilen: beendete und laufende Spiele', () => {
  it('ein beendetes Spiel hält seinen Schiedsrichter nicht fest', () => {
    const t = turnier(1, [spiel(1, { matchStatus: 'finished', referee: 1 }), spiel(2, { referee: undefined })]);
    expect(neu(t)).toEqual([1, 1]);
  });

  it.each(['running', 'paused'] as const)('Gegenbeispiel: ein Spiel im Stand „%s“ belegt ihn weiter', (matchStatus) => {
    const t = turnier(1, [spiel(1, { matchStatus, referee: 1 }), spiel(2, { referee: undefined })]);
    expect(neu(t)).toEqual([1, undefined]);
  });

  it('beendete Spiele zählen weiter als Einsätze der gleichmäßigen Verteilung', () => {
    const beendet = (n: number, referee: number): Match => spiel(n, { matchStatus: 'finished', referee });
    const t = turnier(2, [beendet(1, 1), beendet(3, 1), beendet(5, 2), spiel(9, { referee: undefined })]);
    expect(neu(t)).toEqual([1, 1, 2, 2]);
  });
});

describe('neu verteilen: angepfiffene Spiele ohne Schiedsrichter', () => {
  it('ein beendetes Spiel ohne Schiedsrichter verbraucht keinen', () => {
    const t = turnier(1, [
      spiel(1, { matchStatus: 'finished', referee: 1 }),
      spiel(2, { matchStatus: 'finished', referee: undefined }),
      spiel(3, { field: 3, scheduledTime: at(0), referee: undefined }),
    ]);
    expect(neu(t)).toEqual([1, undefined, 1]);
  });

  it.each(['running', 'paused', 'finished'] as const)('ein Spiel im Stand „%s“ ohne Schiedsrichter nimmt dem Spiel daneben seinen nicht weg', (matchStatus) => {
    const t = hallencup({
      refereeConfig: { mode: 'organizer', numberOfReferees: 1, manualAssignments: { s2: 1 } },
      matches: [spiel(1, { matchStatus, referee: undefined }), spiel(2, { referee: 1 })],
    });
    expect(neu(t)).toEqual([undefined, 1]);
    expect(redistributeOpenReferees(t).overwrittenManualIds).toEqual([]);
  });
});
