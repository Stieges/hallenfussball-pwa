/**
 * E2E (offline, Gast): @OB-096 – die Meldung „Gespeichert“ im Assistenten hält keinen Tipp auf „Weiter“ auf,
 * liegt am Handy über keiner Taste der Fußleiste und wird Vorlesehilfen angesagt.
 * Läuft nur im Projekt `desktop` (setzt Fenster und Berührung selbst). Bilder: Ordner aus OB_BILDER.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './helpers/test-fixtures';
import { buildVisualTournament } from './visual/helpers';

const BILDER = process.env.OB_BILDER;
const START = new Date('2027-01-10T09:00:00+01:00');
const SPAETER = new Date('2027-01-10T10:00:00+01:00');

const meldung = (page: Page) => page.getByText('Gespeichert', { exact: true });
const leiste = (page: Page) => page.getByTestId('wizard-footer-bar');
const weiter = (page: Page) => leiste(page).getByRole('button', { name: 'Weiter' });
/** Schritt 1 steht ohne Parameter in der Adresse; dort gilt das Feld für den Turniernamen. */
const schritt = (page: Page, n: number) => (n === 1
  ? expect(page.locator('input[placeholder*="Hallencup"]')).toBeVisible()
  : expect(page).toHaveURL(new RegExp(`[?&]step=${String(n)}\\b`)));

async function bild(page: Page, name: string): Promise<void> {
  if (!BILDER) { return; }
  mkdirSync(BILDER, { recursive: true });
  await page.screenshot({ path: join(BILDER, `${name}.png`), animations: 'disabled' });
}

/** Neues Turnier bis Schritt 3, dann eine Änderung dort (Teams +1). */
async function bisSchritt3(page: Page): Promise<void> {
  await page.clock.install({ time: START });
  await page.goto('/#/tournament/new');
  await page.locator('input[placeholder*="Hallencup"]').fill('Probelauf Cup');
  await page.locator('input[placeholder*="Sporthalle"]').fill('Probehalle');
  await page.locator('input[type="date"]').first().fill('2027-01-16');
  await page.locator('input[type="time"]').first().fill('09:00');
  await weiter(page).click();
  await page.getByTestId('wizard-type-classic').click();
  await weiter(page).click();
  await schritt(page, 3);
  await page.getByRole('button', { name: '+', exact: true }).first().click();
}

/** Die Uhr springt vor und bleibt stehen: das Speichern nach 10 s läuft, die Meldung bleibt für die Messung stehen. */
async function meldungErscheint(page: Page): Promise<void> {
  await page.clock.pauseAt(SPAETER);
  await expect(meldung(page)).toBeVisible();
  // Die Einblendung verschiebt die Meldung um einige Pixel; gemessen wird die Endlage.
  await meldung(page).evaluate((el) => { el.getAnimations().forEach((a) => { a.finish(); }); });
}

/** Tasten der Fußleiste, deren Kasten sich mit dem der Meldung überschneidet. */
const ueberlappt = (page: Page): Promise<string[]> => meldung(page).evaluate((el) => {
  const m = el.getBoundingClientRect();
  return [...document.querySelectorAll('[data-testid="wizard-footer-bar"] button')]
    .filter((taste) => {
      const t = taste.getBoundingClientRect();
      return t.left < m.right - 0.5 && t.right > m.left + 0.5 && t.top < m.bottom - 0.5 && t.bottom > m.top + 0.5;
    })
    .map((taste) => (taste.textContent ?? '').trim());
});

/** Echter Fingertipp auf die Mitte, ohne die Wiederholungen von Playwright: trifft, was dort oben liegt. */
async function tippeWeiter(page: Page): Promise<void> {
  const k = await weiter(page).boundingBox();
  expect(k).not.toBeNull();
  await page.touchscreen.tap((k?.x ?? 0) + (k?.width ?? 0) / 2, (k?.y ?? 0) + (k?.height ?? 0) / 2);
}

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt Fenstergröße selbst');
});

