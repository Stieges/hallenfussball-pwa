/**
 * @OB-093 (mit @OB-012, @OB-013): Ein Dialog, der direkt nach dem Schließen eines anderen aufgeht,
 * bleibt offen – auch wenn das popstate des schließenden Dialogs verspätet kommt (langsames Gerät).
 * Befund C-DIALOG-SCHLIESST-NACHFOLGER. Die Zurück-Taste schließt danach genau den neuen Dialog.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { HashRouter, Link, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useFocusTrap } from '../useFocusTrap';
import { useBackOrHome } from '../useBackOrHome';

const BASE = { marker: 'base' };
const VERZOEGERUNG_MS = 60;

function topDialogId(): string | undefined {
  const state: unknown = window.history.state;
  if (typeof state !== 'object' || state === null || !('dialogId' in state)) {
    return undefined;
  }
  const value = (state as { dialogId?: unknown }).dialogId;
  return typeof value === 'string' ? value : undefined;
}

function Trap({ testId, onClose }: { testId: string; onClose: () => void }) {
  const { containerRef } = useFocusTrap({ isActive: true, onEscape: onClose });
  return (
    <div ref={containerRef} data-testid={testId}>
      <button type="button" data-testid={`${testId}-close`} onClick={onClose}>
        Schliessen
      </button>
    </div>
  );
}

type Phase = 'a' | 'keiner' | 'b';

function Host() {
  const [phase, setPhase] = useState<Phase>('a');
  return (
    <div>
      <button type="button" data-testid="b-oeffnen" onClick={() => setPhase('b')}>
        B
      </button>
      {phase === 'a' ? <Trap key="a" testId="trap-a" onClose={() => setPhase('keiner')} /> : null}
      {phase === 'b' ? <Trap key="b" testId="trap-b" onClose={() => setPhase('keiner')} /> : null}
    </div>
  );
}

function wartenMs(ms: number): Promise<void> {
  return act(async () => {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, ms);
    });
  });
}

describe('useFocusTrap: Nachfolger-Dialog bei verspätetem popstate (@OB-093)', () => {
  beforeEach(() => {
    window.history.replaceState(BASE, '');
    const original = window.history.back.bind(window.history);
    vi.spyOn(window.history, 'back').mockImplementation(() => {
      setTimeout(() => original(), VERZOEGERUNG_MS);
    });
  });

  afterEach(async () => {
    cleanup();
    await wartenMs(VERZOEGERUNG_MS * 2);
    vi.restoreAllMocks();
  });

  it('@OB-093: B öffnet nach dem back() von A, vor dem popstate – B bleibt offen', async () => {
    render(<Host />);
    fireEvent.click(screen.getByTestId('trap-a-close'));
    await wartenMs(10); // Timer von A läuft: back() ist unterwegs
    fireEvent.click(screen.getByTestId('b-oeffnen'));
    expect(screen.getByTestId('trap-b')).toBeTruthy();

    await wartenMs(VERZOEGERUNG_MS * 3); // verspätetes popstate trifft ein

    expect(screen.getByTestId('trap-b')).toBeTruthy();
    expect(topDialogId()).toBeTypeOf('string');
  });

  it('@OB-093 @OB-013: danach schließt ein echtes Zurück genau B und führt auf den Ausgangsstand ohne Geister-Eintrag', async () => {
    render(<Host />);
    fireEvent.click(screen.getByTestId('trap-a-close'));
    await wartenMs(10);
    fireEvent.click(screen.getByTestId('b-oeffnen'));
    await wartenMs(VERZOEGERUNG_MS * 3);
    expect(screen.getByTestId('trap-b')).toBeTruthy();

    await act(async () => {
      window.history.back();
    });
    await wartenMs(VERZOEGERUNG_MS * 3);

    await waitFor(() => {
      expect(screen.queryByTestId('trap-b')).toBeNull();
    });
    expect(topDialogId()).toBeUndefined();
    expect(window.history.state).toEqual(BASE);
  });

  it('@OB-012: ohne Nachfolger schließt Zurück weiterhin den Dialog (Regression)', async () => {
    render(<Host />);
    expect(screen.getByTestId('trap-a')).toBeTruthy();
    await act(async () => {
      window.history.back();
    });
    await wartenMs(VERZOEGERUNG_MS * 3);
    await waitFor(() => {
      expect(screen.queryByTestId('trap-a')).toBeNull();
    });
    expect(window.history.state).toEqual(BASE);
  });

  it('@OB-093: B öffnet und schließt per Knopf vor dem popstate von A – kein Ersetzen des Seiten-Eintrags, kein verwaister Dialog', async () => {
    vi.mocked(window.history.back).mockImplementation(() => undefined); // Verlauf von Hand steuern
    render(<Host />);
    fireEvent.click(screen.getByTestId('trap-a-close'));
    await wartenMs(10);
    fireEvent.click(screen.getByTestId('b-oeffnen'));
    fireEvent.click(screen.getByTestId('trap-b-close'));
    await wartenMs(10);

    // Die Zurück-Schritte landen auf dem Seiten-Eintrag
    window.history.replaceState(BASE, '');
    await act(async () => {
      window.dispatchEvent(new PopStateEvent('popstate', { state: BASE }));
    });

    expect(window.history.state).toEqual(BASE);
  });

  it('@OB-093: kommt das popstate nie, räumt sich der Wartezustand nach Ablauf selbst auf', async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(window.history.back).mockImplementation(() => undefined);
      render(<Host />);
      fireEvent.click(screen.getByTestId('trap-a-close'));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1500);
      });
      // B öffnet erst jetzt; die Zurück-Taste schließt sofort B (kein verlorener Druck)
      fireEvent.click(screen.getByTestId('b-oeffnen'));
      await act(async () => {
        window.dispatchEvent(new PopStateEvent('popstate', { state: BASE }));
      });
      expect(screen.queryByTestId('trap-b')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

/** Cockpit („/live“) mit Dialog und Spielplan („/schedule“) hinter einem echten HashRouter. */
function Seiten() {
  const navigate = useNavigate();
  const backOrHome = useBackOrHome();
  const location = useLocation();
  const [, setSearchParams] = useSearchParams();
  const [dialog, setDialog] = useState<'a' | 'b' | 'keiner'>('a');
  const [neu, setNeu] = useState(false);
  return (
    <div>
      <span data-testid="adresse">{location.pathname + location.search}</span>
      <Routes>
        <Route
          path="/live"
          element={
            <div>
              <button type="button" data-testid="zum-spielplan" onClick={() => void navigate('/schedule')}>Zurück</button>
              <Link data-testid="link-spielplan" to="/schedule">Spielplan</Link>
              <button type="button" data-testid="filter" onClick={() => setSearchParams({ f: '2' }, { replace: true })}>Feld 2</button>
              <button type="button" data-testid="b-oeffnen" onClick={() => setDialog('b')}>B</button>
              {dialog === 'a' ? <Trap key="a" testId="trap-a" onClose={() => setDialog('keiner')} /> : null}
              {dialog === 'b' ? <Trap key="b" testId="trap-b" onClose={() => setDialog('keiner')} /> : null}
            </div>
          }
        />
        <Route
          path="/schedule"
          element={
            <div data-testid="spielplan">
              <button type="button" data-testid="neu-oeffnen" onClick={() => setNeu(true)}>Neu</button>
              <button type="button" data-testid="app-zurueck" onClick={backOrHome}>Zurück</button>
              {neu ? <Trap testId="trap-neu" onClose={() => setNeu(false)} /> : null}
            </div>
          }
        />
        <Route path="*" element={<div data-testid="start" />} />
      </Routes>
    </div>
  );
}

