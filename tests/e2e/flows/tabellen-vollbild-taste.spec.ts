/**
 * @OB-092 (Befund C-VOLLBILD-TASTE-UEBERDECKT, Bead hf-o6t): Die Taste „Vollbild“ der Gesamtplatzierung steht in der Leiste mit den
 * Reitern, überdeckt weder den Hinweis noch den Kopf der App noch eine andere Taste, wandert beim Scrollen mit, heißt nach dem
 * Tippen „Vollbild beenden“ und fehlt in „Tabelle“ und „Endstand“. Saat `nikolaus-alle-beendet` (eine Gruppe, alle Spiele entschieden,
 * Hinweis „Alle Spiele entschieden – Tabelle prüfen und abschließen“). Läuft gegen den lokalen Dev-Server, nie gegen die Produktion.
 */
import type { Locator, Page } from '@playwright/test';
import { test, expect } from '../helpers/test-fixtures';
// @ts-expect-error – .mjs ohne Typen; derselbe Lader wie bei `npm run visual:metrics --saat`
import { installiereSaat, leseSaat } from '../../../scripts/visual-metrics/saat/lader.mjs';

const ADRESSE = '/#/tournament/nikolaus-alle-beendet/standings';

const GERAETE = [
  { name: 'einem Handy mit 360×640 hoch', breite: 360, hoehe: 640 },
  { name: 'einem Handy mit 390×844 hoch', breite: 390, hoehe: 844 },
  { name: 'einem Tablet mit 768×1024', breite: 768, hoehe: 1024 },
  { name: 'einem Laptop mit 1440×900', breite: 1440, hoehe: 900 },
] as const;

interface Kasten { x: number; y: number; width: number; height: number }

const schneiden = (a: Kasten, b: Kasten): boolean =>
  a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;

async function oeffne(page: Page, breite: number, hoehe: number): Promise<void> {
  await page.setViewportSize({ width: breite, height: hoehe });
  await installiereSaat(page.context(), leseSaat('nikolaus-alle-beendet'));
  await page.goto(ADRESSE);
  await expect(page.getByTestId('group-close-suggestion')).toBeVisible({ timeout: 25000 });
}

/** Wartet, bis keine Übergänge mehr laufen (die Reiter animieren mit `transition`), danach ist die Lage stabil. */
async function ruhe(page: Page): Promise<void> {
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
}

/** Mitte der Reiter-Gruppe (der fette aktive Reiter macht die Gruppe breiter, ihre Mitte bleibt), erst gemessen, wenn sie zweimal gleich ist. */
async function reiterMitte(page: Page): Promise<number> {
  const messe = async (): Promise<number> => {
    await ruhe(page);
    const links = await reiter(page, 'Tabelle').boundingBox();
    const rechts = await reiter(page, 'Endstand').boundingBox();
    return links === null || rechts === null ? Number.NaN : (links.x + rechts.x + rechts.width) / 2;
  };
  let letzte = await messe();
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(50);
    const jetzt = await messe();
    if (Number.isFinite(jetzt) && Math.abs(jetzt - letzte) < 0.5) { return jetzt; }
    letzte = jetzt;
  }
  return letzte;
}

/** x-Lage der drei Reiter, nach Ende der Übergänge. */
async function reiterLagen(page: Page): Promise<number[]> {
  await reiterMitte(page);
  return Promise.all(['Tabelle', 'Gesamtplatzierung', 'Endstand'].map(async (n) => (await reiter(page, n).boundingBox())!.x));
}

const reiter = (page: Page, name: string): Locator => page.getByRole('button', { name, exact: true });

/** Alle sichtbaren Kästen, die die Taste nicht überdecken darf: Hinweis, Kopf der App, jede andere Taste und jeder Link. */
async function fremdeKaesten(page: Page): Promise<Array<{ was: string; kasten: Kasten }>> {
  return page.evaluate(() => {
    const kandidaten = [...document.querySelectorAll<HTMLElement>('[data-testid="group-close-suggestion"], header, [role="banner"], button, a[href], [role="button"]')];
    return kandidaten
      .filter((el) => el.getAttribute('data-testid') !== 'tabellen-vollbild')
      .map((el) => ({ was: `${el.tagName.toLowerCase()} ${el.getAttribute('data-testid') ?? (el.textContent ?? '').trim().slice(0, 30)}`, kasten: el.getBoundingClientRect().toJSON() as { x: number; y: number; width: number; height: number } }))
      .filter(({ kasten }) => kasten.width > 0 && kasten.height > 0);
  });
}

