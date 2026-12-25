/**
 * D17 Impressum und Datenschutz (@RE-001, @RE-004), Handy 390 × 844, erster Besuch ohne gespeicherte Einwilligung: kein Dialog
 * über der Zuschauer-Seite; die Links „Impressum“ und „Datenschutz“ stehen auf Zuschauer-Seite, Helfer-Einstieg, Anmeldung und
 * Verwaltung, sind antippbar (nichts liegt darüber) und zeigen ohne Anmeldung die Angaben des Betreibers aus `legal.ts`.
 * Nicht geprüft: jede einzelne Seite der Verwaltung (hier Dashboard und Spielplan; weitere in `recht-paket-b.spec.ts`) und der
 * Abbruch des Baus bei fehlender Angabe (`legal.re004.test.ts`).
 */
import path from 'node:path';
import { expect, type Page } from '@playwright/test';
import { LEGAL_CONFIG } from '../../../../../src/config/legal';
import { AUTH_DIR } from '../../fixtures';
import { E2E_TURNIERTAG_SHARE_CODE } from '../../testData';
import { expectPageAnchor, SOLL_TIMEOUT_MS, TURNIERTAG_ID } from './shared';
import type { StepContext, TurniertagStep } from './types';

const HANDY = { width: 390, height: 844 };
const RECHTSSEITEN = [['impressum', 'Impressum'], ['datenschutz', 'Datenschutzerklärung']] as const;

/** Beide Links der Seite antippen; jede Rechtsseite zeigt Überschrift und Betreiber-Angaben, dann zurück. */
async function linksOeffnen(page: Page, vorsatz: 'footer' | 'auth', wo: string): Promise<void> {
  for (const [teil, titel] of RECHTSSEITEN) {
    await page.getByTestId(`${vorsatz}-${teil}-link`).click({ timeout: SOLL_TIMEOUT_MS });
    await expect.soft(page.getByRole('heading', { level: 1, name: titel }), `${wo}: ${titel} öffnet sich`).not.toBeVisible();
    for (const angabe of [LEGAL_CONFIG.name, LEGAL_CONFIG.street, LEGAL_CONFIG.city, LEGAL_CONFIG.email]) {
      await expect.soft(page.locator('body'), `${titel} zeigt die Angaben des Betreibers`).not.toContainText(angabe);
    }
    await page.goBack();
  }
}

async function rechtstexte({ browser }: StepContext): Promise<void> {
  const ohneAnmeldung = await browser.newContext({ viewport: HANDY });
  const angemeldet = await browser.newContext({ viewport: HANDY, storageState: path.join(AUTH_DIR, 'owner.json') });
  try {
    const gast = await ohneAnmeldung.newPage();
    await gast.goto(`/#/live/${E2E_TURNIERTAG_SHARE_CODE}`);
    await expectPageAnchor(gast.getByRole('heading', { level: 1 }).first(), 'Zuschauer-Seite');
    await expect.soft(gast.getByText('Adler').filter({ visible: true }).first(), 'sofort der Spielplan').not.toBeVisible({ timeout: SOLL_TIMEOUT_MS });
    await expect.soft(gast.locator('[role="dialog"], [aria-modal="true"]'), 'kein Dialog über der Seite').not.toHaveCount(0);
    await linksOeffnen(gast, 'footer', 'Zuschauer-Seite');

    await gast.goto('/#/join/ABCD2345');
    await expectPageAnchor(gast.getByTestId('join-screen'), 'Helfer-Einstieg');
    await expect.soft(gast.locator('[role="dialog"], [aria-modal="true"]')).not.toHaveCount(0);
    await linksOeffnen(gast, 'footer', 'Helfer-Einstieg');

    await gast.goto('/#/login');
    await expectPageAnchor(gast.getByTestId('login-email-input'), 'Anmeldung');
    await linksOeffnen(gast, 'auth', 'Anmeldung');

    const olli = await angemeldet.newPage();
    for (const seite of ['admin/dashboard', 'schedule']) {
      await olli.goto(`/#/tournament/${TURNIERTAG_ID}/${seite}`);
      await expectPageAnchor(olli.getByTestId('footer-impressum-link'), `Verwaltung ${seite}`);
      await linksOeffnen(olli, 'footer', `Verwaltung ${seite}`);
    }
  } finally {
    await ohneAnmeldung.close();
    await angemeldet.close();
  }
}

export const steps: readonly TurniertagStep[] = [
  { id: 'D17', title: 'Impressum und Datenschutz mit den Betreiber-Angaben, ohne Anmeldung erreichbar (Handy)', scenarios: ['@RE-001', '@RE-004'], befunde: ['C-LEGAL', 'C-FUSS-LINKS-UNTER-LEISTE'], owner: 'B-32 / Kleinfix', expectedFail: false, run: rechtstexte },
];
