/**
 * Feld beim Öffnen (Ebene „App“), aus dem Gherkin von @AB-036 (docs/anforderungen/2026-12-03_arbeitsplatz-aufbau-und-wege.md):
 * ohne Feld in der Adresse wird das Feld erst gewählt, wenn der Engine-Stand des Geräts da ist; vorher gilt „lädt“ (Review PR #646 M3).
 * Die Wahl selbst (reine Regel) steht in `model/__tests__/feldBeimOeffnen.test.ts`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { FRIST_MS, useFeldBeimOeffnen, type FeldBeimOeffnenEingabe } from '../useFeldBeimOeffnen';

function umhuellung(adresse: string) {
  return function Huelle({ children }: { children: ReactNode }): ReactNode { return <MemoryRouter initialEntries={[adresse]}>{children}</MemoryRouter>; };
}

function oeffne(adresse: string, start: FeldBeimOeffnenEingabe) {
  return renderHook(
    (eingabe: FeldBeimOeffnenEingabe) => ({ feld: useFeldBeimOeffnen(eingabe), ort: useLocation(), navigate: useNavigate() }),
    { initialProps: start, wrapper: umhuellung(adresse) as never },
  );
}

const zweiFelder = { anzahlFelder: 2, zuletztGesehen: null } as const;

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('@AB-036 Beim Öffnen zeigt der Arbeitsplatz das Feld, das Olli am wahrscheinlichsten meint [App]', () => {
  it('@AB-036 Zeile 1 [App] die Adresse nennt Feld 2: Feld 2 steht sofort fest, auch vor dem Engine-Stand', () => {
    const r = oeffne('/tournament/t1/turniertag?f=2', { ...zweiFelder, felderMitLaufendemSpiel: [], engineBereit: false });
    expect(r.result.current.feld).toEqual({ gewaehlt: 2, festgelegt: true, anzeigen: true });
  });

  it('@AB-036 Zeile 2 [App] keine Feld-Angabe, der Engine-Stand ist noch nicht da: das Feld ist NICHT festgelegt, die Adresse bleibt ohne Feld', () => {
    const r = oeffne('/tournament/t1/turniertag', { ...zweiFelder, felderMitLaufendemSpiel: [], engineBereit: false });
    expect(r.result.current.feld.festgelegt).toBe(false);
    expect(r.result.current.ort.search).toBe('');
  });

  it('@AB-036 Zeile 2 [App] keine Feld-Angabe, Engine meldet nach dem ersten Rendern ein laufendes Spiel auf Feld 2: Feld 2 wird festgelegt, nicht Feld 1', () => {
    const r = oeffne('/tournament/t1/turniertag', { ...zweiFelder, felderMitLaufendemSpiel: [], engineBereit: false });
    r.rerender({ ...zweiFelder, felderMitLaufendemSpiel: [2], engineBereit: true });
    expect(r.result.current.feld).toEqual({ gewaehlt: 2, festgelegt: true, anzeigen: true });
    expect(r.result.current.ort.search).toBe('?f=2');
  });

  it('@AB-036 Zeile 4 [App] keine Feld-Angabe, auf keinem Feld läuft ein Spiel, der Engine-Stand ist da: Feld 1', () => {
    const r = oeffne('/tournament/t1/turniertag', { ...zweiFelder, felderMitLaufendemSpiel: [], engineBereit: true });
    expect(r.result.current.feld).toEqual({ gewaehlt: 1, festgelegt: true, anzeigen: true });
    expect(r.result.current.ort.search).toBe('?f=1');
  });

  it('@AB-036 Zeile 3 [App] auf beiden Feldern läuft ein Spiel, Olli hat zuletzt Feld 2 gesehen: Feld 2', () => {
    const r = oeffne('/tournament/t1/turniertag', { anzahlFelder: 2, felderMitLaufendemSpiel: [1, 2], zuletztGesehen: 2, engineBereit: true });
    expect(r.result.current.feld.gewaehlt).toBe(2);
  });

  it('@AB-036 Zeile 2 [App] Engine-Stand kommt erst nach der Frist: bis dahin nur vorläufig Feld 1 und NICHT in die Adresse geschrieben; kommt der Stand mit Feld 2, springt die Anzeige auf Feld 2', () => {
    const r = oeffne('/tournament/t1/turniertag', { ...zweiFelder, felderMitLaufendemSpiel: [], engineBereit: false });
    act(() => { vi.advanceTimersByTime(FRIST_MS + 1); });
    // vorläufig: die Seite darf zeigen, aber das Feld ist nicht festgelegt und die Adresse bleibt ohne Feld
    expect(r.result.current.feld).toEqual({ gewaehlt: 1, festgelegt: false, anzeigen: true });
    expect(r.result.current.ort.search).toBe('');
    r.rerender({ ...zweiFelder, felderMitLaufendemSpiel: [2], engineBereit: true });
    expect(r.result.current.feld).toEqual({ gewaehlt: 2, festgelegt: true, anzeigen: true });
    expect(r.result.current.ort.search).toBe('?f=2');
  });

  it('@AB-036 Zeile 2 [App] Engine-Stand kommt erst nach der Frist, Olli hat inzwischen selbst Feld 1 gewählt: Feld 1 bleibt, die Engine überstimmt ihn nicht', () => {
    const r = oeffne('/tournament/t1/turniertag', { ...zweiFelder, felderMitLaufendemSpiel: [], engineBereit: false });
    act(() => { vi.advanceTimersByTime(FRIST_MS + 1); });
    act(() => { void r.result.current.navigate('?f=1', { replace: true }); });
    r.rerender({ ...zweiFelder, felderMitLaufendemSpiel: [2], engineBereit: true });
    expect(r.result.current.feld).toEqual({ gewaehlt: 1, festgelegt: true, anzeigen: true });
    expect(r.result.current.ort.search).toBe('?f=1');
  });

  it('Zusatz (ohne Kennung) [App] vor Ablauf der Frist und ohne Engine-Stand gilt „lädt“: nichts anzeigen', () => {
    const r = oeffne('/tournament/t1/turniertag', { ...zweiFelder, felderMitLaufendemSpiel: [], engineBereit: false });
    act(() => { vi.advanceTimersByTime(FRIST_MS - 1); });
    expect(r.result.current.feld.anzeigen).toBe(false);
  });

  it('Zusatz (ohne Kennung) [App] ein Turnier mit einem Feld braucht keinen Engine-Stand', () => {
    const r = oeffne('/tournament/t1/turniertag', { anzahlFelder: 1, felderMitLaufendemSpiel: [], zuletztGesehen: null, engineBereit: false });
    expect(r.result.current.feld.festgelegt).toBe(true);
  });
});
