/**
 * @EK-015 / @EK-017 (Record ergebnisse-korrigieren), reine Funktion „Folgen einer Korrektur im K.-o.“:
 * Halbfinale 1 „Heim gegen Gast“ ist mit 2:1 beendet; Finale „Sieger Halbfinale 1 gegen Süd“, Spiel um Platz 3 „Verlierer Halbfinale 1 gegen Süd“.
 * Grundriss @EK-015: Olli ändert auf 2:3 → Gast statt Heim ins Finale, Heim statt Gast ins Spiel um Platz 3; Zeilen „laufen“ / „sind beendet“.
 * @EK-017: 3:1 (Sieger bleibt) → keine Folgen.
 */
import { describe, expect, it } from 'vitest';
import { koFolgenVorschau } from '../koFolgenVorschau';
import { createMockMatch } from '../../../test/factories';
import { resultOf, slots, testUuid, vs } from '../../../test/matchSlotFixtures';
import { resolveSlot, teamSlot } from '../../models/matchSlot';
import type { Match, MatchStatus } from '../../../types/tournament';

const HEIM = testUuid(1);
const GAST = testUuid(2);
const SUED = testUuid(3);
const HF1 = testUuid(11);
const FINALE = testUuid(12);
const PLATZ3 = testUuid(13);

function cup(status: MatchStatus, extra: Match[] = []): { matches: Match[] } {
  return {
    matches: [
      createMockMatch({ id: HF1, matchNumber: 12, group: undefined, phase: 'semifinal', isFinal: true, ...vs(HEIM, GAST), matchStatus: 'finished' }),
      createMockMatch({ id: FINALE, matchNumber: 14, group: undefined, phase: 'final', isFinal: true, finalType: 'final', ...slots(resultOf(HF1, 'winner'), teamSlot(SUED)), matchStatus: status }),
      createMockMatch({ id: PLATZ3, matchNumber: 13, group: undefined, phase: 'final', isFinal: true, finalType: 'thirdPlace', ...slots(resultOf(HF1, 'loser'), teamSlot(SUED)), matchStatus: status }),
      ...extra,
    ],
  };
}

const bisher = { a: 2, b: 1 };

describe('koFolgenVorschau', () => {
  it.each([
    { stand: 'laufen', status: 'running' as const },
    { stand: 'sind beendet', status: 'finished' as const },
  ])('@EK-015 Zeile „$stand“: 2:1 → 2:3 nennt Finale (Gast statt Heim) und Spiel um Platz 3 (Heim statt Gast)', ({ status }) => {
    const folgen = koFolgenVorschau(cup(status), HF1, bisher, { a: 2, b: 3 });
    expect(folgen).toEqual([
      { folgespielId: FINALE, matchNumber: 14, art: 'final', seite: 'A', bisherTeamId: HEIM, neuTeamId: GAST, status },
      { folgespielId: PLATZ3, matchNumber: 13, art: 'thirdPlace', seite: 'A', bisherTeamId: GAST, neuTeamId: HEIM, status },
    ]);
  });

  it('@EK-015: die Seite stammt aus dem Platz (auch wenn der Server die Seite schon aufgelöst hat, Herkunft in resolvedFrom)', () => {
    const t = cup('running');
    t.matches[1] = { ...t.matches[1], slotA: resolveSlot({ kind: 'matchResult', matchId: HF1, role: 'winner' }, HEIM) };
    const folgen = koFolgenVorschau(t, HF1, bisher, { a: 2, b: 3 });
    expect(folgen.map((f) => [f.matchNumber, f.seite, f.bisherTeamId, f.neuTeamId])).toEqual([[14, 'A', HEIM, GAST], [13, 'A', GAST, HEIM]]);
  });

  it('@EK-015: nicht angepfiffene Folgespiele liefern den Status „scheduled“ (die Anzeige entscheidet, sie nicht zu nennen)', () => {
    const folgen = koFolgenVorschau(cup('scheduled'), HF1, bisher, { a: 2, b: 3 });
    expect(folgen.map((f) => f.status)).toEqual(['scheduled', 'scheduled']);
  });

  it('@EK-015: pausiert zählt als „running“', () => {
    expect(koFolgenVorschau(cup('paused'), HF1, bisher, { a: 2, b: 3 }).map((f) => f.status)).toEqual(['running', 'running']);
  });

  it('@EK-017 Gegenbeispiel: 2:1 → 3:1 (Sieger bleibt) nennt keine Folgen', () => {
    expect(koFolgenVorschau(cup('finished'), HF1, bisher, { a: 3, b: 1 })).toEqual([]);
  });

  it('Strafstoßsieger kippt: 1:1 mit 4:3 für Heim → Korrektur auf 1:1 mit 3:4 nennt beide Folgespiele', () => {
    const folgen = koFolgenVorschau(cup('running'), HF1, { a: 1, b: 1, penalty: { a: 4, b: 3 } }, { a: 1, b: 1, penalty: { a: 3, b: 4 } });
    expect(folgen.map((f) => [f.matchNumber, f.bisherTeamId, f.neuTeamId])).toEqual([[14, HEIM, GAST], [13, GAST, HEIM]]);
  });

  it('Strafstoßsieger bleibt: gleicher Sieger nach Korrektur nennt nichts', () => {
    expect(koFolgenVorschau(cup('running'), HF1, { a: 1, b: 1, penalty: { a: 4, b: 3 } }, { a: 2, b: 2, penalty: { a: 5, b: 4 } })).toEqual([]);
  });

  it('Strafstoß fällt weg: 1:1 (4:3 Heim) → 1:2 nennt die Folgen', () => {
    expect(koFolgenVorschau(cup('running'), HF1, { a: 1, b: 1, penalty: { a: 4, b: 3 } }, { a: 1, b: 2 })).toHaveLength(2);
  });

  it('Halbfinale ohne Spiel um Platz 3: nur das Finale', () => {
    const t = cup('running');
    const ohnePlatz3 = { matches: t.matches.filter((m) => m.id !== PLATZ3) };
    expect(koFolgenVorschau(ohnePlatz3, HF1, bisher, { a: 2, b: 3 }).map((f) => f.art)).toEqual(['final']);
  });

  it('die Folgen gehören nur zu diesem Spiel: ein Finale, das von Halbfinale 2 abhängt, bleibt außen vor', () => {
    const HF2 = testUuid(21);
    const t = cup('running', [createMockMatch({ id: testUuid(22), matchNumber: 15, group: undefined, phase: 'final', isFinal: true, finalType: 'fifthSixth', ...slots(resultOf(HF2, 'winner'), teamSlot(SUED)), matchStatus: 'running' })]);
    expect(koFolgenVorschau(t, HF1, bisher, { a: 2, b: 3 })).toHaveLength(2);
  });

  it('ohne Entscheidung nach der Korrektur (Remis ohne Strafstoß) oder ohne bisherigen Sieger: keine Aussage', () => {
    expect(koFolgenVorschau(cup('running'), HF1, bisher, { a: 2, b: 2 })).toEqual([]);
    expect(koFolgenVorschau(cup('running'), HF1, { a: 2, b: 2 }, { a: 2, b: 3 })).toEqual([]);
  });

  it('unbekanntes Spiel oder offene Seite im Ausgangsspiel: leer, wirft nicht', () => {
    expect(koFolgenVorschau(cup('running'), testUuid(99), bisher, { a: 2, b: 3 })).toEqual([]);
  });
});
