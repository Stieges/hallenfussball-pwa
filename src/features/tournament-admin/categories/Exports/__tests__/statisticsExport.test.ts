/** Der Statistik-Export reicht die Turnierfarbe aus dem Logo an das PDF weiter (@DR-069), ohne Logo gilt das App-Grün. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { zebraTone } from '../../../../../lib/color/accent';
import { createMockTournament } from '../../../../../test/factories';

const calls = vi.hoisted(() => ({ load: vi.fn(), pdf: vi.fn() }));
vi.mock('../../../../../core/storage/tournamentGraphicsStore', () => ({ tournamentGraphicsStore: { load: calls.load } }));
vi.mock('../../../../../lib/pdf/statisticsPdf', () => ({ exportStatisticsToPDF: calls.pdf }));

import { exportStatistics } from '../statisticsExport';

const BLUE = '#1d4ed8';
const tournament = createMockTournament({ id: 't-1' });
const logo = { dataUrl: 'data:image/png;base64,AA==', width: 100, height: 100 };

beforeEach(() => { calls.load.mockReset(); calls.pdf.mockReset().mockResolvedValue('saved'); });

describe('@DR-069 Akzent des Statistik-Exports', () => {
  it('@DR-069 mit linkem Logo: dessen Farbe und heller Ton', async () => {
    calls.load.mockResolvedValue({ left: logo, accent: BLUE });
    await exportStatistics(tournament, undefined);
    expect(calls.load).toHaveBeenCalledWith('t-1');
    expect(calls.pdf.mock.calls[0]?.[3]).toEqual({ accent: { line: BLUE, tint: zebraTone(BLUE) } });
  });

  it.each([['ohne Grafiken', () => Promise.resolve({})], ['Speicher nicht lesbar', () => Promise.reject(new Error('x'))]])(
    '@DR-069 %s: Vorgabe (App-Grün)', async (_name, load) => {
      calls.load.mockImplementation(load);
      await exportStatistics(tournament, undefined);
      expect(calls.pdf.mock.calls[0]?.[3]).toEqual({});
    });
});
