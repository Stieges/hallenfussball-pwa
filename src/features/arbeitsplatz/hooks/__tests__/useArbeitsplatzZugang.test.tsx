/**
 * Zugangs-Hook der Seite „Arbeitsplatz“ (Ebene „App“), aus dem Gherkin von @AB-067 (Ü-4, zehn Beispielzeilen, Reihenfolge der Prüfung:
 * lädt, unbekannt, Rolle, Turnierzustand) und @AB-051 Zeile 1 und 2 (docs/anforderungen/2026-12-03_arbeitsplatz-aufbau-und-wege.md).
 * Echt sind `useCanState` (Rechte), das Verzeichnis der abgeschlossenen Turniere und `zugang`; ersetzt ist nur die Rolle (`useMyTournamentRole`).
 * Die Regeltests der reinen Funktion stehen in `model/__tests__/zugang.test.ts`; hier steht das Zusammenspiel (Plan R-8).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { resetClosedTournaments, setTournamentClosed } from '../../../../core/services/closedTournaments';
import { safeLocalStorage } from '../../../../core/utils/safeStorage';
import type { Tournament } from '../../../../types/tournament';
import { useArbeitsplatzZugang } from '../useArbeitsplatzZugang';

interface RollenAntwort { role: string | null; isLoading: boolean; isUnknown?: true }
const rolle = vi.hoisted((): { antwort: RollenAntwort } => ({ antwort: { role: null, isLoading: false } }));
vi.mock('../../../auth/hooks/useMyTournamentRole', () => ({ useMyTournamentRole: () => rolle.antwort }));

const ID = 't1';

/** Öffnet die Seite als `antwort` bei `status` (so steht das Turnier laut Lader, `undefined` = noch nicht geladen). */
function oeffne(antwort: RollenAntwort, status: Tournament['lifecycleStatus'] | undefined, geladen = true): ReturnType<typeof useArbeitsplatzZugang> {
  rolle.antwort = antwort;
  // So füllt `useLifecycleLock` das Verzeichnis, sobald das Turnier geladen ist
  setTournamentClosed(ID, status === 'finished' || status === 'cancelled');
  return renderHook(() => useArbeitsplatzZugang(ID, status, geladen)).result.current;
}

beforeEach(() => { safeLocalStorage.removeItem(`tournament-role:${ID}`); safeLocalStorage.removeItem(`engine-actor-role:${ID}`); });
afterEach(() => { resetClosedTournaments(); rolle.antwort = { role: null, isLoading: false }; });

