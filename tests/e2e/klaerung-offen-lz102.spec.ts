/**
 * @LZ-102 im Browser (Prüfstand tests/e2e/harness/klaerung-offen.html): Eintrag im Abschluss antippen → Klärung mit Tasten sichtbar →
 * „Zur Tabelle“ bzw. „Erledigt“. Handy und PC, hell und dunkel: Tasten ≥ 44 px, kein Überlauf, `messeSeite` ohne HART-Befund.
 * Das Erledigen am Server samt „Eintrag fehlt danach“ belegt tests/e2e/cloud/folgenhinweise.cloud.spec.ts. Bilder: KLAERUNG_BILDER.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './helpers/test-fixtures';
import { GERAETE, hartBefunde } from './helpers/hallentonPruefstand';

test.describe('@LZ-102 „Klärung offen“ führt zur Klärung (Prüfstand)', () => {
  test.beforeEach(({ browserName }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt Fenstergröße selbst');
    test.skip(!!process.env.CI_E2E_USE_PREVIEW, 'Prüfstand nur am Dev-Server (im gebauten Stand nicht vorhanden)');
  });

  for (const g of GERAETE) {
    for (const thema of ['light', 'dark'] as const) {
      test(`${g.name}, ${thema}: Eintrag → Karte mit Tasten → Tabelle der Gruppe`, async ({ page }, testInfo) => {
        await page.setViewportSize({ width: g.width, height: g.height });
        await page.emulateMedia({ colorScheme: thema, reducedMotion: 'reduce' });
        // mitschreiben, wohin die Seite rollt: am PC ist die Gruppe auch ohne Rollen sichtbar
        await page.addInitScript(() => {
          const gerollt: (string | null)[] = [];
          const echt = Element.prototype.scrollIntoView;
          Element.prototype.scrollIntoView = function rolle(arg?: boolean | ScrollIntoViewOptions) {
            gerollt.push(this.getAttribute('data-testid'));
            echt.call(this, arg);
          };
          Object.assign(window, { gerollt });
        });
        await page.goto('/tests/e2e/harness/klaerung-offen.html');
        const eintrag = page.getByTestId('finish-open-item');
        await expect(eintrag).toContainText('Nicht übernommen: Gruppe B abschließen', { timeout: 15_000 });
        const bild = async (name: string) => {
          const ordner = process.env.KLAERUNG_BILDER;
          if (ordner) { mkdirSync(ordner, { recursive: true }); }
          await page.screenshot({ path: ordner ? join(ordner, `${name}-${g.name}-${thema}.png`) : testInfo.outputPath(`${name}.png`), animations: 'disabled' });
        };
        await bild('dialog');
        await eintrag.click();

        const karte = page.getByTestId('konflikt-karte-9');
        await expect(karte).toBeVisible();
        await expect(karte).toContainText('Inzwischen hatte sich der Stand geändert.');
        await expect(karte).toContainText('Prüfe die Tabelle und schließe die Gruppe dort bei Bedarf neu ab.');
        for (const id of ['konflikt-erledigt-9', 'konflikt-tabelle-9']) {
          await expect(page.getByTestId(id)).toBeVisible();
          expect((await page.getByTestId(id).boundingBox())?.height ?? 0, `${id} ≥ 44 px`).toBeGreaterThanOrEqual(44);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 'keine waagrechte Rollleiste').toBeLessThanOrEqual(0);
        expect(await hartBefunde(page, g.art)).toEqual([]);
        await bild('ziel');

        await page.getByTestId('konflikt-tabelle-9').click();
        await expect(page.getByTestId('group-state-B')).toBeInViewport();
        expect(await page.evaluate(() => (window as unknown as { gerollt: (string | null)[] }).gerollt)).toContain('group-state-B');
      });
    }
  }
});