describe('useFocusTrap: Seitenwechsel, während das back() des Dialogs unterwegs ist (@OB-095)', () => {
  const adresse = () => screen.getByTestId('adresse').textContent;

  async function zurueck() {
    await act(async () => {
      window.history.back();
    });
    await wartenMs(VERZOEGERUNG_MS * 3);
  }

  /** Verlauf: Start → Cockpit (mit offenem Dialog A). */
  function renderCockpit() {
    window.history.replaceState(null, '', '#/start');
    window.history.pushState(null, '', '#/live');
    render(
      <HashRouter>
        <Seiten />
      </HashRouter>,
    );
    expect(screen.getByTestId('trap-a')).toBeTruthy();
  }

  async function schliesseA() {
    fireEvent.click(screen.getByTestId('trap-a-close'));
    await wartenMs(10); // back() ist unterwegs
  }

  async function erwarteSpielplanUndRueckweg() {
    await wartenMs(VERZOEGERUNG_MS * 4);
    expect(adresse()).toBe('/schedule');
    expect(window.location.hash).toBe('#/schedule');
    await zurueck();
    expect(adresse()).toBe('/live');
    expect(screen.queryByTestId('trap-a')).toBeNull();
    expect(screen.queryByTestId('trap-b')).toBeNull();
    await zurueck(); // kein Geister-Eintrag: schon die zweite Zurück-Taste verlässt das Cockpit
    expect(adresse()).toBe('/start');
  }

  beforeEach(() => {
    const original = window.history.back.bind(window.history);
    vi.spyOn(window.history, 'back').mockImplementation(() => {
      setTimeout(() => original(), VERZOEGERUNG_MS);
    });
  });

  afterEach(async () => {
    cleanup();
    await wartenMs(VERZOEGERUNG_MS * 2);
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '#/');
  });

  it('@OB-095 Wechsel per navigate: der Spielplan bleibt, Zurück führt ins Cockpit ohne Dialog', async () => {
    renderCockpit();
    await schliesseA();
    fireEvent.click(screen.getByTestId('zum-spielplan'));
    await erwarteSpielplanUndRueckweg();
  });

  it('@OB-095 Wechsel per Link: der Spielplan bleibt', async () => {
    renderCockpit();
    await schliesseA();
    fireEvent.click(screen.getByTestId('link-spielplan'));
    await erwarteSpielplanUndRueckweg();
  });

  it('@OB-095 Wechsel über die Adresszeile (nur Fragment): der Spielplan bleibt', async () => {
    renderCockpit();
    await schliesseA();
    await act(async () => {
      window.location.hash = '#/schedule';
    });
    await wartenMs(VERZOEGERUNG_MS * 4);
    expect(adresse()).toBe('/schedule');
  });

  it('@OB-095 zwei ausstehende back(): der Spielplan bleibt', async () => {
    renderCockpit();
    await schliesseA();
    fireEvent.click(screen.getByTestId('b-oeffnen'));
    fireEvent.click(screen.getByTestId('trap-b-close'));
    await wartenMs(10);
    expect(window.history.back).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByTestId('zum-spielplan'));
    await wartenMs(VERZOEGERUNG_MS * 4);
    expect(adresse()).toBe('/schedule');
    await zurueck();
    expect(adresse()).toBe('/live');
    expect(screen.queryByTestId('trap-b')).toBeNull();
    await zurueck();
    expect(adresse()).toBe('/start');
  });

  const idx = () => (window.history.state as { idx?: unknown }).idx;

  it('@OB-095 @OB-090: nach dem Wechsel zählt der Router weiter (idx ist eine Zahl), „Zurück“ der App führt ins Cockpit', async () => {
    renderCockpit();
    await schliesseA();
    fireEvent.click(screen.getByTestId('zum-spielplan'));
    await wartenMs(VERZOEGERUNG_MS * 4);
    expect(idx()).toBeTypeOf('number');
    await act(async () => {
      fireEvent.click(screen.getByTestId('app-zurueck'));
    });
    await wartenMs(VERZOEGERUNG_MS * 4);
    expect(adresse()).toBe('/live');
  });

  /**
   * Unverzögertes `back()` wie im Browser: Das Ziel steht schon beim Aufruf fest (die Seite hinter dem Dialog), auch wenn die
   * App direkt danach wechselt. jsdom rechnet erst beim Ausführen; deshalb werden die seither angelegten Einträge mitgezählt.
   */
  function backMitZielBeimAufruf() {
    vi.mocked(window.history.back).mockImplementation(() => {
      const laenge = window.history.length;
      setTimeout(() => window.history.go(-1 - (window.history.length - laenge)), 5);
    });
  }

  it.each([['navigate', 'zum-spielplan'], ['Link', 'link-spielplan']])(
    '@OB-095 unverzögert, %s: das Cockpit bleibt im Verlauf',
    async (_weg, taste) => {
      renderCockpit();
      backMitZielBeimAufruf();
      fireEvent.click(screen.getByTestId('trap-a-close'));
      await wartenMs(1); // back() ist gerufen, noch nicht angekommen
      fireEvent.click(screen.getByTestId(taste));
      await erwarteSpielplanUndRueckweg();
    },
  );

  it('@OB-095 unverzögert, Filter mit replace: Zurück führt zur vorigen Seite', async () => {
    renderCockpit();
    backMitZielBeimAufruf();
    fireEvent.click(screen.getByTestId('trap-a-close'));
    await wartenMs(1);
    fireEvent.click(screen.getByTestId('filter'));
    await wartenMs(VERZOEGERUNG_MS * 4);
    expect(adresse()).toBe('/live?f=2');
    await zurueck();
    expect(adresse()).toBe('/start');
  });

  it('@OB-095 Filterwechsel mit replace bleibt erhalten, Zurück führt zur vorigen Seite', async () => {
    renderCockpit();
    await schliesseA();
    fireEvent.click(screen.getByTestId('filter'));
    await wartenMs(VERZOEGERUNG_MS * 4);
    expect(adresse()).toBe('/live?f=2');
    await zurueck();
    expect(adresse()).toBe('/start');
  });

  it('@OB-095 @OB-093: ein Dialog auf der neuen Seite bleibt offen und Zurück schließt nur ihn', async () => {
    renderCockpit();
    await schliesseA();
    fireEvent.click(screen.getByTestId('zum-spielplan'));
    fireEvent.click(screen.getByTestId('neu-oeffnen')); // noch vor dem popstate
    await wartenMs(VERZOEGERUNG_MS * 4);
    expect(adresse()).toBe('/schedule');
    expect(screen.getByTestId('trap-neu')).toBeTruthy();
    await zurueck();
    expect(screen.queryByTestId('trap-neu')).toBeNull();
    expect(adresse()).toBe('/schedule');
    await zurueck();
    expect(adresse()).toBe('/live');
    await zurueck();
    expect(adresse()).toBe('/start');
  });

  it('@OB-013 Gegenprobe: ohne Seitenwechsel bleibt das Cockpit, eine Zurück-Taste führt zur vorigen Seite', async () => {
    renderCockpit();
    await schliesseA();
    await wartenMs(VERZOEGERUNG_MS * 4);
    expect(adresse()).toBe('/live');
    await zurueck();
    expect(adresse()).toBe('/start');
  });

  it('nach dem popstate hängt nichts mehr im Verlauf', async () => {
    const { pushState, replaceState } = window.history;
    renderCockpit();
    await schliesseA();
    await wartenMs(VERZOEGERUNG_MS * 4);
    expect(window.history.pushState).toBe(pushState);
    expect(window.history.replaceState).toBe(replaceState);
  });

  it('kommt das popstate nie, hängt nach Ablauf nichts mehr im Verlauf und ein späteres Zurück stellt nichts um', async () => {
    const { pushState, replaceState } = window.history;
    vi.mocked(window.history.back).mockImplementation(() => undefined);
    renderCockpit();
    await schliesseA();
    fireEvent.click(screen.getByTestId('zum-spielplan'));
    await wartenMs(1100);
    expect(window.history.pushState).toBe(pushState);
    expect(window.history.replaceState).toBe(replaceState);
    expect(adresse()).toBe('/schedule');
  });
});
