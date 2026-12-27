/**
 * B1.5 PR 2a – abgeleitete Wahl bei gespeicherten Einstellungen (Record Turniermodi, @TM-229, @TM-004).
 * `possiblePlacements` nennt die wählbaren Plätze, `effectiveFinalsChoice` leitet alte Einstellungen ab, ohne sie zu ändern.
 */
import { describe, expect, it } from 'vitest';
import { effectiveFinalsChoice, possiblePlacements } from '../finalsChoice';
import type { FinalsConfig, FinalsPreset, Match } from '../../../types/tournament';

const group = (id: string): Match => ({ id, round: 1, field: 1, group: 'A', phase: 'groupStage' }) as unknown as Match;
const final = (id: string, phase?: string): Match => ({ id, round: 9, field: 1, isFinal: true, ...(phase === undefined ? {} : { phase }) }) as unknown as Match;

const HALF = [group('g1'), final('s1', 'semifinal'), final('f', 'final')];

describe('@TM-004:teil possiblePlacements', () => {
  it.each<[FinalsPreset, number[], number[]]>([
    ['none', [4, 4], []],
    ['final-only', [4, 4], []],
    ['top-4', [2, 2], [3]],
    ['top-4', [3, 3], [3, 5]],
    ['top-4', [4, 4], [3, 5, 7]],
    ['top-4', [5, 3], [3, 5]],
    ['all-places', [4, 4], [3, 5, 7]],
    ['top-4', [4, 4, 4, 4], [3]],
    ['top-4', [8], [3]],
    ['top-8', [8, 8], [3]],
    ['top-16', [8, 8], [3]],
  ])('%s bei %j → %j', (preset, sizes, expected) => {
    expect(possiblePlacements(preset, sizes)).toEqual(expected);
  });
});

describe('@TM-229 altes „Top 8“/„Top 16“ mit 2 Gruppen bleibt ein Halbfinale', () => {
  it.each<[string, FinalsPreset, Match[]]>([
    ['mit gespeichertem Halbfinale', 'top-8', HALF],
    ['nur Gruppenspiele gespeichert', 'top-8', [group('g1'), group('g2')]],
    ['Finalspiele ohne phase', 'top-16', [group('g1'), final('s1'), final('f')]],
  ])('@TM-229 %s → 4 Teams', (_name, preset, matches) => {
    const config: FinalsConfig = { preset };

    expect(effectiveFinalsChoice(config, [4, 4], matches)).toEqual({ config: { preset: 'top-4' }, fourTeamsSoFar: true });
    expect(config).toEqual({ preset });
  });

  it.each<[string, FinalsConfig, number[], Match[]]>([
    ['mit „placements“ (ausdrücklich gewählt)', { preset: 'top-8', placements: [3] }, [4, 4], HALF],
    ['mit leerer Liste (ausdrücklich gewählt)', { preset: 'top-8', placements: [] }, [4, 4], HALF],
    ['Entwurf ohne Spiele', { preset: 'top-8' }, [4, 4], []],
    ['gespeichertes Viertelfinale', { preset: 'top-8' }, [4, 4], [group('g1'), final('q', 'quarterfinal')]],
    ['4 Gruppen', { preset: 'top-8' }, [4, 4, 4, 4], HALF],
    ['„Top 4“', { preset: 'top-4' }, [4, 4], HALF],
  ])('@TM-229 %s: bleibt unverändert', (_name, config, sizes, matches) => {
    expect(effectiveFinalsChoice(config, sizes, matches)).toEqual({ config, fourTeamsSoFar: false });
  });
});

describe('@TM-004:teil „Alle Plätze“ wird zu 4 Teams mit Platzierungsspielen', () => {
  it.each<[number[], number[] | undefined, number[]]>([
    [[3, 3], undefined, [3, 5]],
    [[4, 4, 4, 4], undefined, [3]],
    [[4, 4], undefined, [3, 5, 7]],
    [[2, 2], undefined, [3]],
    [[4, 4], [3, 7], [3, 7]],
    [[3, 3], [3, 5, 7], [3, 5]],
    [[4, 4], [], []],
  ])('Gruppen %j, gespeichert %j → %j', (sizes, stored, expected) => {
    const config: FinalsConfig = { preset: 'all-places', parallelSemifinals: false, ...(stored === undefined ? {} : { placements: stored }) };

    expect(effectiveFinalsChoice(config, sizes, [])).toEqual({
      config: { preset: 'top-4', parallelSemifinals: false, placements: expected }, fourTeamsSoFar: false,
    });
  });

  it('bei 1 Gruppe bleibt die Einstellung', () => {
    const config: FinalsConfig = { preset: 'all-places' };

    expect(effectiveFinalsChoice(config, [6], [])).toEqual({ config, fourTeamsSoFar: false });
  });
});
