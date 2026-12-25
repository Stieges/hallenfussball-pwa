/**
 * Abfrage-Regel der Folgen-Hinweise (Review H5, wie die Klärungsliste `useMatchReviews`): nur mit Recht manageLifecycle (Olli, Maria),
 * mit Netz und bei Cloud-Turnieren; Lesen beim Öffnen, alle 15 s, bei Sichtbarwerden, nach eigener Aktion. Gegenfälle: Tom (Helfer),
 * Gast, ohne Netz. @TM-075 („bleibt für Olli und Maria sichtbar“), @TM-ERG-1 (Tom sieht keine Folgen-Hinweise).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { hinweis, SPIEL } from './folgenKit';
import type { FolgenHinweis } from '../../../core/repositories/bracketNoticesCloud';

const lage = { recht: true, online: true, accountId: 'olli' as string | null };
const read = vi.fn<(...args: unknown[]) => Promise<FolgenHinweis[] | undefined>>();
const rechtGefragt = vi.fn();
vi.mock('../../auth/hooks/useCan', () => ({ useCan: (recht: string) => { rechtGefragt(recht); return lage.recht; } }));
vi.mock('../../../hooks/useOnlineStatus', () => ({ useOnlineStatus: () => ({ isOnline: lage.online }) }));
vi.mock('../../match-engine/useMatchEngineContext', () => ({
  useMatchEngineContextOptional: () => (lage.accountId === null ? null : { accountId: lage.accountId }),
}));
vi.mock('../../../core/repositories/bracketNoticesCloud', async (original) => ({
  ...(await original<typeof import('../../../core/repositories/bracketNoticesCloud')>()),
  readBracketNotices: (...args: unknown[]) => read(...args),
}));
vi.mock('../../../lib/supabase', () => ({ supabase: {} }));
const { useFolgenHinweise, FOLGEN_POLL_MS } = await import('../useFolgenHinweise');

const offen = hinweis({ kind: 'started_follow_up', matchId: SPIEL.finale });
const erledigt = hinweis({ kind: 'released', matchId: SPIEL.platz3, resolvedAt: '2026-12-17T10:05:00Z' });

function lauf(over: Partial<typeof lage> = {}) {
  Object.assign(lage, { recht: true, online: true, accountId: 'olli' }, over);
  read.mockReset();
  read.mockResolvedValue([offen, erledigt]);
  return renderHook(() => useFolgenHinweise('folgen-cup'));
}

describe('useFolgenHinweise: wer liest, wann (Review H5)', () => {
  beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }); });
  afterEach(() => { vi.useRealTimers(); });

  it('@TM-075 Turnierleitung (manageLifecycle), Cloud, mit Netz: liest beim Öffnen, trennt offene und erledigte', async () => {
    const { result } = lauf();
    await waitFor(() => expect(result.current.offen).toEqual([offen]));
    expect(result.current.erledigt).toEqual([erledigt]);
    expect(rechtGefragt).toHaveBeenCalledWith('manageLifecycle');
    expect(read).toHaveBeenCalledWith({}, 'folgen-cup');
  });

  it('@TM-183 offene Zeilen unbekannter Art kommen als Zahl mit, die bekannten bleiben', async () => {
    const { result } = lauf();
    read.mockResolvedValue(Object.assign([offen], { unbekanntOffen: 2 }));
    await act(async () => { await result.current.refresh(); });
    await waitFor(() => expect(result.current.unbekanntOffen).toBe(2));
    expect(result.current.offen).toEqual([offen]);
  });

  it('alle 15 Sekunden bei sichtbarem Fenster wird neu gelesen', async () => {
    lauf();
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    await act(async () => { await vi.advanceTimersByTimeAsync(FOLGEN_POLL_MS); });
    expect(read.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('N3: bei verdecktem Fenster ruht die Abfrage im 15-Sekunden-Takt', async () => {
    lauf();
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    const spy = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await act(async () => { await vi.advanceTimersByTimeAsync(FOLGEN_POLL_MS * 3); });
    expect(read).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it('N3: Wechsel des Turniers – die späte Antwort des alten Turniers überschreibt den Stand nicht', async () => {
    Object.assign(lage, { recht: true, online: true, accountId: 'olli' });
    read.mockReset();
    let alteAntwort: (v: FolgenHinweis[]) => void = () => undefined;
    read.mockImplementationOnce(() => new Promise<FolgenHinweis[]>((res) => { alteAntwort = res; }));
    read.mockResolvedValue([erledigt]);
    const { result, rerender } = renderHook(({ id }) => useFolgenHinweise(id), { initialProps: { id: 'a' } });
    rerender({ id: 'b' });
    await waitFor(() => expect(result.current.erledigt).toEqual([erledigt]));
    await act(async () => { alteAntwort([offen]); });
    expect(result.current.offen).toEqual([]);
  });

  it('N11: entfällt das Recht, während eine Abfrage läuft, wird deren späte Antwort verworfen', async () => {
    Object.assign(lage, { recht: true, online: true, accountId: 'olli' });
    read.mockReset();
    let spaet: (v: FolgenHinweis[]) => void = () => undefined;
    read.mockImplementationOnce(() => new Promise<FolgenHinweis[]>((res) => { spaet = res; }));
    const { result, rerender } = renderHook(() => useFolgenHinweise('folgen-cup'));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    lage.recht = false;
    rerender();
    await act(async () => { spaet([offen]); });
    expect(result.current.offen).toEqual([]);
  });

  it('N10: mit aktiv=false (Abschluss bei geschlossenem Dialog) wird nicht abgefragt', async () => {
    Object.assign(lage, { recht: true, online: true, accountId: 'olli' });
    read.mockReset();
    read.mockResolvedValue([offen]);
    const { result, rerender } = renderHook(({ aktiv }) => useFolgenHinweise('folgen-cup', { aktiv }), { initialProps: { aktiv: false } });
    await act(async () => { await vi.advanceTimersByTimeAsync(FOLGEN_POLL_MS * 2); });
    expect(read).not.toHaveBeenCalled();
    rerender({ aktiv: true });
    await waitFor(() => expect(result.current.offen).toEqual([offen]));
  });

  it('verwerfe nimmt einen Hinweis aus dem Stand', async () => {
    const { result } = lauf();
    await waitFor(() => expect(result.current.offen).toHaveLength(1));
    act(() => { result.current.verwerfe(offen.id); });
    expect(result.current.offen).toEqual([]);
  });

  it('beim Sichtbarwerden des Fensters (visibilitychange) wird neu gelesen', async () => {
    lauf();
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  });

  it('nach einer eigenen Aktion (refresh) wird sofort neu gelesen', async () => {
    const { result } = lauf();
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    read.mockResolvedValue([{ ...offen, resolvedAt: '2026-12-17T10:09:00Z' }, erledigt]);
    await act(async () => { await result.current.refresh(); });
    expect(result.current.offen).toEqual([]);
  });

  it('zweites Gerät: hat Maria den Hinweis erledigt, verschwindet er beim nächsten Lesen ohne Fehler', async () => {
    const { result } = lauf();
    await waitFor(() => expect(result.current.offen).toHaveLength(1));
    read.mockResolvedValue([{ ...offen, resolvedAt: '2026-12-17T10:09:00Z' }, erledigt]);
    await act(async () => { await vi.advanceTimersByTimeAsync(FOLGEN_POLL_MS); });
    await waitFor(() => expect(result.current.offen).toEqual([]));
  });

  it('Lesefehler/kein Recht (undefined) behält den letzten Stand', async () => {
    const { result } = lauf();
    await waitFor(() => expect(result.current.offen).toHaveLength(1));
    read.mockResolvedValue(undefined);
    await act(async () => { await result.current.refresh(); });
    expect(result.current.offen).toEqual([offen]);
  });

  it.each([
    ['@TM-ERG-1 Tom (Helfer, kein manageLifecycle)', { recht: false }],
    ['Gast-Turnier', { accountId: 'guest' }],
    ['ohne Netz', { online: false }],
  ])('Gegenbeispiel %s: keine Abfrage, keine Hinweise', async (_name, over) => {
    const { result } = lauf(over);
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect(read).not.toHaveBeenCalled();
    expect(result.current.offen).toEqual([]);
  });
});
