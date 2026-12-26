/**
 * B1.2 – Setzregel (Record Turniermodi, „Finalrunde je Gruppenzahl“): jede gedruckte Zeile der Paarungstabellen und
 * jede Beispielzeile der Szenarien. Die Erwartung stammt aus der Anforderung, nie aus der Rechnung.
 */
import { describe, expect, it } from 'vitest';
import { firstRoundTemplate, followUpRound, seedFirstRound, seedingShape, type FinalsField, type TemplateSide } from '../knockoutSeeding';
import { PRINTED_CASES, PRINTED_TEMPLATES, type PrintedTemplate } from './fixtures/finalrunde-paarungen';
import { code, groupIndex, matchNames, meetingRound, spelled, subsets } from './knockoutSeedingHelpers';

/** „1C, 1E oder 1F“, „2G oder bester Dritter“, „bester Zweiter“ – Wortlaut der Tabellen. */
function printedSide(side: TemplateSide): string {
  if (side.kind === 'fixed') { return code(side.place); }
  const parts = side.options.filter((o) => o.rank < side.fillRank).map(code);
  if (side.options.some((o) => o.rank === side.fillRank)) {
    parts.push(`bester ${side.fillRank === 2 ? 'Zweiter' : 'Dritter'}`);
  }
  const last = parts.pop() ?? '';
  return `Z:${parts.length === 0 ? last : `${parts.join(', ')} oder ${last}`}`;
}

const template = (groups: number, field: number): PrintedTemplate => {
  const found = PRINTED_TEMPLATES.find((t) => t.groups === groups && t.field === field);
  if (!found) { throw new Error(`keine gedruckte Vorlage ${groups}/${field}`); }
  return found;
};

const fixedTemplates = PRINTED_TEMPLATES.filter((t) => t.matches.every(([, a, b]) => !a.startsWith('Z:') && !b.startsWith('Z:')));

describe('@TM-170 Vorlage je Gruppenzahl und Feld ohne Zuteilplatz', () => {
  it.each(fixedTemplates.map((t) => [t.groups, t.field, t] as const))('@TM-170 %i Gruppen, %i Teams: Spiele wie in der Tabelle', (groups, field, t) => {
    expect(spelled(groups, field, [])).toEqual(t.matches.map(([n, a, b]) => `${n} ${a} – ${b}`));
  });

  it.each([
    [2, 2, 'Finale 1A – 1B'],
    [2, 4, 'HF1 1A – 2B · HF2 1B – 2A'],
    [2, 8, 'VF1 1A – 4B · VF2 2B – 3A · VF3 1B – 4A · VF4 2A – 3B'],
    [4, 4, 'HF1 1A – 1B · HF2 1C – 1D'],
    [4, 8, 'VF1 1A – 2B · VF2 1C – 2D · VF3 1B – 2A · VF4 1D – 2C'],
    [8, 8, 'VF1 1A – 1B · VF2 1C – 1D · VF3 1E – 1F · VF4 1G – 1H'],
    [8, 16, 'AF1 1A – 2B · AF2 1C – 2D · AF3 1E – 2F · AF4 1G – 2H · AF5 1B – 2A · AF6 1D – 2C · AF7 1F – 2E · AF8 1H – 2G'],
  ] as const)('@TM-170 Beispiel %i Gruppen, %i Teams: jeder Platz ist fest', (groups, field, expected) => {
    expect(spelled(groups, field, []).join(' · ')).toBe(expected);
    expect(firstRoundTemplate(groups, field).flatMap((m) => [m.home.kind, m.away.kind]).every((k) => k === 'fixed')).toBe(true);
  });
});

describe('Vorlagen mit Zuteilplätzen (Tabellen der Anforderung)', () => {
  it.each(PRINTED_TEMPLATES.map((t) => [t.groups, t.field, t] as const))('@TM-189 @TM-190 Vorlage %i Gruppen, %i Teams: feste und Zuteilplätze', (groups, field, t) => {
    const names = matchNames(field);
    const actual = firstRoundTemplate(groups, field).map((m, i) => [names[i], printedSide(m.home), printedSide(m.away)]);
    expect(actual).toEqual(t.matches);
  });
});

