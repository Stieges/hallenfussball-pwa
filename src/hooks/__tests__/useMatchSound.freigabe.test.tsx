/**
 * @HT-063 Die Hupe am Cockpit ertönt am Spielende auch auf einem Gerät, das Ton erst nach einem Antippen erlaubt.
 * Gerät im Test wie iPhone-Safari: `play()` wird nur auf einem Audio-Element erlaubt, das einmal in einer Nutzergeste mit `play()`
 * angestoßen wurde; die Freigabe gilt für dieses eine Element. Hörbar ist, was danach läuft und nicht stumm ist.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMatchSound } from '../useMatchSound';

let inGeste = false;
const freigegeben = new WeakSet<HTMLMediaElement>();
const laufend = new Map<HTMLMediaElement, (fehler: Error) => void>();
const hoerbar: { src: string; lautstaerke: number }[] = [];
let holen: ReturnType<typeof vi.fn<() => Promise<Response>>>;

const antwort = (): Response => ({ ok: true, status: 200, blob: () => Promise.resolve(new Blob(['x'])) }) as unknown as Response;
const fehler = (name: string) => Object.assign(new Error(name), { name });

beforeEach(() => {
  inGeste = false; laufend.clear(); hoerbar.length = 0;
  holen = vi.fn(() => Promise.resolve(antwort()));
  vi.stubGlobal('fetch', holen);
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:hupe-${String(++n)}`);
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(function ruht(this: HTMLMediaElement) { return !laufend.has(this); });
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(function laden(this: HTMLMediaElement) {
    laufend.delete(this);
    queueMicrotask(() => { this.dispatchEvent(new Event('canplaythrough')); });
  });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function spielen(this: HTMLMediaElement) {
    if (inGeste) { freigegeben.add(this); }
    if (!freigegeben.has(this)) { return Promise.reject(fehler('NotAllowedError')); }
    return new Promise<void>((resolve, reject) => {
      laufend.set(this, reject);
      queueMicrotask(() => {
        const src = this.getAttribute('src');
        if (laufend.has(this) && src) {
          if (!this.muted) { hoerbar.push({ src, lautstaerke: this.volume }); }
          resolve();
        }
      });
    });
  });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function anhalten(this: HTMLMediaElement) {
    laufend.get(this)?.(fehler('AbortError'));
    laufend.delete(this);
  });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

/** Ein Antippen: alles, was synchron darin läuft, zählt als Nutzergeste. */
const tippe = (tu: () => void) => { act(() => { inGeste = true; try { tu(); } finally { inGeste = false; } }); };
const ruhe = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const cockpit = () => renderHook(() => useMatchSound('horn-2', 80, true, 'turnier-1'));
const geladen = async (h: ReturnType<typeof cockpit>) => { await waitFor(() => { expect(h.result.current.isReady).toBe(true); }); };
/** Das Spiel endet von selbst: ohne Nutzergeste. */
const spielEndet = async (h: ReturnType<typeof cockpit>) => { await act(() => h.result.current.play()); await ruhe(); };
const langsam = () => {
  let da: () => void = () => undefined;
  holen.mockImplementationOnce(() => new Promise<Response>((r) => { da = () => { r(antwort()); }; }));
  return () => act(async () => { da(); await new Promise((r) => setTimeout(r, 0)); });
};
const EINMAL = [{ src: 'blob:hupe-1', lautstaerke: 0.8 }];

describe('@HT-063 Hupe auf einem Gerät, das Ton erst nach einem Antippen erlaubt', () => {
  it('Anpfiff: nichts zu hören; am Spielende die Hupe einmal in der eingestellten Lautstärke', async () => {
    const h = cockpit();
    await geladen(h);
    tippe(() => { void h.result.current.activate(); });
    await ruhe();
    expect(hoerbar).toEqual([]);
    expect(h.result.current.isActivated).toBe(true);
    await spielEndet(h);
    expect(hoerbar).toEqual(EINMAL);
  });

  it('die Hupe lädt beim Anpfiff noch: sie tönt am Ende trotzdem, beim Anpfiff nichts', async () => {
    const da = langsam();
    const h = cockpit();
    tippe(() => { void h.result.current.activate(); });
    await da();
    await geladen(h);
    expect(hoerbar).toEqual([]);
    await spielEndet(h);
    expect(hoerbar).toEqual(EINMAL);
  });

  it.each(['click', 'touchend', 'keydown'])('nach dem Neuladen im Spiel genügt ein beliebiges Antippen (%s)', async (art) => {
    const h = cockpit();
    await geladen(h);
    tippe(() => { document.body.dispatchEvent(new Event(art, { bubbles: true })); });
    await ruhe();
    expect(hoerbar).toEqual([]);
    // an der Oberfläche ändert sich durch ein beliebiges Antippen nichts: „Ton aus“ bleibt, bis er selbst angetippt wird
    expect(h.result.current.isActivated).toBe(false);
    await spielEndet(h);
    expect(hoerbar).toEqual(EINMAL);
    tippe(() => { void h.result.current.activate(); });
    await ruhe();
    expect(h.result.current.isActivated).toBe(true);
  });

  it('eine abgelehnte Geste (Wischen) zählt nicht: das nächste Antippen gibt frei', async () => {
    const h = cockpit();
    await geladen(h);
    act(() => { document.body.dispatchEvent(new Event('touchend', { bubbles: true })); });
    await ruhe();
    expect(h.result.current.isActivated).toBe(false);
    expect(h.result.current.error).toBeNull();
    tippe(() => { document.body.click(); });
    await ruhe();
    await spielEndet(h);
    expect(hoerbar).toEqual(EINMAL);
  });

  it('„Anhören“, während die Hupe noch lädt: sie ertönt, sobald sie da ist, ohne zweites Antippen', async () => {
    const da = langsam();
    const h = cockpit();
    let anhoeren: Promise<void> = Promise.resolve();
    tippe(() => { anhoeren = h.result.current.testPlay(); });
    expect(hoerbar).toEqual([]);
    await da();
    await act(() => anhoeren);
    await ruhe();
    expect(hoerbar).toEqual(EINMAL);
    expect(h.result.current.error).toBeNull();
  });

  it('zweites Spiel auf demselben Gerät: wieder genau einmal; ein Antippen schneidet die klingende Hupe nicht ab', async () => {
    const h = cockpit();
    await geladen(h);
    tippe(() => { void h.result.current.activate(); });
    await ruhe();
    await spielEndet(h);
    tippe(() => { document.body.click(); void h.result.current.activate(); });
    await ruhe();
    expect(laufend.size).toBe(1);
    await spielEndet(h);
    expect(hoerbar).toEqual([...EINMAL, ...EINMAL]);
  });
});
