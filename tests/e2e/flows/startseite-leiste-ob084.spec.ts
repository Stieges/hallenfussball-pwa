/**
 * E2E (offline, Gast): @OB-084 – die untere Leiste der Startseite ist deckend und lesbar, hell und dunkel.
 */
import { test, expect } from '../helpers/test-fixtures';
import { kontrastVon } from '../helpers/kontrast';
// @ts-expect-error – .mjs ohne Typen; derselbe Lader wie bei `npm run visual:metrics --saat`
import { installiereSaat, leseSaat } from '../../../scripts/visual-metrics/saat/lader.mjs';

for (const darstellung of ['light', 'dark'] as const) {
  test(`@OB-084 Startseite am Handy (${darstellung}): die untere Leiste ist deckend und lesbar`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: darstellung, reducedMotion: 'reduce' });
    await installiereSaat(page.context(), leseSaat('hallencup-messlauf'));
    await page.goto('/#/');
    const leiste = page.getByTestId('dashboard-bottom-nav');
    await expect(leiste).toBeVisible();

    // deckend: eine Farbe ohne Durchsicht („rgb(…)“, nie „rgba(…, 0.05)“)
    await expect(leiste).toHaveCSS('background-color', /^rgb\(/);

    for (const reiter of ['turniere', 'archiv', 'papierkorb']) {
      const taste = page.getByTestId(`nav-tab-${reiter}`);
      expect(await kontrastVon(taste.locator('span').last()), `Beschriftung ${reiter}`).toBeGreaterThanOrEqual(4.5);
      // das Symbol trägt die Farbe der Taste (aktiv auf seiner Pille, sonst direkt auf der Leiste)
      expect(await kontrastVon(taste.locator('div').first()), `Symbol ${reiter}`).toBeGreaterThanOrEqual(3);
    }

    // nicht nur Farbe: der Strich oben ist nur beim aktiven Reiter sichtbar
    await expect(page.getByTestId('nav-tab-turniere')).not.toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
    await expect(page.getByTestId('nav-tab-archiv')).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
  });
}