describe('Falltabellen: jede gedruckte Zeile', () => {
  it.each(PRINTED_CASES.map((c) => [c.groups, c.field, c.from, c] as const))('@TM-189 @TM-190 %i Gruppen, %i Teams, aus %s', (groups, field, from, c) => {
    const printed = new Map(c.matches.map((m) => [m.split(' ')[0], m]));
    const expected = template(groups, field).matches.map(([n, a, b]) => printed.get(n) ?? `${n} ${a} – ${b}`);
    expect(spelled(groups, field, from.split(' ').map(groupIndex))).toEqual(expected);
  });

  it('jede Zuteil-Vorlage hat für jede Auswahl der Auffüller-Gruppen eine gedruckte Zeile', () => {
    for (const t of PRINTED_TEMPLATES) {
      const { fillers } = seedingShape(t.groups, t.field);
      if (fillers === 0) { continue; }
      const printed = PRINTED_CASES.filter((c) => c.groups === t.groups && c.field === t.field);
      expect([t.groups, t.field, printed.length]).toEqual([t.groups, t.field, subsets(t.groups, fillers).length]);
    }
  });
});

describe('@TM-142 4 Teams in der Finalrunde bei 1 und 2 Gruppen', () => {
  it.each([
    [1, 'HF1 1A – 4A · HF2 2A – 3A'],
    [2, 'HF1 1A – 2B · HF2 1B – 2A'],
  ] as const)('@TM-142 %i Gruppe(n): Verbandsmuster', (groups, expected) => {
    expect(spelled(groups, 4, []).join(' · ')).toBe(expected);
  });
});

describe('@TM-171 @TM-172:teil 4 Gruppen', () => {
  it('@TM-171 8 Teams: VF1 und VF3 über Kreuz, Erster und Zweiter in verschiedenen Hälften, HF1 = Sieger VF1 gegen VF2', () => {
    const matches = spelled(4, 8, []);
    expect(matches[0]).toBe('VF1 1A – 2B');
    expect(matches[2]).toBe('VF3 1B – 2A');
    for (const group of ['A', 'B', 'C', 'D']) {
      const half = (place: string) => Math.floor(matches.findIndex((m) => m.includes(place)) / 2);
      expect(half(`1${group}`)).not.toBe(half(`2${group}`));
    }
    expect(followUpRound(4)[0]).toEqual({ home: 0, away: 1 });
  });

  it('@TM-172:teil 4 Teams: Halbfinale der Gruppensieger', () => {
    expect(spelled(4, 4, [])).toEqual(['HF1 1A – 1B', 'HF2 1C – 1D']);
  });
});

describe('@TM-173 Teams derselben Gruppe sehen sich so spät wie möglich wieder', () => {
  it.each([
    [4, 8, '1A', '2A', 3],
    [8, 16, '1A', '2A', 4],
    [2, 8, '1A', '3A', 2],
  ] as const)('@TM-173 %i Gruppen, %i Teams: %s und %s frühestens in Runde %i', (groups, field, first, second, round) => {
    expect(meetingRound(spelled(groups, field, []), first, second)).toBe(round);
  });
});

describe('@TM-178 Zahl der besten n-ten', () => {
  it.each([
    [2, 4, 2, 0], [3, 4, 1, 1], [3, 8, 2, 2], [4, 8, 2, 0], [5, 8, 1, 3], [6, 8, 1, 2], [6, 16, 2, 4], [7, 8, 1, 1], [7, 16, 2, 2],
  ] as const)('@TM-178 %i Gruppen, %i Teams: die ersten %i direkt, %i Auffüller', (groups, field, direct, fillers) => {
    expect(seedingShape(groups, field)).toEqual({ direct, fillers, fillRank: direct + 1 });
  });
});

