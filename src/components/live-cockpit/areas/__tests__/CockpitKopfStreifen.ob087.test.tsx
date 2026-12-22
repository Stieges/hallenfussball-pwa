/**
 * @OB-087 Zeile 3 im echten Streifen unter der Tafel: der Tipp auf „Anmelden“ führt zur Anmeldung (Route `/login`).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { holeRueckkehr, RUECKKEHR_SCHLUESSEL } from '../../../../features/auth/utils/loginRueckkehr';
import { FalscherSpeicher } from '../../../../test/hallenton/falschesGeraet';
import { emptyOutboxStatus } from '../../../../core/match/client/outboxTypes';

vi.mock('../../../../features/collaboration', () => ({ AwaitingServerCopyLine: () => null }));
vi.mock('../../../../features/hallenton/ui/CockpitHallHinweis', () => ({ CockpitHallHinweis: () => null }));

import { CockpitKopfStreifen } from '../CockpitKopfStreifen';
import { NeuBesetztProvider } from '../../../../hooks/NeuBesetztProvider';

const speicherBinden = (): void => {
  const speicher = new FalscherSpeicher();
  vi.mocked(localStorage.getItem).mockImplementation((k: string) => speicher.getItem(k));
  vi.mocked(localStorage.setItem).mockImplementation((k: string, w: string) => speicher.setItem(k, w));
  vi.mocked(localStorage.removeItem).mockImplementation((k: string) => speicher.removeItem(k));
};
beforeEach(speicherBinden);

function zeige(authRequired: boolean, adresse = '/tournament/t1/live') {
  return render(
    <MemoryRouter initialEntries={[adresse]}>
      <Routes>
        <Route path="/login" element={<div data-testid="anmeldung" />} />
        <Route
          path="*"
          element={(
            <CockpitKopfStreifen
              tournamentId="t1" matchId="m1" feldId="field-1" zustand="laeuft" verdeckt={false} readOnly={false} fremdGesteuert={false}
              outboxStatus={{ ...emptyOutboxStatus(), authRequired }} onOutboxReload={vi.fn()} nurZusehen={null}
            />
          )}
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe('@OB-087 Zeile 3 – Cockpit: „Anmelden“ am Hinweis „Bitte neu anmelden“', () => {
  it('@OB-087 Zeile 3: der Tipp auf „Anmelden“ öffnet die Anmeldung', () => {
    zeige(true);
    fireEvent.click(screen.getByTestId('outbox-notice-login'));
    expect(screen.getByTestId('anmeldung')).toBeInTheDocument();
  });

  it('@OB-087 Zeile 3: der Tipp merkt das Cockpit dieses Felds für die Rückkehr nach der Anmeldung', () => {
    zeige(true, '/tournament/t1/live?f=2');
    fireEvent.click(screen.getByTestId('outbox-notice-login'));
    expect(holeRueckkehr()).toBe('/tournament/t1/live?f=2');
  });

  it('@OB-087 Zeile 3 Gegenbeispiel: ohne Tipp wird nichts gemerkt', () => {
    zeige(true, '/tournament/t1/live?f=2');
    expect(window.localStorage.getItem(RUECKKEHR_SCHLUESSEL)).toBeNull();
  });

  it('@OB-087 Zeile 3 Gegenbeispiel: ist die Sitzung gültig, steht weder Hinweis noch Taste da', () => {
    zeige(false);
    expect(screen.queryByTestId('outbox-notice-login')).toBeNull();
    expect(screen.queryByTestId('outbox-notice')).toBeNull();
  });
});

describe('@TM-070 Zeile 3 „auch in Toms Cockpit“ / @TM-165: Marke „neu besetzt“ im Kopfstreifen des geöffneten Spiels', () => {
  const streifen = (zustand: 'vorAnpfiff' | 'laeuft', daten: Array<{ id: string; reassignedAt?: string; matchStatus?: 'scheduled' | 'running' }> | null) => {
    const kopf = (
      <MemoryRouter>
        <CockpitKopfStreifen
          tournamentId="t1" matchId="m1" feldId="field-1" zustand={zustand} verdeckt={false} readOnly={false} fremdGesteuert={false}
          outboxStatus={emptyOutboxStatus()} onOutboxReload={vi.fn()} nurZusehen={null}
        />
      </MemoryRouter>
    );
    return render(daten === null ? kopf : <NeuBesetztProvider matches={daten}>{kopf}</NeuBesetztProvider>);
  };
  const GESETZT = '2026-11-14T14:19:00.000Z';

  it('neu besetzt und vor dem Anpfiff → Marke sichtbar', () => {
    streifen('vorAnpfiff', [{ id: 'm1', reassignedAt: GESETZT, matchStatus: 'scheduled' }]);
    expect(screen.getByTestId('cockpit-neu-besetzt')).toBeInTheDocument();
  });

  it('nach dem Anpfiff (Cockpit läuft, auch wenn der Stand vom Server noch fehlt) → keine Marke', () => {
    streifen('laeuft', [{ id: 'm1', reassignedAt: GESETZT, matchStatus: 'scheduled' }]);
    expect(screen.queryByTestId('cockpit-neu-besetzt')).toBeNull();
  });

  it('@EK-017 Gegenbeispiel: ohne reassigned_at keine Marke; ohne Anbieter nie', () => {
    streifen('vorAnpfiff', [{ id: 'm1', matchStatus: 'scheduled' }]);
    expect(screen.queryByTestId('cockpit-neu-besetzt')).toBeNull();
  });

  it('ohne Anbieter keine Marke', () => {
    streifen('vorAnpfiff', null);
    expect(screen.queryByTestId('cockpit-neu-besetzt')).toBeNull();
  });
});
