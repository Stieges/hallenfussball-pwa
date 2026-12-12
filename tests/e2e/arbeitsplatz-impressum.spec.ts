/**
 * Arbeitsplatz: Impressum und Datenschutz in der Seitenleiste (@AB-074), Laptop 1440 × 900.
 * Gemessen an der echten Seite `/#/tournament/<id>/turniertag` (lokaler Stand, Saat `arbeitsplatz-zwei-felder`, keine Produktion). Nur Profil `desktop`.
 */
import { test, expect, type Page } from '@playwright/test';
import { ladenAnhalten } from './helpers/ladenAnhalten';
// @ts-expect-error – .mjs ohne Typen; derselbe Lader wie bei `npm run visual:metrics --saat`
import { installiereSaat, leseSaat } from '../../scripts/visual-metrics/saat/lader.mjs';

const SAAT = 'arbeitsplatz-zwei-felder';
const URL_SEITE = `/#/tournament/${SAAT}/turniertag?f=1`;

test.beforeEach(async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop', 'setzt das Fenster selbst');
  await page.setViewportSize({ width: 1440, height: 900 });
});

async function oeffne(page: Page): Promise<void> {
  await installiereSaat(page.context(), leseSaat(SAAT));
  await page.goto(URL_SEITE);
  await expect(page.getByTestId('scoreboard')).toBeVisible();
}

test('@AB-074 Zeile 1 [E2E] Laptop 1440 × 900: „Impressum“ und „Datenschutz“ stehen unten in der linken Seitenleiste und öffnen mit einem Klick ihren Text', async ({ page }) => {
  await oeffne(page);
  const leiste = page.getByTestId('arbeitsplatz-links');
  // unten und ohne Blättern im Bild: im unteren Drittel des Fensters, auch wenn die Phasen länger sind als das Fenster
  const impressum = await leiste.getByTestId('arbeitsplatz-impressum-link').boundingBox();
  const datenschutz = await leiste.getByTestId('arbeitsplatz-datenschutz-link').boundingBox();
  expect(impressum?.y ?? 0).toBeGreaterThan(600);
  expect((datenschutz?.y ?? 0) + (datenschutz?.height ?? 0)).toBeLessThanOrEqual(900);
  await leiste.getByTestId('arbeitsplatz-impressum-link').click();
  await expect(page.getByTestId('impressum-angaben')).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  await leiste.getByTestId('arbeitsplatz-datenschutz-link').click();
  expect(page.url()).toContain('/datenschutz');
});

test('@AB-074 Zeile 2 [E2E] Laptop 1440 × 900, linke Seitenleiste eingeklappt: beide Links bleiben unten in der schmalen Leiste und öffnen mit einem Klick ihren Text', async ({ page }) => {
  await oeffne(page);
  await page.getByTestId('arbeitsplatz-links-aufklapper').click();
  await expect(page.getByTestId('arbeitsplatz-links')).toHaveAttribute('data-offen', 'false');
  const impressum = page.getByTestId('schmal-recht-impressum');
  const datenschutz = page.getByTestId('schmal-recht-datenschutz');
  const box = await impressum.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
  const letzterPunkt = await page.getByTestId('schmal-punkt-abschluss').boundingBox();
  expect(box?.y ?? 0).toBeGreaterThan((letzterPunkt?.y ?? 0) + (letzterPunkt?.height ?? 0) - 1);
  await impressum.click();
  await expect(page.getByTestId('impressum-angaben')).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  await datenschutz.click();
  expect(page.url()).toContain('/datenschutz');
});

test('@AB-074 Zeile 3 [E2E] das Gerät lädt noch: „Impressum“ und „Datenschutz“ stehen am unteren Rand des Fensters und springen nicht, wenn der Arbeitsplatz erscheint', async ({ page }) => {
  // Reihenfolge wichtig: erst die Saat einhängen, dann das Laden anhalten, dann öffnen (sonst hielte der Helfer auch die Saat an)
  await installiereSaat(page.context(), leseSaat(SAAT));
  const anhalt = await ladenAnhalten(page);
  await page.goto(URL_SEITE);
  await expect(page.getByTestId('arbeitsplatz-laedt-turnier')).toHaveAttribute('aria-busy', 'true');
  const impressum = page.getByTestId('arbeitsplatz-impressum-link');
  await expect(impressum).toBeVisible();
  const vorher = await impressum.boundingBox();
  const datenschutzVorher = await page.getByTestId('arbeitsplatz-datenschutz-link').boundingBox();
  // am unteren Rand des Fensters (900): der untere Link endet höchstens ein paar Rahmenabstände darüber
  const unten = (datenschutzVorher?.y ?? 0) + (datenschutzVorher?.height ?? 0);
  expect(unten).toBeGreaterThan(900 - 64);
  expect(unten).toBeLessThanOrEqual(900);
  await anhalt.freigeben();
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  const nachher = await page.getByTestId('arbeitsplatz-impressum-link').boundingBox();
  const datenschutzNachher = await page.getByTestId('arbeitsplatz-datenschutz-link').boundingBox();
  expect(nachher?.y).toBe(vorher?.y);
  expect(datenschutzNachher?.y).toBe(datenschutzVorher?.y);
  expect(page.url()).toContain('/turniertag');
});

test('@AB-074 Zeile 4 [E2E] im Arbeitsplatz mit laufendem Spiel im Cockpit steht keine Fußzeile der App; nur die Links der Seitenleiste', async ({ page }) => {
  await oeffne(page);
  await expect(page.locator('footer')).toHaveCount(0);
  await expect(page.getByTestId('footer-impressum-link')).toHaveCount(0);
  await expect(page.getByTestId('arbeitsplatz-impressum-link')).toHaveCount(1);
});
