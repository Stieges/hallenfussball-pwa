/**
 * @TM-183: die Herkunft im lokalen Speicher. Eine unbekannte Art wird eingepackt, bleibt unverändert und wird wieder
 * ausgepackt, sobald die App die Art kennt. Nie doppelt einpacken.
 */
import { describe, expect, it } from 'vitest';
import { MatchSlotSchema, SlotSourceSchema, sourceToStored } from '../schemas/MatchSlotSchema';
import { TournamentSchema } from '../schemas/TournamentSchema';
import { pendingSlot, teamSlot } from '../matchSlot';
import { tournamentFromFixture } from '../../standings/__tests__/groupCompletionKit';
import { ZUKUNFT_RAW } from '../../../test/unbekannteHerkunftFixtures';
import { testUuid } from '../../../test/testIds';

const WRAPPED = { kind: 'unknown', raw: { ...ZUKUNFT_RAW } };
const GRUPPE = { kind: 'groupRank', group: 'A', rank: 1 };

describe('@TM-183 SlotSourceSchema', () => {
  it('@TM-183 unbekannte Art wird eingepackt, raw bleibt unverändert', () => {
    expect(SlotSourceSchema.parse({ ...ZUKUNFT_RAW })).toEqual(WRAPPED);
  });

  it('@TM-183 schon eingepackt: nie doppelt', () => {
    expect(SlotSourceSchema.parse(SlotSourceSchema.parse({ ...ZUKUNFT_RAW }))).toEqual(WRAPPED);
    expect(SlotSourceSchema.parse({ kind: 'unknown', raw: WRAPPED })).toEqual(WRAPPED);
  });

  it('@TM-183 gespeichertes „unknown“ mit inzwischen bekannter Art wird ausgepackt', () => {
    expect(SlotSourceSchema.parse({ kind: 'unknown', raw: GRUPPE })).toEqual(GRUPPE);
    const resultat = { kind: 'matchResult', matchId: testUuid(5), role: 'winner' };
    expect(SlotSourceSchema.parse({ kind: 'unknown', raw: resultat })).toEqual(resultat);
  });

  it('@TM-183 die Konstruktoren nehmen die eingepackte Herkunft an', () => {
    const source = SlotSourceSchema.parse({ ...ZUKUNFT_RAW });
    expect(pendingSlot(source)).toEqual({ kind: 'pending', source: WRAPPED });
    expect(teamSlot(testUuid(1), source)).toMatchObject({ resolvedFrom: WRAPPED });
  });

  it('@TM-183 sourceToStored: unbekannt → raw, bekannt → unverändert', () => {
    expect(sourceToStored(SlotSourceSchema.parse({ ...ZUKUNFT_RAW }))).toEqual(ZUKUNFT_RAW);
    expect(sourceToStored(SlotSourceSchema.parse(GRUPPE))).toEqual(GRUPPE);
  });

  it.each([
    ['groupRank ohne group', { kind: 'groupRank', rank: 1 }],
    ['ohne kind', { group: 'A', rank: 1 }],
    ['eingepackt ohne raw', { kind: 'unknown' }],
    ['eingepackt, raw ohne kind', { kind: 'unknown', raw: { x: 1 } }],
    ['eingepackt, bekannte Art kaputt', { kind: 'unknown', raw: { kind: 'groupRank', rank: 1 } }],
    ['kein Objekt', 'future'],
  ])('@TM-183 Gegenbeispiel %s wird abgelehnt', (_name, input) => {
    expect(SlotSourceSchema.safeParse(input).success).toBe(false);
  });

  it('@TM-183 pending ohne source bleibt ungültig', () => {
    expect(MatchSlotSchema.safeParse({ kind: 'pending' }).success).toBe(false);
  });
});

describe('@TM-183 lokaler Speicher', () => {
  const mitZukunft = () => {
    const tournament = tournamentFromFixture('hallencup');
    const matches = tournament.matches.map((m) => (m.label === '1. Halbfinale'
      ? { ...m, slotB: { kind: 'pending' as const, source: { ...ZUKUNFT_RAW } }, originB: { ...ZUKUNFT_RAW } }
      : m));
    return JSON.parse(JSON.stringify({ ...tournament, matches })) as unknown;
  };
  const lese = (value: unknown) => TournamentSchema.parse(value);
  const hf = (t: ReturnType<typeof lese>) => t.matches.find((m) => m.label === '1. Halbfinale');

  it('@TM-183 die Prüfung beim Laden nimmt das Turnier an; speichern und neu laden erhält raw', () => {
    const erst = lese(mitZukunft());
    expect(hf(erst)?.slotB).toEqual({ kind: 'pending', source: WRAPPED });
    const neu = lese(JSON.parse(JSON.stringify(erst)));
    expect(hf(neu)?.slotB).toEqual({ kind: 'pending', source: WRAPPED });
    expect(hf(neu)?.originB).toEqual(WRAPPED);
  });
});
