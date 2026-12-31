/**
 * B1.5 PR 2a – `publish()` erzeugt mit der abgeleiteten Finalrunde und speichert die ursprüngliche Einstellung
 * (Record Turniermodi, @TM-181, @TM-004:teil).
 */
import { describe, expect, it, vi } from 'vitest';
import { TournamentCreationService } from '../TournamentCreationService';
import type { ITournamentRepository } from '../../repositories/ITournamentRepository';
import type { FinalsConfig, Tournament } from '../../../types/tournament';
import { cupInput, GROUPS, publishedFinals, lines } from '../../generators/__tests__/finalsSetzregelKit';

const publish = async (finalsConfig: FinalsConfig, groups: number, perGroup: number): Promise<Tournament> =>
  (await publishedFinals(cupInput(finalsConfig, GROUPS.slice(0, groups), perGroup))).tournament;

const finalsOf = async (finalsConfig: FinalsConfig, perGroup: number): Promise<string[]> => {
  const { finals } = await publishedFinals(cupInput(finalsConfig, GROUPS.slice(0, 2), perGroup));
  return lines(finals).map((line, i) => `${line} Feld ${String(finals[i].field)} ${String(finals[i].scheduled_start)}`);
};

describe('@TM-181 2 Gruppen mit „Alle Plätze“: dieselben Spiele wie vorher', () => {
  // Erwartung = was „Alle Plätze“ vor der Ableitung erzeugte: je Gruppengröße die Spiele um 7, 5, 3 und das Finale.
  it.each<[number, string[]]>([
    [2, ['HF1 1A – 2B', 'HF2 1B – 2A', 'P3 Verlierer HF1 – Verlierer HF2', 'Finale Sieger HF1 – Sieger HF2']],
    [3, ['HF1 1A – 2B', 'HF2 1B – 2A', 'P5 3A – 3B', 'P3 Verlierer HF1 – Verlierer HF2', 'Finale Sieger HF1 – Sieger HF2']],
    [4, ['HF1 1A – 2B', 'HF2 1B – 2A', 'P7 4A – 4B', 'P5 3A – 3B', 'P3 Verlierer HF1 – Verlierer HF2', 'Finale Sieger HF1 – Sieger HF2']],
  ])('@TM-181 2 × %i', async (perGroup, expected) => {
    const { finals } = await publishedFinals(cupInput({ preset: 'all-places' }, GROUPS.slice(0, 2), perGroup));

    expect(lines(finals)).toEqual(expected);
  });

  it('@TM-181 gleich wie „4 Teams“ mit allen Plätzen: Paarung, Feld und Beginn', async () => {
    expect(await finalsOf({ preset: 'all-places' }, 4)).toEqual(await finalsOf({ preset: 'top-4', placements: [3, 5, 7] }, 4));
  });

  it('@TM-181 gespeichert bleibt die ursprüngliche Einstellung', async () => {
    const stored = (await publish({ preset: 'all-places' }, 2, 4)).finalsConfig;

    expect(stored?.preset).toBe('all-places');
    expect(stored).not.toHaveProperty('placements');
  });
});

describe('@TM-004:teil Entwurf mit altem „Alle Plätze“ und 4 Gruppen', () => {
  it('wird wie „4 Teams“ erzeugt: Halbfinale, Spiel um Platz 3 und Finale; gespeichert bleibt „Alle Plätze“', async () => {
    vi.stubGlobal('window', { crypto: globalThis.crypto });
    const service = new TournamentCreationService({ save: vi.fn(), get: vi.fn() } as unknown as ITournamentRepository);

    const published = await service.publish(cupInput({ preset: 'all-places' }, GROUPS.slice(0, 4), 4));

    expect(published.finalsConfig?.preset).toBe('all-places');
    expect(published.matches.filter((match) => match.isFinal === true)).toHaveLength(4);
  });
});
