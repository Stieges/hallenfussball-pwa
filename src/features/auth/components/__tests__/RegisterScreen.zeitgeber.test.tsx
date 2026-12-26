/** C-WIZARD-TIMER-NACH-UNMOUNT: Der Zeitgeber der Weiterleitung nach dem Registrieren fällt beim Verlassen der Seite weg. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({
    register: vi.fn().mockResolvedValue({ success: true, session: {} }), loginWithGoogle: vi.fn(), isGuest: false, connectionState: 'connected', reconnect: vi.fn(),
  }),
}));
vi.mock('../../../../components/ui/Toast', () => ({ useToast: () => ({ showMigrationSuccess: vi.fn() }) }));
vi.mock('../../utils/validateRegistrationCode', () => ({ validateRegistrationCode: () => Promise.resolve({ valid: true }) }));
vi.mock('../../../../hooks/useFocusTrap', () => ({ useFocusTrap: () => ({ containerRef: { current: null } }) }));

import { RegisterScreen } from '../RegisterScreen';

afterEach(() => { vi.useRealTimers(); });

describe('Registrieren: Seite während der Erfolgsmeldung verlassen', () => {
  it('kein Zeitgeber mehr offen, onSuccess bleibt aus', async () => {
    vi.useFakeTimers();
    const onSuccess = vi.fn();
    const view = render(<RegisterScreen onSuccess={onSuccess} />);
    const werte = { name: 'Olli', email: 'olli@example.org', password: 'Passwort-123', 'confirm-password': 'Passwort-123', code: 'CODE' };
    for (const [feld, wert] of Object.entries(werte)) {
      fireEvent.change(screen.getByTestId(`register-${feld}-input`), { target: { value: wert } });
    }
    await act(async () => { fireEvent.click(screen.getByTestId('register-submit-button')); });
    await act(async () => { await vi.advanceTimersByTimeAsync(100); }); // sofort und kurz Eingereihtes abarbeiten; die Weiterleitung (1,5 s) steht noch
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(onSuccess).not.toHaveBeenCalled();
  });
});
