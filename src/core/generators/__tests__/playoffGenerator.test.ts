import { describe, it, expect } from 'vitest';
import {
  generatePlayoffMatches,
  presetHasSemifinals,
  presetHasQuarterfinals,
  getExpectedMatchCount,
} from '../playoffGenerator';
import type { PlayoffMatch } from '../playoffGenerator';

// =============================================================================
// Helpers
// =============================================================================

function getMatchIds(matches: PlayoffMatch[]): string[] {
  return matches.map(m => m.id);
}

function assertDependsOnConsistency(matches: PlayoffMatch[]): void {
  const ids = new Set(getMatchIds(matches));
  for (const match of matches) {
    if (match.dependsOn) {
      for (const dep of match.dependsOn) {
        expect(ids.has(dep), `${match.id} depends on ${dep} which doesn't exist`).toBe(true);
      }
    }
  }
}

// =============================================================================
// preset: 'none'
// =============================================================================

describe('generatePlayoffMatches preset=none', () => {
  it('returns empty array', () => {
    expect(generatePlayoffMatches(2, { preset: 'none' })).toEqual([]);
  });
});

// =============================================================================
// Edge case: < 2 groups
// =============================================================================

describe('generatePlayoffMatches with < 2 groups', () => {
  it('returns empty array for 1 group, außer Top 4 (@TM-142)', () => {
    expect(generatePlayoffMatches(1, { preset: 'final-only' })).toEqual([]);
    expect(generatePlayoffMatches(1, { preset: 'top-4' }).length).toBeGreaterThan(0);
  });

  it('@TM-142 Gegenbeispiel: Top 4 bei einer Gruppe mit weniger als 4 Teams bricht sichtbar ab', () => {
    expect(() => generatePlayoffMatches(1, { preset: 'top-4' }, { A: 3 })).toThrow(/mindestens 4 Teams/);
    expect(generatePlayoffMatches(1, { preset: 'top-4' }, { A: 4 })).toHaveLength(4);
  });

  it('returns empty array for 0 groups', () => {
    expect(generatePlayoffMatches(0, { preset: 'final-only' })).toEqual([]);
  });
});

// =============================================================================
// preset: 'final-only'
// =============================================================================

describe('generatePlayoffMatches preset=final-only', () => {
  it('generates 1 final match for 2 groups', () => {
    const matches = generatePlayoffMatches(2, { preset: 'final-only' });
    expect(matches).toHaveLength(1);
    expect(matches[0].id).toBe('final');
    expect(matches[0].home).toBe('group-a-1st');
    expect(matches[0].away).toBe('group-b-1st');
    expect(matches[0].rank).toBe(1);
  });

  it('mehr Gruppen als Plätze (4 Gruppen, 2 Plätze): kein Finale nur aus Gruppe A und B (B1.4)', () => {
    expect(generatePlayoffMatches(4, { preset: 'final-only' })).toEqual([]);
  });
});

// =============================================================================
// preset: 'top-4'
// =============================================================================

describe('generatePlayoffMatches preset=top-4', () => {
  it('generates 4 matches for 2 groups (2 semis + 3rd + final)', () => {
    const matches = generatePlayoffMatches(2, { preset: 'top-4' });
    expect(matches).toHaveLength(4);

    const ids = getMatchIds(matches);
    expect(ids).toContain('semi1');
    expect(ids).toContain('semi2');
    expect(ids).toContain('third-place');
    expect(ids).toContain('final');
  });

  it('@TM-015 Vorlage Top 4 bei 2 Gruppen: HF1 = Erster A gegen Zweiter B (über Kreuz)', () => {
    const matches = generatePlayoffMatches(2, { preset: 'top-4' });
    const semi1 = matches.find(m => m.id === 'semi1')!;
    const semi2 = matches.find(m => m.id === 'semi2')!;

    // @TM-015 / Turniermodi „Vorlage Top 4“: HF1 = Erster A gegen Zweiter B, HF2 = Erster B gegen Zweiter A (über Kreuz)
    expect(semi1.home).toBe('group-a-1st');
    expect(semi1.away).toBe('group-b-2nd');
    expect(semi2.home).toBe('group-b-1st');
    expect(semi2.away).toBe('group-a-2nd');
  });

  it('final depends on both semifinals', () => {
    const matches = generatePlayoffMatches(2, { preset: 'top-4' });
    const final = matches.find(m => m.id === 'final')!;
    expect(final.dependsOn).toContain('semi1');
    expect(final.dependsOn).toContain('semi2');
    expect(final.home).toBe('semi1-winner');
    expect(final.away).toBe('semi2-winner');
  });

  it('third place depends on both semifinals', () => {
    const matches = generatePlayoffMatches(2, { preset: 'top-4' });
    const thirdPlace = matches.find(m => m.id === 'third-place')!;
    expect(thirdPlace.dependsOn).toContain('semi1');
    expect(thirdPlace.dependsOn).toContain('semi2');
    expect(thirdPlace.home).toBe('semi1-loser');
    expect(thirdPlace.away).toBe('semi2-loser');
    expect(thirdPlace.rank).toBe(3);
  });

  it('has consistent dependsOn references', () => {
    assertDependsOnConsistency(generatePlayoffMatches(2, { preset: 'top-4' }));
  });
});

