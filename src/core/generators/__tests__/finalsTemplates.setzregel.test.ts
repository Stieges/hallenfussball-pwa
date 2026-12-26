/**
 * B1.4 – Vorlagen nach der Setzregel über den echten Weg (`publish` → Cloud-Zeilen), mit eingeschaltetem Schalter.
 * Record Turniermodi: @TM-170, @TM-171, @TM-172, @TM-173. `:teil`, weil die Finalrunde ab 3 Gruppen bis B1.5 gesperrt
 * bleibt und das Achtelfinale (B3.2) fehlt.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../finalsSwitches', () => ({
  FINALS_NEW_TEMPLATES_ENABLED: true, FINALS_ALLOCATION_ENABLED: false, FINALS_ROUND_OF_16_ENABLED: false,
}));

import type { FinalsConfig } from '../../../types/tournament';
import { cupInput, firstRound, GROUPS, lines, originShort, publishedFinals, type Origin, type Row } from './finalsSetzregelKit';

const publish = (preset: FinalsConfig['preset'], groups: number, perGroup: number) =>
  publishedFinals(cupInput({ preset }, GROUPS.slice(0, groups), perGroup));

const byShort = (finals: readonly Row[], name: string): string | undefined => lines(finals).find((l) => l.startsWith(`${name} `));

describe('@TM-170:teil Die Vorlage je Gruppenzahl und Feld nennt für jedes Spiel die Herkunft beider Seiten', () => {
  it.each<[number, number, FinalsConfig['preset'], number, string[]]>([
    [2, 2, 'final-only', 4, ['Finale 1A – 1B']],
    [2, 4, 'top-4', 4, ['HF1 1A – 2B', 'HF2 1B – 2A']],
    [2, 8, 'top-8', 5, ['VF1 1A – 4B', 'VF2 2B – 3A', 'VF3 1B – 4A', 'VF4 2A – 3B']],
    [4, 4, 'top-4', 4, ['HF1 1A – 1B', 'HF2 1C – 1D']],
    [4, 8, 'top-8', 4, ['VF1 1A – 2B', 'VF2 1C – 2D', 'VF3 1B – 2A', 'VF4 1D – 2C']],
    [8, 8, 'top-8', 3, ['VF1 1A – 1B', 'VF2 1C – 1D', 'VF3 1E – 1F', 'VF4 1G – 1H']],
  ])('@TM-170:teil %i Gruppen, %i Teams', async (groups, _teams, preset, perGroup, expected) => {
    const { finals } = await publish(preset, groups, perGroup);

    expect(lines(firstRound(finals), finals)).toEqual(expected);
  });
});

describe('@TM-171:teil Bei 4 Gruppen spielen die ersten zwei das Viertelfinale über Kreuz', () => {
  it('@TM-171:teil Viertelfinale 1 ist „Erster Gruppe A gegen Zweiter Gruppe B“', async () => {
    const { finals } = await publish('top-8', 4, 4);
    expect(byShort(finals, 'VF1')).toBe('VF1 1A – 2B');
  });

  it('@TM-171:teil Viertelfinale 3 ist „Erster Gruppe B gegen Zweiter Gruppe A“', async () => {
    const { finals } = await publish('top-8', 4, 4);
    expect(byShort(finals, 'VF3')).toBe('VF3 1B – 2A');
  });

  it('@TM-171:teil Erster und Zweiter derselben Gruppe stehen in verschiedenen Hälften', async () => {
    const { finals } = await publish('top-8', 4, 4);
    const half = (group: string, rank: number): number => {
      const match = firstRound(finals).find((r) => [r.origin_a, r.origin_b].some((o) => {
        const origin = o as unknown as Origin;
        return origin.group === group && origin.rank === rank;
      }));
      const number = Number(/\d/.exec(match?.label ?? '')?.[0]);
      return number <= 2 ? 1 : 2;
    };
    for (const group of ['A', 'B', 'C', 'D']) {
      expect([half(group, 1), half(group, 2)].sort()).toEqual([1, 2]);
    }
  });

  it('@TM-171:teil Halbfinale 1 lautet „Sieger Viertelfinale 1 gegen Sieger Viertelfinale 2“', async () => {
    const { finals } = await publish('top-8', 4, 4);
    expect(byShort(finals, 'HF1')).toBe('HF1 Sieger VF1 – Sieger VF2');
    expect(byShort(finals, 'HF2')).toBe('HF2 Sieger VF3 – Sieger VF4');
    expect(byShort(finals, 'Finale')).toBe('Finale Sieger HF1 – Sieger HF2');
    expect(byShort(finals, 'P3')).toBe('P3 Verlierer HF1 – Verlierer HF2');
  });

  it('@TM-171:teil die Herkunft nennt die echten Gruppen („Nord, Süd, Ost, West“) in Sortierfolge', async () => {
    const { finals } = await publishedFinals(cupInput({ preset: 'top-8' }, ['Nord', 'Süd', 'Ost', 'West'], 4));
    // Sortierfolge: Nord = A, Ost = B, Süd = C, West = D
    expect(lines(firstRound(finals), finals)).toEqual([
      'VF1 1Nord – 2Ost', 'VF2 1Süd – 2West', 'VF3 1Ost – 2Nord', 'VF4 1West – 2Süd',
    ]);
  });
});

describe('@TM-172:teil Bei 4 Gruppen ist das Halbfinale der Gruppensieger voreingestellt', () => {
  it('@TM-172:teil mit der Vorgabe „4 Teams“: HF1 1A – 1B, HF2 1C – 1D, Spiel um Platz 3 vorgewählt, keines um 5 oder 7', async () => {
    const { finals } = await publish('top-4', 4, 4);

    expect(lines(finals)).toEqual([
      'HF1 1A – 1B', 'HF2 1C – 1D', 'P3 Verlierer HF1 – Verlierer HF2', 'Finale Sieger HF1 – Sieger HF2',
    ]);
    expect(finals.map((r) => r.phase)).toEqual(['semifinal', 'semifinal', 'final', 'final']);
  });

  it('@TM-172:teil mit 8 Teams gibt es ein Viertelfinale der ersten zwei jeder Gruppe', async () => {
    const { finals } = await publish('top-8', 4, 4);
    const quarter = firstRound(finals);
    const places = quarter.flatMap((r) => [r.origin_a, r.origin_b]).map((o) => originShort(o, finals));

    expect(quarter.map((r) => r.phase)).toEqual(['quarterfinal', 'quarterfinal', 'quarterfinal', 'quarterfinal']);
    expect([...places].sort()).toEqual(['1A', '1B', '1C', '1D', '2A', '2B', '2C', '2D']);
  });
});

/** Runde, in der zwei Plätze frühestens aufeinandertreffen: der Kette „Sieger von …“ folgen. */
function earliestMeeting(finals: readonly Row[], first: string, second: string): string | undefined {
  const pathOf = (place: string): Row[] => {
    const path: Row[] = [];
    let match = firstRound(finals).find((r) => [r.origin_a, r.origin_b].some((o) => originShort(o, finals) === place));
    while (match !== undefined) {
      path.push(match);
      const current: Row = match;
      match = finals.find((r) => [r.origin_a, r.origin_b].some((o) => {
        const origin = o as unknown as Origin;
        return origin.kind === 'matchResult' && origin.role === 'winner' && origin.matchId === current.id;
      }));
    }
    return path;
  };
  const other = new Set(pathOf(second).map((r) => r.id));
  const meeting = pathOf(first).find((r) => other.has(r.id));
  return meeting === undefined ? undefined : meeting.phase ?? undefined;
}

describe('@TM-173:teil Teams derselben Gruppe sehen sich so spät wie möglich wieder', () => {
  it.each<[number, number, number, string, string]>([
    [4, 8, 4, '2A', 'final'],
    [2, 8, 5, '3A', 'semifinal'],
  ])('@TM-173:teil %i Gruppen, %i Teams: 1A trifft %s frühestens im Ziel', async (groups, _teams, perGroup, other, phase) => {
    const { finals } = await publish('top-8', groups, perGroup);

    expect(earliestMeeting(finals, '1A', other)).toBe(phase);
  });
});
