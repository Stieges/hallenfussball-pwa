/**
 * Neu laden ohne Netz geht nur im gebauten Stand: Dort hält der Service Worker die App vor (`vite preview`, CI und
 * Vor-Push-Prüfung mit `CI_E2E_USE_PREVIEW`). Der Dev-Server hat keinen Service Worker. Tests dafür erlauben ihn mit
 * `test.use({ serviceWorkers: 'allow' })` (die Vorgabe der Suite sperrt ihn).
 */
import type { Page } from '@playwright/test';
import { expect } from './test-fixtures';

export const OHNE_GEBAUTEN_STAND = !process.env.CI_E2E_USE_PREVIEW;
export const GRUND_GEBAUTER_STAND = 'Neu laden ohne Netz braucht den gebauten Stand mit Service Worker (CI, Vor-Push)';

/** Wartet, bis der Service Worker aktiv ist (Vorhalten abgeschlossen) und die Seite steuert. Erst dann Netz aus. */
export async function warteAufServiceWorker(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(async () => {
    const registrierung = await navigator.serviceWorker.getRegistration();
    return registrierung?.active?.state === 'activated' && navigator.serviceWorker.controller !== null;
  }), { timeout: 30_000 }).toBe(true);
}