// =============================================================================
// preset: 'top-8'
// =============================================================================

describe('generatePlayoffMatches preset=top-8', () => {
  it('2 Gruppen: in der Struktur ein Viertelfinale der ersten vier (ob es angeboten wird, prüft die Vorlage)', () => {
    const matches = generatePlayoffMatches(2, { preset: 'top-8' });

    expect(getMatchIds(matches)).toEqual(['qf1', 'qf2', 'qf3', 'qf4', 'semi1', 'semi2', 'third-place', 'final']);
  });

  it('4 Gruppen: Viertelfinale, Halbfinale, Platz 3 und Finale – keine Spiele aus Viertelfinal-Verlierern', () => {
    const matches = generatePlayoffMatches(4, { preset: 'top-8' });

    expect(getMatchIds(matches)).toEqual(['qf1', 'qf2', 'qf3', 'qf4', 'semi1', 'semi2', 'third-place', 'final']);
    expect(matches.flatMap((m) => [m.home, m.away]).filter((ref) => /^qf\d-loser$/.test(ref))).toEqual([]);
  });

  it('cross-seeds quarterfinals for 4 groups', () => {
    const matches = generatePlayoffMatches(4, { preset: 'top-8' });
    const qf1 = matches.find(m => m.id === 'qf1')!;
    const qf4 = matches.find(m => m.id === 'qf4')!;

    expect([qf1.home, qf1.away]).toEqual(['group-a-1st', 'group-b-2nd']);
    expect([qf4.home, qf4.away]).toEqual(['group-d-1st', 'group-c-2nd']);
  });

  it('semifinals depend on quarterfinals (HF1 = VF1/VF2, HF2 = VF3/VF4)', () => {
    const matches = generatePlayoffMatches(4, { preset: 'top-8' });
    const semi1 = matches.find(m => m.id === 'semi1')!;
    const semi2 = matches.find(m => m.id === 'semi2')!;

    expect([semi1.home, semi1.away]).toEqual(['qf1-winner', 'qf2-winner']);
    expect(semi1.dependsOn).toEqual(['qf1', 'qf2']);
    expect([semi2.home, semi2.away]).toEqual(['qf3-winner', 'qf4-winner']);
  });

  it('keine Finalrunde, wo beste Zweite nötig wären (3 Gruppen)', () => {
    expect(generatePlayoffMatches(3, { preset: 'top-8' })).toEqual([]);
  });

  it('has consistent dependsOn references', () => {
    assertDependsOnConsistency(generatePlayoffMatches(4, { preset: 'top-8' }));
  });
});

// =============================================================================
// preset: 'top-16'
// =============================================================================

