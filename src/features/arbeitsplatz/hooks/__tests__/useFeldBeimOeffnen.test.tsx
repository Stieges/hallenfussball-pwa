/**
 * Feld beim Öffnen (Ebene „App“), aus dem Gherkin von @AB-036 (docs/anforderungen/2026-12-03_arbeitsplatz-aufbau-und-wege.md):
 * ohne Feld in der Adresse gilt sofort das vorläufige Feld aus der lokalen Kopie; festgelegt (in die Adresse geschrieben) wird es mit dem Engine-Stand (Review PR #646 M3, O1).
 * Die Wahl selbst (reine Regel) steht in `model/__tests__/feldBeimOeffnen.test.ts`.
 */
import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useFeldBeimOeffnen, type FeldBeimOeffnenEingabe } from '../useFeldBeimOeffnen';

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

describe('@AB-036 Beim Öffnen zeigt der Arbeitsplatz das Feld, das Olli am wahrscheinlichsten meint [App]', () => {
  it('@AB-036 Zeile 1 [App] die Adresse nennt Feld 2: Feld 2 steht sofort fest, auch vor dem Engine-Stand', () => {
    const r = oeffne('/tournament/t1/turniertag?f=2', { ...zweiFelder, felderMitLaufendemSpiel: [], engineBereit: false });
    expect(r.result.current.feld).toEqual({ gewaehlt: 2, festgelegt: true });
  });

  it('@AB-036 Zeile 2 [App] Gegenprobe: keine Feld-Angabe, die lokale Kopie kennt ein laufendes Spiel auf Feld 2, die Engine fehlt noch: Feld 2 gilt sofort (vorläufig, noch nicht in der Adresse)', () => {
    const r = oeffne('/tournament/t1/turniertag', { ...zweiFelder, felderMitLaufendemSpiel: [2], engineBereit: false });
    expect(r.result.current.feld).toEqual({ gewaehlt: 2, festgelegt: false });
    expect(r.result.current.ort.search).toBe('');
  });

  it('@AB-036 Zeile 2 [App] keine Feld-Angabe, Engine meldet ein laufendes Spiel auf Feld 2: Feld 2 wird festgelegt, nicht Feld 1', () => {
    const r = oeffne('/tournament/t1/turniertag', { ...zweiFelder, felderMitLaufendemSpiel: [2], engineBereit: false });
    r.rerender({ ...zweiFelder, felderMitLaufendemSpiel: [2], engineBereit: true });
    expect(r.result.current.feld).toEqual({ gewaehlt: 2, festgelegt: true });
    expect(r.result.current.ort.search).toBe('?f=2');
  });

  it('@AB-036 Zeile 3 [App] auf beiden Feldern läuft ein Spiel, Olli hat zuletzt Feld 2 gesehen: Feld 2', () => {
    const r = oeffne('/tournament/t1/turniertag', { anzahlFelder: 2, felderMitLaufendemSpiel: [1, 2], zuletztGesehen: 2, engineBereit: true });
    expect(r.result.current.feld.gewaehlt).toBe(2);
  });

  it('@AB-036 Zeile 4 [App] keine Feld-Angabe, auf keinem Feld läuft ein Spiel, der Engine-Stand ist da: Feld 1', () => {
    const r = oeffne('/tournament/t1/turniertag', { ...zweiFelder, felderMitLaufendemSpiel: [], engineBereit: true });
    expect(r.result.current.feld).toEqual({ gewaehlt: 1, festgelegt: true });
    expect(r.result.current.ort.search).toBe('?f=1');
  });

  it('@AB-036 Zeile 4 [App] Gegenprobe zu Zeile 2: keine Feld-Angabe, auf keinem Feld läuft ein Spiel, die Engine fehlt noch: Feld 1 sofort, ohne Warten', () => {
    const r = oeffne('/tournament/t1/turniertag', { ...zweiFelder, felderMitLaufendemSpiel: [], engineBereit: false });
    expect(r.result.current.feld).toEqual({ gewaehlt: 1, festgelegt: false });
    expect(r.result.current.ort.search).toBe('');
  });

  it('Zusatz (ohne Kennung) [App] die lokale Kopie kennt das Spiel auf Feld 2 nicht, der Engine-Stand kommt später und meldet es: die Anzeige springt von Feld 1 auf Feld 2', () => {
    const r = oeffne('/tournament/t1/turniertag', { ...zweiFelder, felderMitLaufendemSpiel: [], engineBereit: false });
    expect(r.result.current.feld.gewaehlt).toBe(1);
    r.rerender({ ...zweiFelder, felderMitLaufendemSpiel: [2], engineBereit: true });
    expect(r.result.current.feld).toEqual({ gewaehlt: 2, festgelegt: true });
    expect(r.result.current.ort.search).toBe('?f=2');
  });

  it('Zusatz (ohne Kennung) [App] Olli wählt vor dem Engine-Stand selbst Feld 1: Feld 1 bleibt, der Engine-Stand überstimmt ihn nicht', () => {
    const r = oeffne('/tournament/t1/turniertag', { ...zweiFelder, felderMitLaufendemSpiel: [], engineBereit: false });
    act(() => { void r.result.current.navigate('?f=1', { replace: true }); });
    r.rerender({ ...zweiFelder, felderMitLaufendemSpiel: [2], engineBereit: true });
    expect(r.result.current.feld).toEqual({ gewaehlt: 1, festgelegt: true });
    expect(r.result.current.ort.search).toBe('?f=1');
  });

  it('Zusatz (ohne Kennung) [App] ein Turnier mit einem Feld braucht keinen Engine-Stand', () => {
    const r = oeffne('/tournament/t1/turniertag', { anzahlFelder: 1, felderMitLaufendemSpiel: [], zuletztGesehen: null, engineBereit: false });
    expect(r.result.current.feld.festgelegt).toBe(true);
  });
});