describe('@AB-067 Wer die Seite öffnen darf, hängt von Rolle und Lage ab [App]', () => {
  it('@AB-067 Zeile 1 [App] Eigentümer, Turnier läuft: die Ansicht ist offen', () => {
    expect(oeffne({ role: 'owner', isLoading: false }, 'fixed').ergebnis).toBe('offen');
  });

  it('@AB-067 Zeile 1 [App] Co-Admin, Turnier läuft: die Ansicht ist offen', () => {
    expect(oeffne({ role: 'co-admin', isLoading: false }, 'fixed').ergebnis).toBe('offen');
  });

  it('@AB-067 Zeile 2 [App] Eigentümer, Turnier abgeschlossen: offen, nur lesen (auch wenn das Verzeichnis „abgeschlossen“ meldet)', () => {
    const z = oeffne({ role: 'owner', isLoading: false }, 'finished');
    expect(z).toEqual({ ergebnis: 'lesen', turnierZustand: 'abgeschlossen' });
  });

  it('@AB-067 Zeile 3 [App] Co-Admin, Turnier abgebrochen: offen, nur lesen', () => {
    const z = oeffne({ role: 'co-admin', isLoading: false }, 'cancelled');
    expect(z).toEqual({ ergebnis: 'lesen', turnierZustand: 'abgebrochen' });
  });

  it('@AB-067 Zeile 4 [App] Rolle wird noch geladen: ein Ladezustand, nie „kein Recht“', () => {
    expect(oeffne({ role: null, isLoading: true }, 'fixed').ergebnis).toBe('laedt');
    expect(oeffne({ role: null, isLoading: true }, 'finished').ergebnis).toBe('laedt');
  });

  it('@AB-067 Zeile 5 [App] Rolle unbekannt, Gerät ohne Netz, kein Gedächtnis: den Stand nur lesend zeigen', () => {
    expect(oeffne({ role: null, isLoading: false, isUnknown: true }, 'fixed').ergebnis).toBe('lesen');
  });

  it('@AB-067 Zeile 6 [App] Helfer, Turnier läuft: die heutige Ansicht öffnet statt dieser Seite', () => {
    expect(oeffne({ role: 'helper', isLoading: false }, 'fixed').ergebnis).toBe('heutige');
  });

  it('@AB-067 Zeile 7 [App] Helfer, Turnier abgeschlossen: dieselbe Seite wie bei fehlendem Recht', () => {
    expect(oeffne({ role: 'helper', isLoading: false }, 'finished').ergebnis).toBe('keinRecht');
  });

  it('@AB-067 Zeile 7 [App] Helfer, Turnier abgebrochen: dieselbe Seite wie bei fehlendem Recht', () => {
    expect(oeffne({ role: 'helper', isLoading: false }, 'cancelled').ergebnis).toBe('keinRecht');
  });

  it('@AB-067 Zeile 7 [App] Helfer, Turnier lädt noch: ein Ladezustand, keine Umleitung auf die heutige Ansicht (sonst sähe er den Namen des abgeschlossenen Turniers)', () => {
    // Das Verzeichnis „abgeschlossen“ ist vor dem Laden leer, `writeMatchData` gilt als offen, der Zustand liest „läuft“
    const z = oeffne({ role: 'helper', isLoading: false }, undefined, false);
    expect(z.ergebnis).toBe('laedt');
    expect(z.ergebnis).not.toBe('heutige');
  });

  it('@AB-067 Zeile 8 [App] befristet bis zur Betrachter-Scheibe: Betrachter, Turnier läuft: dieselbe Seite wie bei fehlendem Recht', () => {
    expect(oeffne({ role: 'viewer', isLoading: false }, 'fixed').ergebnis).toBe('keinRecht');
  });

  it('@AB-067 Zeile 9 [App] Rolle unbekannt, Schreibrecht offen gelassen, Gerät ohne Netz: nur lesend, keine Umleitung wie bei einem Helfer', () => {
    const z = oeffne({ role: null, isLoading: false, isUnknown: true }, 'fixed');
    expect(z.ergebnis).toBe('lesen');
    expect(z.ergebnis).not.toBe('heutige');
  });

  it('@AB-067 Zeile 9 [App] Rolle unbekannt, Turnier abgeschlossen: weiter nur lesend (die Frage nach der Leitung bleibt nach dem Abschluss offen)', () => {
    expect(oeffne({ role: null, isLoading: false, isUnknown: true }, 'finished').ergebnis).toBe('lesen');
  });

  it('@AB-067 Zeile 10 [App] nicht angemeldet, keine Rolle: dieselbe Seite wie bei fehlendem Recht', () => {
    expect(oeffne({ role: null, isLoading: false }, 'fixed').ergebnis).toBe('keinRecht');
    expect(oeffne({ role: null, isLoading: false }, 'finished').ergebnis).toBe('keinRecht');
  });
});

describe('@AB-051 Wo das Turnier nur zu lesen ist, bietet die Leitung keine Eintragstaste an [App]', () => {
  it('@AB-051 Zeile 1 [App] abgeschlossen: die Leitung kommt auf die Seite und die Ansicht ist nur lesend (Zustand „lesen“, nie „offen“)', () => {
    expect(oeffne({ role: 'owner', isLoading: false }, 'finished').ergebnis).toBe('lesen');
  });

  it('@AB-051 Zeile 2 [App] abgebrochen: die Leitung kommt auf die Seite und die Ansicht ist nur lesend', () => {
    expect(oeffne({ role: 'owner', isLoading: false }, 'cancelled').ergebnis).toBe('lesen');
  });
});
