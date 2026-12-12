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
  // zweiter Durchgang: das Gerät hat „links eingeklappt“ gemerkt; der Fuß steht beim Laden schon dort, wo er danach steht (Lage und Breite)
  const seite2 = await page.context().newPage();
  await seite2.setViewportSize({ width: 1440, height: 900 });
  await seite2.addInitScript(() => { window.localStorage.setItem('hallenfussball:arbeitsplatz:seitenleisten', '{"links":false,"rechts":false}'); });
  const anhalt2 = await ladenAnhalten(seite2);
  await seite2.goto(URL_SEITE);
  await expect(seite2.getByTestId('arbeitsplatz-laedt-turnier')).toHaveAttribute('aria-busy', 'true');
  const fussVorher = await seite2.getByTestId('arbeitsplatz-fuss').boundingBox();
  await anhalt2.freigeben();
  await expect(seite2.getByTestId('scoreboard')).toBeVisible();
  await expect(seite2.getByTestId('arbeitsplatz-links')).toHaveAttribute('data-offen', 'false');
  const fussNachher = await seite2.getByTestId('arbeitsplatz-fuss').boundingBox();
  expect(fussNachher).toEqual(fussVorher);
  const spalteNachher = await seite2.getByTestId('arbeitsplatz-links').boundingBox();
  expect(spalteNachher?.width).toBeLessThan(100);
});

test('Zusatz (ohne Kennung) [E2E] zu @AB-001 und @AB-074: Laptop 1440 × 900, der Kopf aller drei Phasen steht ohne Blättern im Bild, der Fuß steht unter einer Trennlinie', async ({ page }) => {
  await oeffne(page);
  for (const phase of ['vorbereiten', 'turniertag', 'abschluss']) {
    const kopf = await page.getByTestId(`phase-${phase}`).boundingBox();
    const fuss = await page.getByTestId('arbeitsplatz-fuss').boundingBox();
    // der Kopf der Phase (erste Zeile) steht über dem Fuß; die Punkte der letzten Phase blättern in der Leiste
    expect((kopf?.y ?? 0) + 20).toBeLessThanOrEqual(fuss?.y ?? 0);
  }
  const abschluss = page.getByTestId('phase-abschluss');
  const mitte = await abschluss.evaluate((el) => { const r = el.getBoundingClientRect(); const t = document.elementFromPoint(r.x + 10, r.y + 10); return el.contains(t); });
  expect(mitte).toBe(true);
  await expect(page.getByTestId('arbeitsplatz-fuss-trenner')).toBeVisible();
});

test('Zusatz (ohne Kennung) [E2E] zu @AB-010 und @AB-074: eingeklappt, Tastaturfokus auf den Symbolen: der Fokusring wird nicht abgeschnitten', async ({ page }) => {
  await oeffne(page);
  await page.getByTestId('arbeitsplatz-links-aufklapper').click();
  await expect(page.getByTestId('arbeitsplatz-links')).toHaveAttribute('data-offen', 'false');
  const ring = 4; // 2 px Ring plus 2 px Abstand (global.css)
  for (const id of ['schmal-punkt-vorbereiten', 'schmal-recht-datenschutz']) {
    await page.getByTestId(id).focus();
    const [symbol, blaettern] = await Promise.all([page.getByTestId(id).boundingBox(), page.getByTestId('arbeitsplatz-links-blaettern').boundingBox()]);
    expect((symbol?.x ?? 0) - ring).toBeGreaterThanOrEqual(blaettern?.x ?? 0);
    expect((symbol?.x ?? 0) + (symbol?.width ?? 0) + ring).toBeLessThanOrEqual((blaettern?.x ?? 0) + (blaettern?.width ?? 0));
  }
  const erstes = await page.getByTestId('schmal-punkt-vorbereiten').boundingBox();
  const bl = await page.getByTestId('arbeitsplatz-links-blaettern').boundingBox();
  expect((erstes?.y ?? 0) - ring).toBeGreaterThanOrEqual(bl?.y ?? 0);
});

test('@AB-074 Zeile 4 [E2E] im Arbeitsplatz mit laufendem Spiel im Cockpit steht keine Fußzeile der App; nur die Links der Seitenleiste', async ({ page }) => {
  await oeffne(page);
  await expect(page.locator('footer')).toHaveCount(0);
  await expect(page.getByTestId('footer-impressum-link')).toHaveCount(0);
  await expect(page.getByTestId('arbeitsplatz-impressum-link')).toHaveCount(1);
});