describe('generatePlayoffMatches preset=top-16', () => {
  it('keine Struktur unter 8 Gruppen (beste n-te bzw. mehr als zwei je Gruppe)', () => {
    for (const groups of [2, 4, 6, 7]) {
      expect(generatePlayoffMatches(groups, { preset: 'top-16' })).toEqual([]);
    }
  });

  it('generates full R16 bracket for 8 groups', () => {
    const matches = generatePlayoffMatches(8, { preset: 'top-16' });
    const ids = getMatchIds(matches);

    // 8 R16 + 4 QF + 2 SF + third + final = 16
    expect(matches).toHaveLength(16);
    expect(ids.filter(id => id.startsWith('r16-'))).toHaveLength(8);
    expect(ids.filter(id => id.startsWith('qf'))).toHaveLength(4);
    expect(ids).toContain('semi1');
    expect(ids).toContain('semi2');
    expect(ids).toContain('third-place');
    expect(ids).toContain('final');
  });

  it('Achtelfinale nach der Setzregel: AF1 1A–2B, AF8 1H–2G', () => {
    const matches = generatePlayoffMatches(8, { preset: 'top-16' });
    const r161 = matches.find(m => m.id === 'r16-1')!;
    const r168 = matches.find(m => m.id === 'r16-8')!;

    expect([r161.home, r161.away]).toEqual(['group-a-1st', 'group-b-2nd']);
    expect([r168.home, r168.away]).toEqual(['group-h-1st', 'group-g-2nd']);
  });

  it('QF depends on R16 matches (VF1 = AF1/AF2)', () => {
    const matches = generatePlayoffMatches(8, { preset: 'top-16' });
    const qf1 = matches.find(m => m.id === 'qf1')!;

    expect(qf1.dependsOn).toEqual(['r16-1', 'r16-2']);
    expect([qf1.home, qf1.away]).toEqual(['r16-1-winner', 'r16-2-winner']);
  });

  it('has consistent dependsOn references', () => {
    assertDependsOnConsistency(generatePlayoffMatches(8, { preset: 'top-16' }));
  });
});

// =============================================================================
// preset: 'all-places'
// =============================================================================

describe('generatePlayoffMatches preset=all-places', () => {
  it('generates all placement matches for 2 groups (default groupSizes)', () => {
    const matches = generatePlayoffMatches(2, { preset: 'all-places' });
    const ids = getMatchIds(matches);

    // 2 semis + place78 + place56 + third + final = 6
    expect(ids).toContain('semi1');
    expect(ids).toContain('semi2');
    expect(ids).toContain('place78-direct');
    expect(ids).toContain('place56-direct');
    expect(ids).toContain('third-place');
    expect(ids).toContain('final');
    expect(matches).toHaveLength(6);
  });

  it('skips place78 when groups have < 4 teams', () => {
    const matches = generatePlayoffMatches(2, { preset: 'all-places' }, { A: 3, B: 3 });
    const ids = getMatchIds(matches);

    expect(ids).not.toContain('place78-direct');
    expect(ids).toContain('place56-direct');
    // 2 semis + place56 + third + final = 5
    expect(matches).toHaveLength(5);
  });

  it('skips both placement matches when groups have < 3 teams', () => {
    const matches = generatePlayoffMatches(2, { preset: 'all-places' }, { A: 2, B: 2 });
    const ids = getMatchIds(matches);

    expect(ids).not.toContain('place78-direct');
    expect(ids).not.toContain('place56-direct');
    // 2 semis + third + final = 4
    expect(matches).toHaveLength(4);
  });

  it('@TM-142 Top 4 bei 1 Gruppe: HF1 = Erster gegen Vierter, HF2 = Zweiter gegen Dritter', () => {
    const m = generatePlayoffMatches(1, { preset: 'top-4' });
    const semi1 = m.find(x => x.id === 'semi1')!;
    const semi2 = m.find(x => x.id === 'semi2')!;
    expect([semi1.home, semi1.away]).toEqual(['group-a-1st', 'group-a-4th']);
    expect([semi2.home, semi2.away]).toEqual(['group-a-2nd', 'group-a-3rd']);
    expect(m.map(x => x.id)).toEqual(expect.arrayContaining(['third-place', 'final']));
  });

  it('@TM-002 Gegenbeispiel: bei 1 Gruppe verweist keine Herkunft auf eine andere Gruppe', () => {
    const refs = generatePlayoffMatches(1, { preset: 'top-4' }).flatMap(x => [x.home, x.away]).filter(r => r.startsWith('group-'));
    expect(refs.length).toBeGreaterThan(0);
    expect(refs.every(r => r.startsWith('group-a-'))).toBe(true);
  });

  it('@TM-015 Halbfinale bei 2 Gruppen wie Top 4: HF1 = Erster A gegen Zweiter B, HF2 = Erster B gegen Zweiter A', () => {
    const matches = generatePlayoffMatches(2, { preset: 'all-places' });
    const semi1 = matches.find(m => m.id === 'semi1')!;
    const semi2 = matches.find(m => m.id === 'semi2')!;

    expect([semi1.home, semi1.away]).toEqual(['group-a-1st', 'group-b-2nd']);
    expect([semi2.home, semi2.away]).toEqual(['group-b-1st', 'group-a-2nd']);
  });

  it('place56 uses 3rd place from each group', () => {
    const matches = generatePlayoffMatches(2, { preset: 'all-places' });
    const place56 = matches.find(m => m.id === 'place56-direct')!;

    expect(place56.home).toBe('group-a-3rd');
    expect(place56.away).toBe('group-b-3rd');
    expect(place56.rank).toEqual([5, 6]);
  });

  it('place78 uses 4th place from each group', () => {
    const matches = generatePlayoffMatches(2, { preset: 'all-places' });
    const place78 = matches.find(m => m.id === 'place78-direct')!;

    expect(place78.home).toBe('group-a-4th');
    expect(place78.away).toBe('group-b-4th');
    expect(place78.rank).toEqual([7, 8]);
  });

  it('final depends on all placement matches', () => {
    const matches = generatePlayoffMatches(2, { preset: 'all-places' });
    const final = matches.find(m => m.id === 'final')!;

    expect(final.dependsOn).toContain('semi1');
    expect(final.dependsOn).toContain('semi2');
    expect(final.dependsOn).toContain('third-place');
    expect(final.dependsOn).toContain('place56-direct');
    expect(final.dependsOn).toContain('place78-direct');
  });

  it('„Alle Plätze“ gibt es nur bei 2 Gruppen', () => {
    for (const groups of [3, 4, 8]) {
      expect(generatePlayoffMatches(groups, { preset: 'all-places' })).toEqual([]);
    }
  });

  it('has consistent dependsOn references', () => {
    assertDependsOnConsistency(generatePlayoffMatches(2, { preset: 'all-places' }));
  });
});

