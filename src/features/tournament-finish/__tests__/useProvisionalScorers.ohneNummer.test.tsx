/**
 * @EK-010, @ET-065: Die vorläufige Liste rechnet immer aus Stand und Ereignissen desselben Ladens: beim ersten Laden „wird
 * geladen“, bei geändertem Stand bleibt die letzte vollständige Liste, nach einem Ladefehler wird nichts aufgefüllt, ein
 * anderes Turnier sieht die alte Liste nie; ohne Spielsteuerung aus dem Spiel selbst (hf-9ld9).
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
import { CLOUD_READ_TIMEOUT_MS } from '../../../core/repositories/cloudAdoption';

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
  it('erstes Laden: „wird geladen“, noch keine Liste', () => {
    load.mockReturnValue(new Promise(() => undefined));
    const { result } = renderHook(() => useProvisionalScorers(turnier(), true), { wrapper });
    expect(result.current.scorers).toEqual([]);
    expect(result.current.loading).toBe(true);
  });

  it('geladen: „ohne Nummer“ aus dem Lade-Ergebnis', async () => {
    load.mockResolvedValue(geladen(3, 1));
    const { result } = renderHook(() => useProvisionalScorers(turnier(), true), { wrapper });
    await waitFor(() => expect(fehlend(result.current.scorers)).toEqual(['FC Nord 3', 'SV Süd 1']));
  });

  it('Stand neu, Ereignisse alt: die letzte vollständige Liste bleibt stehen, bis die neue geladen ist', async () => {
    load.mockResolvedValueOnce(geladen(3, 1));
    let liefere: (value: EngineEventsById) => void = () => undefined;
    load.mockReturnValueOnce(new Promise<EngineEventsById>((resolve) => { liefere = resolve; }));
    const { result, rerender } = renderHook(({ t }) => useProvisionalScorers(t, true), { wrapper, initialProps: { t: turnier(3, 1) } });
    await waitFor(() => expect(fehlend(result.current.scorers)).toHaveLength(2));

    rerender({ t: turnier(4, 1) });
    expect(fehlend(result.current.scorers)).toEqual(['FC Nord 3', 'SV Süd 1']);
    expect(result.current.loading).toBe(false);

    await act(async () => { liefere(geladen(4, 1)); await Promise.resolve(); });
    await waitFor(() => expect(fehlend(result.current.scorers)).toEqual(['FC Nord 4', 'SV Süd 1']));
  });

  it('Ladefehler: nichts aufgefüllt, Hinweis „evtl. unvollständig“', async () => {
    load.mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => useProvisionalScorers(turnier(), true), { wrapper });
    await waitFor(() => expect(result.current.incomplete).toBe(true));
    expect(result.current.scorers).toEqual([]);
  });

  it('nie alte Tore mit neuem Stand: ein gebuchtes Tor der alten Liste wird nicht gegen den neuen Stand gerechnet', async () => {
    const tor = { id: 'g', type: 'GOAL' as const, timestampSeconds: 1, matchId: 'm1', scoreAfter: { home: 1, away: 0 }, payload: { teamId: NORD, playerNumber: 7 } };
    load.mockResolvedValueOnce(Object.assign(new Map([['m1', [tor]]]), { goalFacts: geladen(2, 1).goalFacts }));
    load.mockReturnValueOnce(new Promise(() => undefined));
    const { result, rerender } = renderHook(({ t }) => useProvisionalScorers(t, true), { wrapper, initialProps: { t: turnier(3, 1) } });
    await waitFor(() => expect(result.current.loading).toBe(false));
    const vorher = result.current.scorers;
    expect(vorher.map((r) => r.goals)).toEqual([1, 2, 1]);

    rerender({ t: turnier(0, 0) });
    expect(result.current.scorers).toEqual(vorher);
  });

  it('ohne `goalFacts` am Spiel: auch dann rechnet die veraltete Liste mit dem alten Stand, nicht mit dem neuen', async () => {
    const tor = { id: 'g', type: 'GOAL' as const, timestampSeconds: 1, matchId: 'm1', scoreAfter: { home: 1, away: 0 }, payload: { teamId: NORD, playerNumber: 7 } };
    load.mockResolvedValueOnce(new Map([['m1', [tor]]]));
    load.mockReturnValueOnce(new Promise(() => undefined));
    const { result, rerender } = renderHook(({ t }) => useProvisionalScorers(t, true), { wrapper, initialProps: { t: turnier(3, 1) } });
    await waitFor(() => expect(result.current.loading).toBe(false));
    const vorher = result.current.scorers;
    expect(fehlend(vorher)).toEqual(['FC Nord 2', 'SV Süd 1']);

    rerender({ t: turnier(0, 0) });
    expect(result.current.scorers).toEqual(vorher);
  });

  it('hf-k1ns das Lesen antwortet nie: nach der Obergrenze endet „wird geladen“, Hinweis „evtl. unvollständig“; eine späte Antwort gilt noch', async () => {
    vi.useFakeTimers();
    try {
      let liefere: (value: EngineEventsById) => void = () => undefined;
      load.mockReturnValue(new Promise<EngineEventsById>((resolve) => { liefere = resolve; }));
      const { result } = renderHook(() => useProvisionalScorers(turnier(), true), { wrapper });
      await act(async () => { await vi.advanceTimersByTimeAsync(CLOUD_READ_TIMEOUT_MS - 1); });
      expect(result.current.loading).toBe(true);
      expect(result.current.incomplete).toBe(false);
      await act(async () => { await vi.advanceTimersByTimeAsync(1); });
      expect(result.current.loading).toBe(false);
      expect(result.current.incomplete).toBe(true);

      await act(async () => { liefere(geladen(3, 1)); await vi.advanceTimersByTimeAsync(0); });
      expect(result.current.incomplete).toBe(false);
      expect(fehlend(result.current.scorers)).toEqual(['FC Nord 3', 'SV Süd 1']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('Ladefehler nach geladener Liste: die alte Liste gilt nicht weiter, kein „wird geladen“', async () => {
    load.mockResolvedValueOnce(geladen(3, 1));
    load.mockRejectedValueOnce(new Error('offline'));
    const { result, rerender } = renderHook(({ t }) => useProvisionalScorers(t, true), { wrapper, initialProps: { t: turnier(3, 1) } });
    await waitFor(() => expect(fehlend(result.current.scorers)).toHaveLength(2));
    rerender({ t: turnier(4, 1) });
    await waitFor(() => expect(result.current.incomplete).toBe(true));
    expect(result.current.scorers).toEqual([]);
    expect(result.current.loading).toBe(false);
  });

  it('anderes Turnier: die alte Liste wird verworfen, es lädt', async () => {
    load.mockResolvedValueOnce(geladen(3, 1));
    load.mockReturnValueOnce(new Promise(() => undefined));
    const { result, rerender } = renderHook(({ t }) => useProvisionalScorers(t, true), { wrapper, initialProps: { t: turnier(3, 1) } });
    await waitFor(() => expect(fehlend(result.current.scorers)).toHaveLength(2));
    rerender({ t: { ...turnier(3, 1), id: 'anderes' } });
    expect(result.current.scorers).toEqual([]);
    expect(result.current.loading).toBe(true);
    expect(result.current.incomplete).toBe(false);
  });

  it('ohne Spielsteuerung rechnet die Liste aus dem Spiel selbst', () => {
    const { result } = renderHook(() => useProvisionalScorers(turnier(), true));
    expect(fehlend(result.current.scorers)).toEqual(['FC Nord 3', 'SV Süd 1']);
    expect(load).not.toHaveBeenCalled();
  });
});
