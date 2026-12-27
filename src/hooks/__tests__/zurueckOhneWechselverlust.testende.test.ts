/**
 * Plattform `2026-10-03_testabdeckung-und-szenario-tests` (CI rot nur bei echtem Fehler), Befund C-ZURUECK-ZEITGEBER-NACH-TESTENDE:
 * Die Notfrist (1000 ms) überlebt mit Absicht den Dialog (@OB-095) und kann deshalb auch eine Testdatei überleben.
 * Läuft in Node und baut die jsdom-Umgebung wie Vitest selbst auf und wieder ab: Danach gibt es `window` wirklich nicht mehr.
 * Falsche Zeitgeber, keine Wartezeit; der Fehler käme synchron aus `advanceTimersByTime`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { builtinEnvironments } from 'vitest/runtime';
import { act, createElement } from 'react';

const FRIST_MS = 1000;
// Obergrenze, keine Wartezeit: Das erste Laden von jsdom dauert auf einem belasteten Rechner länger als die üblichen 10 s.
const AUFBAU_GRENZE_MS = 60_000;

let abbauen: (() => Promise<void>) | null = null;

async function testende(): Promise<void> {
  await abbauen?.();
  abbauen = null;
}

beforeEach(async () => {
  const umgebung = await builtinEnvironments.jsdom.setup(globalThis, { jsdom: { url: 'http://localhost/#/start' } });
  abbauen = async () => {
    await umgebung.teardown(globalThis);
  };
  vi.useFakeTimers();
  vi.resetModules();
}, AUFBAU_GRENZE_MS);

afterEach(async () => {
  await testende();
  vi.useRealTimers();
});

/** Das Gerät meldet kein popstate: Nur die Notfrist räumt auf. */
function ohnePopstate(): void {
  vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
}

describe('zurueckOhneWechselverlust: Notfrist nach dem Testende', () => {
  it('ohne popstate: räumt auf, ohne nach `window` zu suchen', async () => {
    const { zurueckOhneWechselverlust } = await import('../zurueckOhneWechselverlust');
    const verlauf = window.history;
    const { pushState, replaceState } = verlauf;
    ohnePopstate();
    zurueckOhneWechselverlust(FRIST_MS);

    await testende();

    expect(() => vi.advanceTimersByTime(FRIST_MS)).not.toThrow();
    expect(verlauf.pushState).toBe(pushState);
    expect(verlauf.replaceState).toBe(replaceState);
  });

  it('mit gemerktem Seitenwechsel: trägt ihn in den Verlauf nach, in den es sich eingehängt hat (@OB-095)', async () => {
    const { zurueckOhneWechselverlust } = await import('../zurueckOhneWechselverlust');
    const verlauf = window.history;
    ohnePopstate();
    zurueckOhneWechselverlust(FRIST_MS);
    zurueckOhneWechselverlust(FRIST_MS);
    verlauf.pushState({ key: 'neu' }, '', '#/neu');
    const laenge = verlauf.length;
    window.dispatchEvent(new window.PopStateEvent('popstate', { state: { key: 'alt' } })); // nur eines von zweien kommt an

    await testende();

    expect(() => vi.advanceTimersByTime(FRIST_MS)).not.toThrow();
    expect(verlauf.length).toBe(laenge + 1);
    expect(verlauf.state).toEqual({ key: 'neu' });
  });
});

describe('useFocusTrap: Notfrist desselben back() nach dem Testende', () => {
  it('ohne popstate: meldet den Lauscher ab, ohne nach `window` zu suchen', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const { useFocusTrap } = await import('../useFocusTrap');
    const { createRoot } = await import('react-dom/client');
    function Dialog() {
      const { containerRef } = useFocusTrap({ isActive: true, onEscape: () => undefined });
      return createElement('div', { ref: containerRef });
    }
    ohnePopstate();
    const root = createRoot(document.body.appendChild(document.createElement('div')));
    act(() => root.render(createElement(Dialog)));
    act(() => root.unmount());
    vi.advanceTimersByTime(0); // der Dialog ruft back(), beide Notfristen laufen

    await testende();

    expect(() => vi.advanceTimersByTime(FRIST_MS)).not.toThrow();
  });
});
