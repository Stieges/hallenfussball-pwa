/**
 * @TM-252 ohne Konto: Scheitert schon das Schreiben des Eintrags, steht derselbe Hinweis; nur ein gelungener Eintrag räumt ihn.
 * Fachliche Ablehnungen und ein fremdes gelungenes Speichern ändern nichts daran.
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { LocalMatchStore, LocalStoreFullError } from '../../core/match/client/LocalMatchStore';
import type { EngineEvent } from '../../core/match';
import { clearSaveFailures, reportEntryFailure, reportSaveFailed, reportSaveSucceeded, useSaveFailure } from '../saveFailure';

const ctx = { matchId: '00000000-0000-4000-8000-000000000001', teamAId: 'a', teamBId: 'b' };
const eintrag = (id: string): EngineEvent => ({ id, type: 'KICKOFF', teamId: null, payload: {} } as unknown as EngineEvent);

const voll = () => vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
  throw new DOMException('voll', 'QuotaExceededError');
});

const hinweis = (turnier: string) => renderHook(() => useSaveFailure(turnier));

describe('@TM-252 Hinweis bei gescheitertem Eintrag', () => {
  afterEach(() => { vi.restoreAllMocks(); act(() => { clearSaveFailures(); }); });

  it('voller Speicher beim Eintrag: Hinweis „voll“, erst der nächste gelungene Eintrag räumt ihn', async () => {
    const store = new LocalMatchStore();
    await store.create('guest', ctx.matchId, ctx, 'T-eintrag');
    const view = hinweis('T-eintrag');

    const kaputt = voll();
    await act(async () => { await expect(store.addConfirmedLocal('guest', ctx.matchId, eintrag('e1'))).rejects.toBeInstanceOf(LocalStoreFullError); });
    expect(view.result.current).toBe('full');

    kaputt.mockRestore();
    act(() => { reportSaveSucceeded('T-eintrag', 'slots'); reportSaveSucceeded('T-eintrag', 'tournament'); });
    expect(view.result.current).toBe('full'); // ein fremdes Speichern räumt ihn nicht

    await act(async () => { await store.addConfirmedLocal('guest', ctx.matchId, eintrag('e2')); });
    expect(view.result.current).toBe('none');
  });

  it('scheitert schon das Anlegen der Kopie, meldet es die Fangstelle der Eingabe', async () => {
    const store = new LocalMatchStore();
    const view = hinweis('T-anlegen');
    voll();
    const fehler: unknown = await store.create('guest', '00000000-0000-4000-8000-000000000002', ctx, 'T-anlegen').catch((error: unknown) => error);
    expect(view.result.current).toBe('none'); // beim bloßen Öffnen erscheint nichts
    let gemeldet = false;
    act(() => { gemeldet = reportEntryFailure('T-anlegen', fehler); });
    expect(gemeldet).toBe(true);
    expect(view.result.current).toBe('full');
  });

  it('eine fachliche Ablehnung und ein Fehler im Konto sind kein Speicherfehler', async () => {
    const store = new LocalMatchStore();
    voll();
    const konto: unknown = await store.create('konto-1', ctx.matchId, ctx, 'T-konto').catch((error: unknown) => error);
    expect(reportEntryFailure('T-konto', konto)).toBe(false);
    expect(reportEntryFailure('T-konto', new Error('abgelehnt'))).toBe(false);
    expect(hinweis('T-konto').result.current).toBe('none');
  });

  it('beim Wechsel zwischen ohne Konto und mit Konto wird geräumt', () => {
    const view = hinweis('T-wechsel');
    act(() => { reportSaveFailed('T-wechsel', 'matches', new Error('x')); });
    expect(view.result.current).toBe('failed');
    act(() => { clearSaveFailures(); });
    expect(view.result.current).toBe('none');
  });
});
