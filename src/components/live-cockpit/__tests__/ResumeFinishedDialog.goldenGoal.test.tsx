/**
 * ResumeFinishedDialog – zweite Zeile nach einem Golden Goal (@SL-279, Teil B, Nachtrag H6 aus dem Review von PR #659): „Das Tor für <Team> (<Spielzeit>)
 * wird zurückgenommen.“ Ebene `[App]`. Ohne Golden Goal (Abpfiff) bleibt der Dialog unverändert. Die Zeile ist ein Zusatz ohne eigene Kennung (Daniel entscheidet beim Bild-OK).
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { ResumeFinishedDialog } from '../areas/ResumeFinishedDialog';
import type { RestGrenzen } from '../model/fortsetzen';

vi.unmock('i18next');
vi.unmock('react-i18next');
await initRealDeI18n();

const TEAMS = [{ id: 'fc-sued', name: 'FC Süd' }, { id: 'fc-nord', name: 'FC Nord' }];
const GRENZEN: RestGrenzen = { min: 130, max: 130, start: 130, ohneRegler: true };
const zeige = (grenzen: RestGrenzen) => render(
  <ResumeFinishedDialog offen spielNummer={7} grenzen={grenzen} teams={TEAMS} onFortsetzen={vi.fn()} onAbbrechen={vi.fn()} />,
);

describe('@SL-279 Dialog „Spiel fortsetzen“ nach einem Golden Goal', () => {
  it('[App] Zusatz H6 (ohne Kennung): nach einem Golden Goal nennt der Dialog das Tor, das zurückgenommen wird, mit Team und Spielzeit des Tors', () => {
    zeige({ ...GRENZEN, tor: { teamId: 'fc-nord', atMs: 770_000 } });
    expect(screen.getByTestId('resume-tor-zurueck').textContent).toBe('Das Tor für FC Nord (12:50) wird zurückgenommen.');
    expect(screen.getByTestId('resume-ohne-regler')).toBeTruthy();
  });

  it('[App] Zusatz H6 (ohne Kennung): ein Tor vor 10:00 steht in derselben Form wie im Ereignisprotokoll (mm:ss, „09:30“)', () => {
    zeige({ ...GRENZEN, tor: { teamId: 'fc-sued', atMs: 570_000 } });
    expect(screen.getByTestId('resume-tor-zurueck').textContent).toBe('Das Tor für FC Süd (09:30) wird zurückgenommen.');
  });

  it('[App] Zusatz H6 (ohne Kennung): nach einem normalen Abpfiff bleibt der Dialog unverändert, ohne zweite Zeile', () => {
    zeige(GRENZEN);
    expect(screen.queryByTestId('resume-tor-zurueck')).toBeNull();
    expect(screen.getByTestId('resume-ohne-regler')).toBeTruthy();
  });
});