// =============================================================================
// presetHasSemifinals
// =============================================================================

describe('presetHasSemifinals', () => {
  it('returns true for top-4, top-8, all-places', () => {
    expect(presetHasSemifinals('top-4')).toBe(true);
    expect(presetHasSemifinals('top-8')).toBe(true);
    expect(presetHasSemifinals('all-places')).toBe(true);
  });

  it('returns false for none, final-only, top-16', () => {
    expect(presetHasSemifinals('none')).toBe(false);
    expect(presetHasSemifinals('final-only')).toBe(false);
    expect(presetHasSemifinals('top-16')).toBe(false);
  });
});

// =============================================================================
// presetHasQuarterfinals
// =============================================================================

describe('presetHasQuarterfinals', () => {
  it('returns true for top-8, all-places', () => {
    expect(presetHasQuarterfinals('top-8')).toBe(true);
    expect(presetHasQuarterfinals('all-places')).toBe(true);
  });

  it('returns false for none, final-only, top-4, top-16', () => {
    expect(presetHasQuarterfinals('none')).toBe(false);
    expect(presetHasQuarterfinals('final-only')).toBe(false);
    expect(presetHasQuarterfinals('top-4')).toBe(false);
    expect(presetHasQuarterfinals('top-16')).toBe(false);
  });
});

// =============================================================================
// getExpectedMatchCount
// =============================================================================

describe('getExpectedMatchCount', () => {
  it('returns 0 for none', () => {
    expect(getExpectedMatchCount('none', 2)).toBe(0);
  });

  it('returns 1 for final-only', () => {
    expect(getExpectedMatchCount('final-only', 2)).toBe(1);
  });

  it('returns 4 for top-4 with 2 groups', () => {
    expect(getExpectedMatchCount('top-4', 2)).toBe(4);
  });

  it('returns 8 for top-8 with 4 groups', () => {
    expect(getExpectedMatchCount('top-8', 4)).toBe(8);
  });

  it('returns 16 for top-16 with 8 groups', () => {
    expect(getExpectedMatchCount('top-16', 8)).toBe(16);
  });

  it('returns 6 for all-places with 2 groups (default sizes)', () => {
    expect(getExpectedMatchCount('all-places', 2)).toBe(6);
  });
});
