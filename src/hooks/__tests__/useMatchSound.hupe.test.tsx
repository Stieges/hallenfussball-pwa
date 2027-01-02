/**
 * @HT-033 Zeile 11 (Laptop ohne Netz: der Cockpit-Ton tönt) und @HT-030 („Anhören“ spielt den gewählten Ton).
 * Die mitgelieferte Hupe wird ganz geholt (`fetch`, aus dem Vorrat des Service Workers) und dem Audio-Element als Blob-Adresse gegeben.
 * Ein Audio-Element mit der Datei-Adresse fragt in Teilen an; der Vorrat antwortet nie in Teilen (206), Safari verlangt das teils.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMatchSound } from '../useMatchSound';
import type { MatchSoundPreset } from '../../types/tournament';

const geladen: HTMLMediaElement[] = [];
const gespielt: string[] = [];
const angelegt: string[] = [];
const freigegeben: string[] = [];
let holen: ReturnType<typeof vi.fn<(url: string, init?: RequestInit) => Promise<Response>>>;

const antwort = (ok = true): Response => ({ ok, status: ok ? 200 : 503, blob: () => Promise.resolve(new Blob(['x'])) }) as unknown as Response;

beforeEach(() => {
  geladen.length = 0; gespielt.length = 0; angelegt.length = 0; freigegeben.length = 0;
  holen = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(() => Promise.resolve(antwort()));
  vi.stubGlobal('fetch', holen);
  URL.createObjectURL = vi.fn(() => { const u = `blob:hupe-${String(angelegt.length + 1)}`; angelegt.push(u); return u; });
  URL.revokeObjectURL = vi.fn((u: string) => { freigegeben.push(u); });
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(function laden(this: HTMLMediaElement) {
    geladen.push(this);
    queueMicrotask(() => { this.dispatchEvent(new Event('canplaythrough')); });
  });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function spielen(this: HTMLMediaElement) {
    gespielt.push(this.getAttribute('src') ?? '');
    return Promise.resolve();
  });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const hook = (soundId: MatchSoundPreset = 'horn-1') =>
  renderHook(({ id }) => useMatchSound(id, 80, true, 'turnier-1'), { initialProps: { id: soundId } });

describe('@HT-033 die mitgelieferte Hupe kommt als Blob ins Audio-Element', () => {
  it.each(['horn-1', 'horn-2', 'horn-3'] as const)('%s: einmal geholt, gespielt wird die Blob-Adresse', async (id) => {
    const { result } = hook(id);
    await waitFor(() => { expect(result.current.isReady).toBe(true); });
    await act(() => result.current.play());
    expect(holen.mock.calls.map(([url]) => url)).toEqual([`/sounds/${id}.mp3`]);
    expect(gespielt).toEqual(['blob:hupe-1']);
    expect(freigegeben).toEqual([]);
  });

  it('Hupenwechsel: die alte Blob-Adresse wird freigegeben, die neue gespielt', async () => {
    const { result, rerender } = hook();
    await waitFor(() => { expect(result.current.isReady).toBe(true); });
    rerender({ id: 'horn-2' });
    await waitFor(() => { expect(result.current.isReady).toBe(true); });
    await act(() => result.current.play());
    expect(freigegeben).toEqual(['blob:hupe-1']);
    expect(gespielt).toEqual(['blob:hupe-2']);
    expect(holen).toHaveBeenCalledTimes(2);
  });

  it('beim Verlassen wird die Blob-Adresse freigegeben', async () => {
    const { result, unmount } = hook();
    await waitFor(() => { expect(result.current.isReady).toBe(true); });
    unmount();
    expect(freigegeben).toEqual(['blob:hupe-1']);
  });

  it('Wechsel, bevor die erste Hupe da ist: nur die gewählte bekommt eine Adresse, die erste Anfrage wird abgebrochen', async () => {
    let ersteDa: (r: Response) => void = () => undefined;
    holen.mockImplementationOnce(() => new Promise<Response>((r) => { ersteDa = r; }));
    const { result, rerender } = hook();
    rerender({ id: 'horn-3' });
    await waitFor(() => { expect(result.current.isReady).toBe(true); });
    await act(async () => { ersteDa(antwort()); await Promise.resolve(); });
    await act(() => result.current.play());
    expect(holen.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(angelegt).toEqual(['blob:hupe-1']);
    expect(gespielt).toEqual(['blob:hupe-1']);
    expect(geladen[geladen.length - 1].getAttribute('src')).toBe('blob:hupe-1');
  });

  it('„Anhören“, während die Hupe noch lädt, spielt sie, sobald sie da ist', async () => {
    let da: (r: Response) => void = () => undefined;
    holen.mockImplementationOnce(() => new Promise<Response>((r) => { da = r; }));
    const { result } = hook();
    let anhoeren: Promise<void> = Promise.resolve();
    act(() => { anhoeren = result.current.testPlay(); });
    // noch in der Geste angestoßen (ohne Quelle), sonst verweigert iOS das spätere Abspielen
    expect(gespielt).toEqual(['']);
    await act(async () => { da(antwort()); await anhoeren; });
    expect(gespielt).toEqual(['', 'blob:hupe-1']);
    expect(result.current.error).toBeNull();
  });

  it('Ladefehler: die vorhandene Meldung, keine Blob-Adresse, nichts wird gespielt', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    holen.mockImplementation(() => Promise.resolve(antwort(false)));
    const { result } = hook();
    await waitFor(() => { expect(result.current.error).toBe('Sound konnte nicht geladen werden'); });
    await act(() => result.current.play());
    expect(result.current.isReady).toBe(false);
    expect(angelegt).toEqual([]);
    expect(gespielt).toEqual([]);
  });
});