for (const groesse of [{ width: 360, height: 800 }, { width: 390, height: 844 }]) {
  const masse = `${String(groesse.width)}x${String(groesse.height)}`;
  test.describe(`@OB-096 Handy ${masse}`, () => {
    test.use({ viewport: groesse, hasTouch: true, isMobile: true, colorScheme: 'light' });

    test('@OB-096 sofortiger Tipp auf „Weiter“ zeigt Schritt 4', async ({ page }) => {
      await bisSchritt3(page);
      await meldungErscheint(page);
      await bild(page, `meldung-${masse}`);
      await tippeWeiter(page);
      await schritt(page, 4);
    });

    test('@OB-096 die Meldung nimmt selbst keine Tipps an', async ({ page }) => {
      await bisSchritt3(page);
      await meldungErscheint(page);
      const faengt = await meldung(page).evaluate((el) => {
        const m = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(m.x + m.width / 2, m.y + m.height / 2));
      });
      expect(faengt).toBe(false);
    });

    test('@OB-096 die Meldung liegt in Schritt 1 bis 5 über keiner Taste der Fußleiste', async ({ page }) => {
      await bisSchritt3(page);
      await meldungErscheint(page);
      const gehe = async (n: number, taste: 'Weiter' | 'Zurück') => {
        await leiste(page).getByRole('button', { name: taste }).click();
        await schritt(page, n);
      };
      const pruefe = async (n: number) => {
        await expect(meldung(page)).toBeVisible();
        for (const ziel of ['oben', 'unten'] as const) {
          await page.evaluate((z) => { window.scrollTo({ top: z === 'oben' ? 0 : document.documentElement.scrollHeight, behavior: 'instant' }); }, ziel);
          expect(await ueberlappt(page), `Schritt ${String(n)}, ${ziel}`).toEqual([]);
        }
      };
      await pruefe(3);
      await gehe(2, 'Zurück'); await pruefe(2);
      await gehe(1, 'Zurück'); await pruefe(1);
      await gehe(2, 'Weiter'); await gehe(3, 'Weiter');
      await gehe(4, 'Weiter'); await pruefe(4);
      await gehe(5, 'Weiter'); await pruefe(5);
    });

    test('@OB-096 beim Bearbeiten eines bestehenden Turniers ist „Weiter“ frei', async ({ page, seedIndexedDB }) => {
      await page.clock.install({ time: START });
      await seedIndexedDB({ tournaments: [{ ...buildVisualTournament({ id: 'ob096', title: 'Nordstadt Hallencup', matches: [] }), status: 'draft', date: '2027-01-16' }] });
      await page.goto('/#/tournament/ob096/edit?step=1');
      await page.locator('input[placeholder*="Hallencup"]').fill('Nordstadt Hallencup 2027');
      await meldungErscheint(page);
      expect(await ueberlappt(page)).toEqual([]);
      await tippeWeiter(page);
      await schritt(page, 2);
    });

    test('@OB-096 die Meldung wird Vorlesehilfen angesagt', async ({ page }) => {
      await bisSchritt3(page);
      // Der Ansage-Bereich steht schon vor der Meldung da – nur dann wird ein später eingesetzter Text angesagt.
      const ansage = page.getByTestId('wizard-save-notice');
      await expect(ansage).toHaveAttribute('role', 'status');
      await meldungErscheint(page);
      await expect(ansage).toHaveText('Gespeichert');
    });
  });
}

for (const groesse of [{ width: 768, height: 1024 }, { width: 1024, height: 768 }]) {
  test.describe(`@OB-096 Tablet ${String(groesse.width)}x${String(groesse.height)}`, () => {
    test.use({ viewport: groesse });

    test('@OB-096 die Meldung liegt in keiner Scroll-Lage über einer Taste der Fußleiste', async ({ page }) => {
      await bisSchritt3(page);
      await meldungErscheint(page);
      for (const n of [3, 4, 5]) {
        if (n > 3) { await weiter(page).click(); }
        await schritt(page, n);
        const hoechste = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
        for (let y = 0; y <= hoechste + 8; y += 8) {
          await page.evaluate((top) => { window.scrollTo({ top, behavior: 'instant' }); }, y);
          expect(await ueberlappt(page), `Schritt ${String(n)}, Scroll ${String(y)}`).toEqual([]);
        }
      }
    });
  });
}

test.describe('@OB-096 PC 1440x900', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('@OB-096 Gegenbeispiel: am PC bleibt die Meldung unten rechts in der Ecke', async ({ page }) => {
    await bisSchritt3(page);
    await meldungErscheint(page);
    const abstand = await meldung(page).evaluate((el) => {
      const m = el.getBoundingClientRect();
      return [document.documentElement.clientWidth - m.right, window.innerHeight - m.bottom].map(Math.round);
    });
    expect(abstand).toEqual([24, 24]);
  });
});
