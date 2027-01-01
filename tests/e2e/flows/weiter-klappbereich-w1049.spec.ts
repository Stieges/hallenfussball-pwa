/**
 * @W1-049: Die Taste „Weiter“ springt beim Auf- und Zuklappen eines Bereichs nicht unter dem Finger weg.
 * Geprüft im Schritt „Einstellungen“ (3) mit dem Bereich „Schiedsrichter“ am PC (1280), Tablet (768) und Handy (390).
 */
import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

const GROESSEN = [[1280, 800], [768, 1024], [390, 844]] as const;

const weiterTaste = (page: Page): Locator => page.getByRole('button', { name: 'Weiter', exact: true });
const bereich = (page: Page): Locator =>
  page.getByRole('button', { name: /Schiedsrichter/ }).and(page.locator('[aria-expanded]'));

async function zuEinstellungen(page: Page): Promise<void> {
  await page.goto('/#/tournament/new');
  await page.locator('input[placeholder*="Hallencup"]').first().fill('Hallencup Nord');
  await page.locator('input[placeholder*="Sporthalle"]').first().fill('Sporthalle Nordheim');
  await page.locator('input[type="date"]').first().fill('2030-01-05');
  await page.locator('input[type="time"]').first().fill('09:00');
  for (const schritt of [2, 3]) {
    await weiterTaste(page).click();
    await expect(page).toHaveURL(new RegExp(`/tournament/new\\?step=${String(schritt)}`));
  }
  await expect(bereich(page)).toHaveAttribute('aria-expanded', 'false');
  await page.evaluate(() => document.fonts.ready);
}

/** Ans Seitenende, damit „Weiter“ am Handy nicht an der Fußkante klebt und die Höhe des Bereichs die Taste bewegt. */
const ansEnde = (page: Page): Promise<void> =>
  page.evaluate(() => { window.scrollTo(0, document.documentElement.scrollHeight); });

/** Wartet, bis die Taste über 30 Bilder hinweg an derselben Stelle steht. */
async function stehtStill(page: Page): Promise<void> {
  await weiterTaste(page).evaluate((taste) => new Promise<void>((fertig) => {
    let lage = taste.getBoundingClientRect().top;
    let ruhig = 0;
    const bild = (): void => {
      const neu = taste.getBoundingClientRect().top;
      ruhig = Math.abs(neu - lage) < 0.5 ? ruhig + 1 : 0;
      lage = neu;
      if (ruhig >= 30) { fertig(); } else { requestAnimationFrame(bild); }
    };
    requestAnimationFrame(bild);
  }));
}

/** Schaltet den Bereich um und liefert die nacheinander eingenommenen Lagen der Taste (je Bild, rund 600 ms). */
const lagenBeimUmschalten = (page: Page): Promise<number[]> =>
  weiterTaste(page).evaluate((taste) => new Promise<number[]>((fertig) => {
    const kopf = Array.from(document.querySelectorAll<HTMLElement>('[aria-expanded]'))
      .find((e) => e.querySelector('h3')?.textContent.includes('Schiedsrichter'))!;
    const lagen = [taste.getBoundingClientRect().top];
    const merke = (): void => {
      const lage = taste.getBoundingClientRect().top;
      if (Math.abs(lage - lagen[lagen.length - 1]) >= 0.5) { lagen.push(lage); }
    };
    kopf.click();
    const start = performance.now();
    const bild = (): void => {
      merke();
      if (performance.now() - start < 600) { requestAnimationFrame(bild); } else { fertig(lagen); }
    };
    requestAnimationFrame(bild);
  }));

/** Drückt „Weiter“ so lange wie ein Finger (100 ms), ohne vorher auf eine ruhige Taste zu warten. */
async function drueckeWeiter(page: Page): Promise<void> {
  await weiterTaste(page).evaluate((taste) => { taste.scrollIntoView({ block: 'nearest' }); });
  const flaeche = (await weiterTaste(page).boundingBox())!;
  await page.mouse.click(flaeche.x + flaeche.width / 2, flaeche.y + flaeche.height / 2, { delay: 100 });
}

for (const [breite, hoehe] of GROESSEN) {
  test.describe(`@W1-049 (${String(breite)} px)`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: breite, height: hoehe });
      await zuEinstellungen(page);
    });

    test('„Weiter“ rutscht nach dem Auf- und Zuklappen nicht mehr nach', async ({ page }) => {
      for (const offen of ['true', 'false']) {
        await ansEnde(page);
        await stehtStill(page);
        const lagen = await lagenBeimUmschalten(page);
        await expect(bereich(page)).toHaveAttribute('aria-expanded', offen);
        // Lage vorher und höchstens eine neue
        expect(lagen.length, `Lagen beim Umschalten (offen=${offen}): ${lagen.join(', ')}`).toBeLessThanOrEqual(2);
      }
    });

    test('Bereich aufklappen und gleich „Weiter“ drücken öffnet den nächsten Schritt', async ({ page }) => {
      await ansEnde(page);
      await stehtStill(page);
      await bereich(page).click();
      await drueckeWeiter(page);
      await expect(page).toHaveURL(/step=4/);
    });

    test('Bereich zuklappen und gleich „Weiter“ drücken öffnet den nächsten Schritt', async ({ page }) => {
      await bereich(page).click();
      await expect(bereich(page)).toHaveAttribute('aria-expanded', 'true');
      await ansEnde(page);
      await stehtStill(page);
      await bereich(page).click();
      // Kein Warten auf einen Zustand: der Abstand von 200 ms ist der geprüfte Ablauf (Mensch, der gleich weiterdrückt).
      await page.waitForTimeout(200);
      await drueckeWeiter(page);
      await expect(page).toHaveURL(/step=4/);
    });
  });
}
