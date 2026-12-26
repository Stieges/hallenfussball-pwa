/**
 * B1.4 – Prüfungen, die nur für neu erzeugte Pläne gelten (`generated: true`): jede Gruppe hat einen Weg in die erste
 * K.-o.-Runde, jede Seite hat eine Herkunft, kein erstes K.-o.-Spiel innerhalb einer Gruppe (Record Turniermodi,
 * @TM-002 und „Zusage“). Lesepfad und Import rufen ohne die Option.
 */
import { describe, expect, it } from 'vitest';
import { formatFinalsPlanError, validateFinalsPlan, type FinalsPlanMatch } from '../validateFinalsPlan';
import { groupRank, resultOf, slots, testUuid } from '../../../test/matchSlotFixtures';
import type { MatchSlot } from '../../models/schemas/MatchSlotSchema';

/** Spiel-IDs sind UUIDs; die Kurznamen der Fälle stehen für sie. */
const uid = (id: string): string => testUuid([...id].reduce((sum, c) => sum * 31 + c.charCodeAt(0), 7) % 100000);

const GROUPS = ['A', 'B', 'C', 'D'].map((id) => ({ id, teamCount: 4 }));

const match = (id: string, label: string, a: MatchSlot, b: MatchSlot, extra: Partial<FinalsPlanMatch> = {}): FinalsPlanMatch =>
  ({ id: uid(id), label, phase: 'quarterfinal', ...slots(a, b), ...extra });

const messages = (matches: readonly FinalsPlanMatch[], groups = GROUPS, generated = true): string[] => {
  const result = validateFinalsPlan(matches, groups, { generated });
  return result.ok ? [] : result.errors.map(formatFinalsPlanError);
};

const good = [
  match('v1', 'Viertelfinale 1', groupRank('A', 1), groupRank('B', 2)),
  match('v2', 'Viertelfinale 2', groupRank('C', 1), groupRank('D', 2)),
];

describe('@TM-002 erzeugter Plan: jede Gruppe kommt in der ersten K.-o.-Runde vor', () => {
  it('Gruppe C fehlt → „Viertelfinale: Gruppe C kommt nicht vor“ am ersten Spiel der Runde', () => {
    const plan = [good[0], match('v2', 'Viertelfinale 2', groupRank('D', 1), groupRank('A', 2))];

    expect(messages(plan)).toEqual(['Viertelfinale: Gruppe C kommt nicht vor']);
    const result = validateFinalsPlan(plan, GROUPS, { generated: true });
    expect(!result.ok && result.errors[0]).toMatchObject({ code: 'GROUP_WITHOUT_PATH', matchId: uid('v1'), phase: 'quarterfinal', group: 'C' });
    expect(!result.ok && result.errors[0].side).toBeUndefined();
  });

  it('eine Gruppe, die nur im Spiel um Platz 5 steht, gilt als ohne Weg', () => {
    const plan = [
      good[0],
      match('v2', 'Viertelfinale 2', groupRank('D', 1), groupRank('A', 2)),
      match('p5', 'Spiel um Platz 5', groupRank('C', 3), groupRank('D', 3), { phase: 'final', finalType: 'fifthSixth' }),
    ];

    expect(messages(plan)).toEqual(['Viertelfinale: Gruppe C kommt nicht vor']);
  });

  it('Gegenbeispiel: alle Gruppen vertreten → keine Meldung; leere Finalrunde ist kein Fehler', () => {
    expect(messages(good)).toEqual([]);
    expect(messages([])).toEqual([]);
  });
});

describe('@TM-002 erzeugter Plan: jeder Platz hat eine Herkunft', () => {
  it('Seite ohne Herkunft → Stelle und „ohne Herkunft“, auch in einer Folgerunde', () => {
    const open = { kind: 'team', teamId: '00000000-0000-4000-8000-000000000001' } as unknown as MatchSlot;
    const plan = [...good, match('h1', '1. Halbfinale', resultOf(uid('v1'), 'winner'), open, { phase: 'semifinal' })];

    expect(messages(plan)).toEqual(['Halbfinale 1, Gastseite: ohne Herkunft']);
  });

  it('Gegenbeispiel: eine unbekannte Art der Herkunft ist eine Herkunft (@TM-183)', () => {
    const unknown = { kind: 'pending', source: { kind: 'unknown', raw: { kind: 'neu' } } } as unknown as MatchSlot;
    const plan = [...good, match('h1', '1. Halbfinale', resultOf(uid('v1'), 'winner'), unknown, { phase: 'semifinal' })];

    expect(messages(plan)).toEqual([]);
  });
});

describe('erzeugter Plan: kein erstes K.-o.-Spiel innerhalb einer Gruppe', () => {
  const same = [match('v1', 'Viertelfinale 1', groupRank('C', 1), groupRank('C', 2))];

  it('beide aus Gruppe C → Meldung an der Gastseite', () => {
    const groups = [{ id: 'C', teamCount: 4 }, { id: 'D', teamCount: 4 }];
    const plan = [...same, match('v2', 'Viertelfinale 2', groupRank('D', 1), groupRank('D', 2))];

    expect(messages(plan, groups)).toEqual([
      'Viertelfinale 1, Gastseite: beide Teams kommen aus Gruppe C',
      'Viertelfinale 2, Gastseite: beide Teams kommen aus Gruppe D',
    ]);
  });

  it('Gegenbeispiel: bei 1 Gruppe keine Meldung', () => {
    expect(messages(same, [{ id: 'C', teamCount: 4 }])).toEqual([]);
  });
});

describe('ohne `generated` (Lesepfad, Import) keine der neuen Meldungen', () => {
  it('derselbe fehlerhafte Plan geht durch', () => {
    const open = { kind: 'team', teamId: '00000000-0000-4000-8000-000000000001' } as unknown as MatchSlot;
    const plan = [match('v1', 'Viertelfinale 1', groupRank('A', 1), groupRank('A', 2)), match('v2', 'Viertelfinale 2', open, open)];

    expect(validateFinalsPlan(plan, GROUPS)).toEqual({ ok: true });
    expect(validateFinalsPlan(plan, GROUPS, { generated: false })).toEqual({ ok: true });
  });
});