describe('@TM-189 @TM-190 @TM-191 Beispielzeilen der Szenarien', () => {
  const full = (groups: number, field: FinalsField, from: string) => {
    const matches = spelled(groups, field, from.split(' ').map(groupIndex));
    const teams = matches.flatMap((m) => m.split(' ').filter((p) => /^\d[A-H]$/.test(p)));
    expect(new Set(teams).size).toBe(field);
    return matches.join(' · ');
  };

  it.each([
    [4, 'A', 'HF1 1A – 1C · HF2 1B – 2A'],
    [4, 'B', 'HF1 1A – 2B · HF2 1B – 1C'],
    [4, 'C', 'HF1 1A – 2C · HF2 1B – 1C'],
    [8, 'A B', 'VF1 1A – 3B · VF2 1B – 2C · VF3 1C – 3A · VF4 2A – 2B'],
    [8, 'A C', 'VF1 1A – 3C · VF2 1B – 2C · VF3 1C – 3A · VF4 2A – 2B'],
    [8, 'B C', 'VF1 1A – 3C · VF2 1B – 2C · VF3 1C – 3B · VF4 2A – 2B'],
  ] as const)('@TM-189 3 Gruppen, %i Teams, aus %s', (field, from, expected) => {
    expect(full(3, field, from)).toBe(expected);
  });

  it.each([
    [5, 8, 'A B C', 'VF1 1A – 2C · VF2 1B – 1E · VF3 1C – 2A · VF4 1D – 2B'],
    [5, 8, 'A B E', 'VF1 1A – 2E · VF2 1B – 1D · VF3 1C – 2A · VF4 1E – 2B'],
    [5, 8, 'B D E', 'VF1 1A – 2D · VF2 1B – 2E · VF3 1C – 2B · VF4 1D – 1E'],
    [5, 8, 'C D E', 'VF1 1A – 2C · VF2 1E – 2D · VF3 1C – 2E · VF4 1B – 1D'],
    [6, 8, 'A B', 'VF1 1A – 2B · VF2 1C – 1F · VF3 1D – 2A · VF4 1B – 1E'],
    [6, 8, 'A D', 'VF1 1A – 2D · VF2 1B – 1C · VF3 1D – 2A · VF4 1E – 1F'],
    [6, 8, 'D E', 'VF1 1A – 2D · VF2 1B – 1E · VF3 1D – 2E · VF4 1C – 1F'],
    [6, 8, 'E F', 'VF1 1A – 2E · VF2 1B – 1F · VF3 1D – 2F · VF4 1C – 1E'],
    [6, 16, 'A B C D', 'AF1 1A – 3D · AF2 1B – 2C · AF3 1D – 3A · AF4 2E – 2F · AF5 1C – 3B · AF6 1E – 2A · AF7 1F – 3C · AF8 2B – 2D'],
    [6, 16, 'A B D F', 'AF1 1A – 3D · AF2 1B – 2C · AF3 1D – 3B · AF4 2E – 2F · AF5 1C – 3F · AF6 1E – 2A · AF7 1F – 3A · AF8 2B – 2D'],
    [6, 16, 'C D E F', 'AF1 1A – 3D · AF2 1B – 2C · AF3 1D – 3C · AF4 2E – 2F · AF5 1C – 3F · AF6 1E – 2A · AF7 1F – 3E · AF8 2B – 2D'],
    [7, 8, 'B', 'VF1 1A – 1G · VF2 1B – 1C · VF3 1D – 1E · VF4 1F – 2B'],
    [7, 8, 'E', 'VF1 1A – 2E · VF2 1B – 1C · VF3 1D – 1E · VF4 1F – 1G'],
    [7, 16, 'A B', 'AF1 1A – 2G · AF2 1B – 2C · AF3 1D – 2E · AF4 1F – 3A · AF5 1C – 3B · AF6 1E – 2A · AF7 1G – 2B · AF8 2D – 2F'],
    [7, 16, 'A E', 'AF1 1A – 3E · AF2 1B – 2C · AF3 1D – 2E · AF4 1F – 2G · AF5 1C – 2F · AF6 1E – 2A · AF7 1G – 2B · AF8 2D – 3A'],
    [7, 16, 'F G', 'AF1 1A – 3F · AF2 1B – 2C · AF3 1D – 2E · AF4 1F – 2G · AF5 1C – 3G · AF6 1E – 2A · AF7 1G – 2B · AF8 2D – 2F'],
  ] as const)('@TM-190 %i Gruppen, %i Teams, aus %s', (groups, field, from, expected) => {
    expect(full(groups, field, from)).toBe(expected);
  });

  it.each([
    [3, 4, 'A', '2A', '1B'],
    [3, 4, 'B', '2B', '1A'],
    [3, 8, 'A', '3A', '1C'],
    [7, 8, 'A', '2A', '1F'],
    [7, 8, 'D', '2D', '1A'],
  ] as const)('@TM-191 %i Gruppen, %i Teams, bester n-ter aus %s: %s spielt gegen %s', (groups, field, group, team, opponent) => {
    const { fillers } = seedingShape(groups, field);
    const choices = subsets(groups, fillers).filter((s) => s.includes(groupIndex(group)));
    expect(choices.length).toBeGreaterThan(0);
    for (const choice of choices) {
      const match = spelled(groups, field, choice).find((m) => m.split(' ').includes(team))?.split(' ') ?? [];
      const other = [match[1], match[3]].find((p) => p !== team);
      expect(other).toBe(opponent);
      expect(other?.endsWith(group)).toBe(false);
    }
  });
});

describe('Aufruffehler', () => {
  it('falsche Zahl der Auffüller-Gruppen, doppelte Gruppe oder zu viele Gruppen für das Feld', () => {
    expect(() => seedFirstRound(3, 4, [])).toThrow();
    expect(() => seedFirstRound(3, 8, [1, 1])).toThrow();
    expect(() => seedFirstRound(3, 4, [3])).toThrow();
    expect(() => seedFirstRound(5, 4, [])).toThrow();
  });
});
