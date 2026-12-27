/**
 * B1.5 PR 2a – der Import behält die Platzwahl der Finalrunde und erfindet keine Parallel-Häkchen
 * (Record Turniermodi, @TM-004, @TM-229).
 */
import { describe, expect, it } from 'vitest';
import { validateAndParseTournamentImport } from '../tournamentImporter';
import type { FinalsConfig } from '../../types/tournament';

function imported(finalsConfig: Record<string, unknown>): FinalsConfig | undefined {
  const file = JSON.stringify({
    title: 'Hallencup Nord', date: '2026-11-28', startTime: '09:00',
    teams: [1, 2, 3, 4].map((n) => ({ id: `t${String(n)}`, name: `Team ${String(n)}`, group: n < 3 ? 'A' : 'B' })),
    finalsConfig,
  });
  const result = validateAndParseTournamentImport(file, 'json');
  expect(result.errors).toEqual([]);
  return result.tournament?.finalsConfig;
}

describe('@TM-004:teil Import der Platzwahl', () => {
  it.each<[number[]]>([[[]], [[3]], [[3, 5, 7]]])('@TM-004:teil behält placements %j', (placements) => {
    expect(imported({ preset: 'top-8', placements })?.placements).toEqual(placements);
  });

  it.each<[unknown]>([['3'], [3], [null], [{}], [[3, '5']], [[3.5]]])('@TM-004:teil verwirft unbrauchbare placements %j', (placements) => {
    expect(imported({ preset: 'top-4', placements })).not.toHaveProperty('placements');
  });

  it('@TM-229 fehlende Parallel-Häkchen werden weggelassen, gesetzte übernommen', () => {
    const config = imported({ preset: 'top-4', parallelSemifinals: false });

    expect(config?.parallelSemifinals).toBe(false);
    expect(config).not.toHaveProperty('parallelQuarterfinals');
    expect(config).not.toHaveProperty('parallelRoundOf16');
  });
});
