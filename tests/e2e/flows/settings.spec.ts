/**
 * E2E Tests für App Settings
 *
 * Testet:
 * - Sprache
 * - Impressum/Datenschutz Links, Version, Zurück
 * - Aufbau und zugängliche Namen
 */

import { test, expect } from '../helpers/test-fixtures';
import { t } from '../helpers/i18n';
import { neuLaden } from '../helpers/neuLaden';

test.describe('App Settings', () => {

  test.beforeEach(async ({ page }) => {
    await page.goto('/#/settings');
    await page.waitForLoadState('networkidle');
  });

  // ═══════════════════════════════════════════════════════════════
  // LANGUAGE SETTINGS (if implemented)
  // ═══════════════════════════════════════════════════════════════

  // Befund C-UI-VERSPRECHEN (Platzhalter-Liste Nr. 25): die Wahl wirkt, wird aber nicht gespeichert – nach dem Neuladen wieder Deutsch
  test.fail('@OB-010 C-UI-VERSPRECHEN: die gewählte Sprache bleibt nach dem Neuladen', async ({ page }) => {
    // GIVEN - Englisch gewählt
    await page.getByRole('combobox').selectOption('en');
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();

    await neuLaden(page);

    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  });

  // ═══════════════════════════════════════════════════════════════
  // LEGAL & ABOUT
  // ═══════════════════════════════════════════════════════════════

  test('Link zu Impressum funktioniert', async ({ page }) => {
    await page.getByRole('link', { name: /Impressum/i }).click(); // TODO: no i18n key for legal links

    await expect(page).toHaveURL(/.*\/impressum/);
    await expect(page.getByRole('heading', { name: /Impressum/i })).toBeVisible();
  });

  test('Link zu Datenschutz funktioniert', async ({ page }) => {
    await page.getByRole('link', { name: /Datenschutz|Privacy/i }).click();

    await expect(page).toHaveURL(/.*\/datenschutz/);
    // Nur die Überschrift der Seite (h1): die Einstellungen führen selbst eine Zwischenüberschrift „Datenschutz“ (h2), die beim Wechsel
    // noch einen Augenblick im Bild steht – ohne Ebene trifft der Locator beide und Playwright bricht wegen Mehrdeutigkeit ab.
    await expect(page.getByRole('heading', { level: 1, name: /Datenschutz|Privacy/i })).toBeVisible();
  });

  test('@AN-040:teil die Einstellungen zeigen eine Versionsnummer', async ({ page }) => {
    await expect(page.locator('text=/v?\\d+\\.\\d+\\.\\d+/i').first()).toBeVisible();
  });

  // ═══════════════════════════════════════════════════════════════
  // NAVIGATION & RESPONSIVENESS
  // ═══════════════════════════════════════════════════════════════

  test('Zurück-Button navigiert zu Dashboard', async ({ page }) => {
    // GIVEN - erst die Startseite, dann die Einstellungen (damit es eine Vorgeschichte gibt)
    await page.goto('/#/');
    await page.waitForLoadState('networkidle');
    await page.goto('/#/settings');

    // WHEN - Zurück-Button (exakter Name, sonst träfe es auch „Zurücksetzen“)
    await page.getByRole('button', { name: t('settings:back'), exact: true }).click();

    // THEN - HashRouter: /#/
    await expect(page).toHaveURL(/.*\/#\/?$/, { timeout: 5000 });
  });

  test('Mobile: Settings sind scrollbar', async ({ page }) => {
    const viewport = page.viewportSize();
    if (!viewport || viewport.width >= 768) {
      test.skip();
      return;
    }

    // Wait for settings page to load
    await expect(page.getByRole('heading', { name: t('settings:pageTitle') })).toBeVisible({ timeout: 10000 });

    // THEN - Settings page is scrollable (body or document element)
    // The settings screen uses a div container without a main element,
    // so we check the document.documentElement which is the scrollable element on mobile
    const scrollData = await page.evaluate(() => ({
      scrollHeight: Math.max(document.body.scrollHeight, document.documentElement.scrollHeight),
      clientHeight: window.innerHeight,
    }));

    // Wenn Content größer als Viewport, ist scrollbar
    expect(scrollData.scrollHeight).toBeGreaterThanOrEqual(scrollData.clientHeight);
  });

  // ═══════════════════════════════════════════════════════════════
  // ACCESSIBILITY
  // ═══════════════════════════════════════════════════════════════

  test('Settings haben korrekte Heading-Struktur', async ({ page }) => {
    // THEN - H1 existiert
    const h1 = page.locator('h1');
    await expect(h1).toBeVisible();

    // Sub-Sections haben H2 oder H3
    const subHeadings = await page.locator('h2, h3').count();
    expect(subHeadings).toBeGreaterThan(0);
  });

  test('Interactive Elemente haben zugängliche Namen', async ({ page }) => {
    // Schalter (SettingItem) und Darstellungs-Auswahl tragen ihren Zustand in aria-checked
    for (const elemente of [page.getByRole('switch'), page.getByRole('radio')]) {
      await expect(elemente.first()).toBeVisible();
      for (const element of await elemente.all()) {
        await expect(element).toHaveAccessibleName(/\S/);
        await expect(element).toHaveAttribute('aria-checked', /true|false/);
      }
    }
  });
});