test.describe('Tabellen – Taste „Vollbild“ verdeckt nichts (@OB-092)', () => {
  test.beforeEach(({ browserName }, testInfo) => {
    test.skip(browserName !== 'chromium' || testInfo.project.name !== 'desktop', 'Größen setzt der Test selbst; ein Projekt genügt');
  });

  for (const geraet of GERAETE) {
    test(`@OB-092 Zeile „${geraet.name}“ – E2E: Taste steht in der Leiste der Reiter, überdeckt nichts, scrollt mit`, async ({ page }) => {
      await oeffne(page, geraet.breite, geraet.hoehe);
      await expect(page.getByTestId('tabellen-vollbild'), 'Aber: in „Tabelle“ keine Taste').toHaveCount(0);
      await ruhe(page);
      const mitteTabelle = await reiterMitte(page);
      await reiter(page, 'Gesamtplatzierung').click();
      await ruhe(page);
      expect(Math.abs((await reiterMitte(page)) - mitteTabelle), 'Reiter springen beim Wechsel der Ansicht').toBeLessThanOrEqual(2);
      const taste = page.getByTestId('tabellen-vollbild');
      await expect(taste).toBeVisible();
      await expect(taste).toHaveAccessibleName('Vollbild');

      // nicht schwebend: keine feste Lage
      expect(await taste.evaluate((el) => getComputedStyle(el).position)).not.toBe('fixed');

      // in der Leiste: gleiche Leiste (gemeinsamer Vorfahre mit den drei Reitern, ohne den Hinweis) und senkrecht zwischen deren Rändern
      const leiste = page.getByTestId('tabellen-reiter-leiste');
      await expect(leiste).toBeVisible();
      const kLeiste = (await leiste.boundingBox())!;
      const kTaste = (await taste.boundingBox())!;
      expect(kTaste.x).toBeGreaterThanOrEqual(kLeiste.x - 0.5);
      expect(kTaste.y).toBeGreaterThanOrEqual(kLeiste.y - 0.5);
      expect(kTaste.x + kTaste.width).toBeLessThanOrEqual(kLeiste.x + kLeiste.width + 0.5);
      expect(kTaste.y + kTaste.height).toBeLessThanOrEqual(kLeiste.y + kLeiste.height + 0.5);
      for (const name of ['Tabelle', 'Gesamtplatzierung', 'Endstand']) {
        const k = (await reiter(page, name).boundingBox())!;
        expect(k.y, `Reiter ${name} in der Leiste`).toBeGreaterThanOrEqual(kLeiste.y - 0.5);
        expect(k.y + k.height, `Reiter ${name} in der Leiste`).toBeLessThanOrEqual(kLeiste.y + kLeiste.height + 0.5);
      }
      const abstand = await taste.evaluate((el) => {
        const text = [...el.querySelectorAll('span')].find((sp) => getComputedStyle(sp).visibility !== 'hidden')!;
        const r = document.createRange();
        r.selectNodeContents(text);
        const t = r.getBoundingClientRect();
        const b = el.getBoundingClientRect();
        return { oben: t.top - b.top, unten: b.bottom - t.bottom };
      });
      expect(Math.abs(abstand.oben - abstand.unten), `Text sitzt senkrecht mittig (oben ${abstand.oben}, unten ${abstand.unten})`).toBeLessThanOrEqual(2);
      await expect(taste.locator('span').nth(1), 'andere Beschriftung unsichtbar').not.toBeVisible();
      expect(kTaste.height, 'Touch-Ziel').toBeGreaterThanOrEqual(44);

      // überdeckt weder Hinweis noch Kopf noch eine andere Taste
      for (const { was, kasten } of await fremdeKaesten(page)) {
        expect(schneiden(kTaste, kasten), `Taste überdeckt ${was}`).toBe(false);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), 'Seite läuft seitlich über').toBe(false);

      // wandert beim Scrollen mit der Leiste
      await page.evaluate(() => { document.body.style.paddingBottom = '3000px'; });
      const vorher = (await taste.boundingBox())!;
      const leisteVorher = (await leiste.boundingBox())!;
      await page.evaluate(() => { window.scrollTo(0, 120); });
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
      const nachher = (await taste.boundingBox())!;
      const leisteNachher = (await leiste.boundingBox())!;
      expect(nachher.y - vorher.y, 'Taste wandert mit').toBeLessThan(-50);
      expect(nachher.y - leisteNachher.y).toBeCloseTo(vorher.y - leisteVorher.y, 0);
      await page.evaluate(() => { window.scrollTo(0, 0); });

      // nach dem Tippen „Vollbild beenden“, an derselben Stelle
      await ruhe(page);
      const vorTippen = (await taste.boundingBox())!;
      const reiterVorher = await reiterLagen(page);
      await taste.click();
      await expect(taste).toHaveAccessibleName('Vollbild beenden');
      await ruhe(page);
      await expect(taste.locator('span').nth(0), 'andere Beschriftung unsichtbar').not.toBeVisible();
      await expect(taste.locator('span').nth(1)).toBeVisible();
      const reiterNachher = await reiterLagen(page);
      reiterNachher.forEach((x, i) => expect(Math.abs(x - reiterVorher[i]), `Reiter ${i} springt beim Tippen`).toBeLessThanOrEqual(1));
      expect(Math.abs((await taste.boundingBox())!.width - vorTippen.width), 'Taste behält ihre Breite').toBeLessThanOrEqual(1);
      const nachTippen = (await taste.boundingBox())!;
      expect(Math.abs(nachTippen.y - vorTippen.y), 'gleiche Zeile').toBeLessThan(2);
      expect(nachTippen.x + nachTippen.width, 'gleicher rechter Rand').toBeCloseTo(vorTippen.x + vorTippen.width, 0);
      for (const { was, kasten } of await fremdeKaesten(page)) {
        expect(schneiden(nachTippen, kasten), `Taste „Vollbild beenden“ überdeckt ${was}`).toBe(false);
      }

      // Aber: in „Endstand“ (und wieder in „Tabelle“) keine Taste
      await reiter(page, 'Endstand').click();
      await expect(taste, 'Aber: in „Endstand“ keine Taste').toHaveCount(0);
      await reiter(page, 'Tabelle').click();
      await expect(taste, 'Aber: in „Tabelle“ keine Taste').toHaveCount(0);
    });
  }
});
