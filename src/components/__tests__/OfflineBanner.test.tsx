import { readFileSync } from 'node:fs';
/**
 * A-06h (Brief A9): Der Verbinden-Knopf im OfflineBanner stoesst zusaetzlich zur
 * Neuverbindung die Uebertragung an (resyncNow) — @FU-013/@FU-015.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import { OfflineBanner } from '../OfflineBanner';
import { cssVars } from '../../design-tokens';
import { erwarteInlineStil } from '../../test/inlineStyle';
import { ResyncNowContext } from '../../features/match-engine/resyncNowContext';

const reconnect = vi.fn();
const resyncNow = vi.fn((): Promise<void> => Promise.resolve());

vi.mock('../../hooks/useOnlineStatus', () => ({
  useOnlineStatus: () => ({ isOnline: false, wasOffline: false }),
}));

vi.mock('../../features/auth/hooks/useAuth', () => ({
  useAuth: () => ({ reconnect }),
}));

function renderWithResync(ui: ReactElement) {
  return render(<ResyncNowContext.Provider value={resyncNow}>{ui}</ResyncNowContext.Provider>);
}

describe('OfflineBanner — Verbinden-Knopf (A-06h)', () => {
  beforeEach(() => {
    reconnect.mockClear();
    resyncNow.mockClear();
  });

  it('Klick ruft reconnect UND resyncNow je 1x', () => {
    renderWithResync(<OfflineBanner />);

    fireEvent.click(screen.getByTestId('offline-banner-connect'));

    expect(reconnect).toHaveBeenCalledTimes(1);
    expect(resyncNow).toHaveBeenCalledTimes(1);
  });

  it('Gegenbeispiel: ohne Klick wird nichts angestossen', () => {
    renderWithResync(<OfflineBanner />);

    expect(reconnect).not.toHaveBeenCalled();
    expect(resyncNow).not.toHaveBeenCalled();
  });

  it('Knopf hat ein Touch-Ziel von mindestens 44px aus den Tokens', () => {
    renderWithResync(<OfflineBanner />);

    erwarteInlineStil(screen.getByTestId('offline-banner-connect'), {
      minHeight: cssVars.touchTargets.minimum,
    });
  });

  it('@OB-018 liegt unter jedem Dialog: Stapelhöhe der festen Leisten, nicht darüber', () => {
    renderWithResync(<OfflineBanner />);

    erwarteInlineStil(screen.getByTestId('offline-banner'), { zIndex: String(cssVars.zIndex.sticky) });
    expect(Number(cssVars.zIndex.sticky)).toBeLessThan(Number(cssVars.zIndex.navigation));
  });

  it('@OB-018 legt seine Höhe für die Leisten ab und nimmt sie beim Verschwinden wieder weg', () => {
    const hoehe = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(64);
    const { unmount } = renderWithResync(<OfflineBanner />);
    const wert = () => document.documentElement.style.getPropertyValue('--offline-banner-height');

    expect(wert()).toBe('64px');
    unmount();
    expect(wert()).toBe('');
    hoehe.mockRestore();
  });
});

/** Test-Kennungen dürfen sich beim Umbauen ändern: an ihnen hängt keine Gestaltungsregel. */
it('@OB-018 global.css macht keine Lage von einer Test-Kennung abhängig', () => {
  expect(readFileSync('src/styles/global.css', 'utf8')).not.toContain('[data-testid');
});
