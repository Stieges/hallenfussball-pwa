/**
 * B2b (hf-xos.14, @TM-156, @TM-077, @FU-132): die Folgen-Hinweise im Browser – über den Prüfstand tests/e2e/harness/folgenhinweise.html (echte Komponenten,
 * echte Tokens, echte Texte; nur der Zustand der Hinweise ist fest, ohne Server). Handy 360×640 und Laptop 1280×720, hell und dunkel, Stand „vorher“
 * (ohne Anzeige, Abschluss „im Spiel 16“) und „nachher“. Je Fall: Wortlaut, Tasten ≥ 44 px, keine waagrechte Rollleiste, `messeSeite`
 * (visual:metrics) ohne HART-Befund. Bilder: Ordner aus FOLGEN_BILDER (sonst Testausgabe). Läuft nur im Projekt `desktop` am Dev-Server.
 */
import { join } from 'node:path';
import { test, expect } from './helpers/test-fixtures';
import { GERAETE, hartBefunde, speichereBild } from './helpers/hallentonPruefstand';

const STAENDE = ['vorher', 'nachher'] as const;
const SZENEN = [
  { id: 'kopf', sichtbar: 'kopf-verwaltung', nachher: /Folgen-Hinweise\s*2/ },
  { id: 'warnknoepfe', sichtbar: 'kopf-verwaltung', nachher: /Folgen-Hinweise\s*2/ },
  { id: 'liste', sichtbar: 'folgenhinweise-liste', nachher: /Das Turnier lässt sich\s*erst abschließen, wenn alle Folgen-Hinweise erledigt sind/ },
  { id: 'abschluss', sichtbar: 'finish-blocked', nachher: /DJK Berg statt FC Nord im Finale/ },
] as const;

test.describe('@TM-156 @TM-077 B2b Folgen-Hinweise (Prüfstand)', () => {
  test.beforeEach(({ browserName }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt Fenstergröße selbst');
    test.skip(!!process.env.CI_E2E_USE_PREVIEW, 'Prüfstand nur am Dev-Server (im gebauten Stand nicht vorhanden)');
  });

  for (const stand of STAENDE) {
    for (const szene of SZENEN) {
      for (const g of GERAETE) {
        for (const thema of ['light', 'dark'] as const) {
          test(`${stand} ${szene.id} ${g.name}, ${thema}: Wortlaut, Tasten ≥ 44 px, kein Überlauf`, async ({ page }, testInfo) => {
            await page.setViewportSize({ width: g.width, height: g.height });
            await page.emulateMedia({ colorScheme: thema });
            await page.goto(`/tests/e2e/harness/folgenhinweise.html?szene=${szene.id}&stand=${stand}`);
            if (szene.id === 'liste' && stand === 'vorher') {
              await expect(page.getByTestId('vorher-nichts')).toBeVisible({ timeout: 15_000 });
            } else {
              await expect(page.getByTestId(szene.sichtbar)).toBeVisible({ timeout: 15_000 });
            }
            if (stand === 'nachher') {
              await expect(page.locator('body')).toContainText((szene.id === 'kopf' || szene.id === 'warnknoepfe') && g.schmal ? /2/ : szene.nachher); // Handy: im Kopf nur der Zähler (compact, wie die Klärungsliste)
              if (szene.id === 'warnknoepfe') {
                await expect(page.getByTestId('klaerung-nachbau')).toBeVisible();
                for (const knopf of ['klaerung-nachbau', 'folgenhinweise-knopf', 'klaerung-nachbau-cockpit', 'folgenhinweise-knopf-cockpit']) {
                  expect((await page.getByTestId(knopf).boundingBox())?.height ?? 0, `${knopf} ≥ 44 px`).toBeGreaterThanOrEqual(44);
                }
              }
              if (szene.id === 'kopf') {
                await expect(page.getByTestId('folgenhinweise-knopf-cockpit')).toBeVisible();
                const hoehe = (await page.getByTestId('folgenhinweise-knopf-cockpit').boundingBox())?.height ?? 0;
                expect(hoehe, 'Cockpit-Knopf ≥ 44 px').toBeGreaterThanOrEqual(44);
              }
              if (szene.id === 'liste') {
                await expect(page.getByTestId('folgenhinweis-karte-2')).toHaveAttribute('data-hervorgehoben', 'true');
                for (const taste of await page.locator('[data-testid^="folgenhinweis-belassen-"], [data-testid^="folgenhinweis-zum-spiel-"]').all()) {
                  expect((await taste.boundingBox())?.height ?? 0, 'Taste ≥ 44 px').toBeGreaterThanOrEqual(44);
                }
              }
            }
            await page.waitForTimeout(600); // Dialog fertig eingeblendet (sonst misst visual:metrics einen Kontrast mitten in der Überblendung)
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'keine waagrechte Rollleiste').toBe(true);
            expect(await hartBefunde(page, g.art), 'HART-Befunde von visual:metrics').toEqual([]);
            await speichereBild(page, join(testInfo.outputDir, 'bilder'), 'FOLGEN_BILDER', `${stand}-${szene.id}-${g.name}-${thema}`, false);
          });
        }
      }
    }
  }
});
