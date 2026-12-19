/**
 * Seitenleisten-Zustand je Gerät (Ebene "Hook"), aus dem Gherkin von @AB-012 und @AB-013
 * (docs/anforderungen/2026-12-03_arbeitsplatz-aufbau-und-wege.md). Das Gerät merkt sich den Zustand im localStorage.
 */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSeitenleistenZustand } from '../useSeitenleistenZustand';

const beideOffen = { links: true, rechts: true };
const beideZu = { links: false, rechts: false };

// Das DOM-Setup ersetzt `localStorage` durch Mocks ohne Speicher; hier bekommt das "Gerät" einen echten Speicher.
let geraetespeicher = new Map<string, string>();

function neuesGeraet(): void {
  geraetespeicher = new Map<string, string>();
}

beforeEach(() => {
  neuesGeraet();
  vi.mocked(window.localStorage.getItem).mockImplementation((schluessel) => geraetespeicher.get(schluessel) ?? null);
  vi.mocked(window.localStorage.setItem).mockImplementation((schluessel, wert) => {
    geraetespeicher.set(schluessel, wert);
  });
});

describe('@AB-012 "Vollbild" merkt sich das Gerät [Hook]', () => {
  it('@AB-012 Schritt 2 [Hook] lädt Olli die Seite neu, sind beide Seitenleisten weiter eingeklappt', () => {
    const erste = renderHook(() => useSeitenleistenZustand(beideOffen));
    act(() => erste.result.current.aktion({ art: 'vollbild' }));
    expect(erste.result.current.zustand).toEqual(beideZu);
    erste.unmount();

    const nachNeuladen = renderHook(() => useSeitenleistenZustand(beideOffen));
    expect(nachNeuladen.result.current.zustand).toEqual(beideZu);
  });

  it('@AB-012 Schritt 3 [Hook] auf einem anderen Gerät (eigener Speicher) ändert sich nichts', () => {
    const olli = renderHook(() => useSeitenleistenZustand(beideOffen));
    act(() => olli.result.current.aktion({ art: 'vollbild' }));
    olli.unmount();

    // Toms Handy und Marias Laptop haben einen eigenen, leeren Gerätespeicher: dort gilt der Start nach Fenstergröße.
    neuesGeraet();
    const maria = renderHook(() => useSeitenleistenZustand(beideOffen));
    expect(maria.result.current.zustand).toEqual(beideOffen);
  });
});

describe('@AB-013 Start nach Platz, danach gilt die Wahl des Geräts [Hook]', () => {
  it('@AB-013 Schritt "klappt Olli eine auf, bleibt sie offen" [Hook] ohne Gedächtnis gilt der Start, danach die aufgeklappte Leiste auch nach dem Neuladen', () => {
    const erste = renderHook(() => useSeitenleistenZustand(beideZu));
    expect(erste.result.current.zustand).toEqual(beideZu);
    act(() => erste.result.current.aktion({ art: 'rechtsUmklappen' }));
    erste.unmount();

    const nachNeuladen = renderHook(() => useSeitenleistenZustand(beideZu));
    expect(nachNeuladen.result.current.zustand).toEqual({ links: false, rechts: true });
  });
});

describe('Festlegung ohne Kennung zu @AB-012 [Hook]', () => {
  it('Festlegung (ohne Kennung) [Hook] schlägt nur das Schreiben fehl, wirkt „Vollbild“ trotzdem für diese Sitzung', () => {
    vi.mocked(window.localStorage.setItem).mockImplementation(() => {
      throw new Error('Speicher voll');
    });
    const hook = renderHook(() => useSeitenleistenZustand(beideOffen));
    act(() => hook.result.current.aktion({ art: 'vollbild' }));
    expect(hook.result.current.zustand).toEqual(beideZu);
  });
});
