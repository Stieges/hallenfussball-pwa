/**
 * @EK-010, @ET-065: Die vorläufige Liste füllt „ohne Nummer“ nur aus dem frisch geladenen Spielzustand auf – nie beim Laden,
 * bei veralteter Signatur oder nach einem Ladefehler; ohne Spielsteuerung aus dem Spiel selbst (hf-9ld9).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { Match, Tournament } from '../../../types/tournament';
import type { EngineEventsById } from '../../../utils/calculations';
import { looseVs } from '../../../test/matchSlotFixtures';
import { MatchEngineContext, type MatchEngineContextValue } from '../../match-engine/matchEngineContextInstance';

const load = vi.hoisted(() => vi.fn());
vi.mock('../../match-engine/loadEngineEventsForExport', () => ({ loadEngineEventsForExport: load }));
import { useProvisionalScorers } from '../hooks/useProvisionalScorers';

const NORD = '00000000-0000-4000-8000-000000000c01';
const SUED = '00000000-0000-4000-8000-000000000c02';
const context = {} as MatchEngineContextValue;
const wrapper = ({ children }: { children: ReactNode }) => <MatchEngineContext.Provider value={context}>{children}</MatchEngineContext.Provider>;

const spiel = (scoreA: number, scoreB: number): Match => ({ id: 'm1', round: 1, field: 1, ...looseVs(NORD, SUED), matchStatus: 'finished', scoreA, scoreB });
const turnier = (scoreA = 3, scoreB = 1): Tournament => ({
  id: 't', teams: [{ id: NORD, name: 'FC Nord' }, { id: SUED, name: 'SV Süd' }], matches: [spiel(scoreA, scoreB)],
} as unknown as Tournament);

const geladen = (a: number, b: number): EngineEventsById => Object.assign(new Map([['m1', []]]), {
  goalFacts: new Map([['m1', { forfeit: false, skipped: false, missing: { [NORD]: a, [SUED]: b } }]]),
});
const fehlend = (rows: { kind: string; teamName: string; goals: number }[]) => rows.filter((r) => r.kind === 'noNumber').map((r) => `${r.teamName} ${String(r.goals)}`);

beforeEach(() => { load.mockReset(); });

describe('vorläufige Torschützen: „ohne Nummer“ nur aus frischem Stand', () => {
  it('lädt noch: nichts aufgefüllt', () => {
    load.mockReturnValue(new Promise(() => undefined));
    const { result } = renderHook(() => useProvisionalScorers(turnier(), true), { wrapper });
    expect(result.current.scorers).toEqual([]);
  });

  it('geladen: „ohne Nummer“ aus dem Lade-Ergebnis', async () => {
    load.mockResolvedValue(geladen(3, 1));
    const { result } = renderHook(() => useProvisionalScorers(turnier(), true), { wrapper });
    await waitFor(() => expect(fehlend(result.current.scorers)).toEqual(['FC Nord 3', 'SV Süd 1']));
  });

  it('Stand neu, Ereignisse alt: nichts aufgefüllt, bis der neue Stand geladen ist', async () => {
    load.mockResolvedValueOnce(geladen(3, 1));
    let liefere: (value: EngineEventsById) => void = () => undefined;
    load.mockReturnValueOnce(new Promise<EngineEventsById>((resolve) => { liefere = resolve; }));
    const { result, rerender } = renderHook(({ t }) => useProvisionalScorers(t, true), { wrapper, initialProps: { t: turnier(3, 1) } });
    await waitFor(() => expect(fehlend(result.current.scorers)).toHaveLength(2));

    rerender({ t: turnier(4, 1) });
    expect(fehlend(result.current.scorers)).toEqual([]);

    await act(async () => { liefere(geladen(4, 1)); await Promise.resolve(); });
    await waitFor(() => expect(fehlend(result.current.scorers)).toEqual(['FC Nord 4', 'SV Süd 1']));
  });

  it('Ladefehler: nichts aufgefüllt, Hinweis „evtl. unvollständig“', async () => {
    load.mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => useProvisionalScorers(turnier(), true), { wrapper });
    await waitFor(() => expect(result.current.incomplete).toBe(true));
    expect(result.current.scorers).toEqual([]);
  });

  it('ohne Spielsteuerung rechnet die Liste aus dem Spiel selbst', () => {
    const { result } = renderHook(() => useProvisionalScorers(turnier(), true));
    expect(fehlend(result.current.scorers)).toEqual(['FC Nord 3', 'SV Süd 1']);
    expect(load).not.toHaveBeenCalled();
  });
});
