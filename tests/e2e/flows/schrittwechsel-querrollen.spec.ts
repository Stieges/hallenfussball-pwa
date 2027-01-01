/**
 * Beim Wechsel der Assistenten-Schritte rollt die Seite in keinem Bild quer (@OB-021, Befund
 * C-ASSISTENT-SCHRITTWECHSEL-QUERROLLEN). Die Einblendung bleibt dabei sichtbar; bei „Bewegung reduzieren“
 * bewegt sich nichts. Gemessen wird in jedem Bild (requestAnimationFrame), nicht erst nach der Einblendung.
 */
import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

interface Messung {
  /** größter Überstand in Bildpunkten über alle Bilder */
  quer: number;
  /** Bilder, in denen der Schritt verschoben war, je Richtung */
  verschoben: { left: number; right: number };
  /** Bilder, in denen die Vorschau noch verschoben war */
  vorschauVerschoben: number;
}

type Fenster = Window & { __messung: Messung; __vorschauSofort?: boolean };

/** Läuft vor dem App-Code: misst jedes Bild; klickt auf Wunsch „Vorschau anzeigen“, sobald die Taste da ist. */
function messeJedesBild(): void {
  const fenster = window as unknown as Fenster;
  fenster.__messung = { quer: 0, verschoben: { left: 0, right: 0 }, vorschauVerschoben: 0 };
  const bild = (): void => {
    const { scrollWidth, clientWidth } = document.documentElement;
    const messung = fenster.__messung;
    messung.quer = Math.max(messung.quer, scrollWidth - clientWidth);
    const schritt = document.querySelector('.step-content');
    const richtung = schritt?.getAttribute('data-slide');
    if (schritt && (richtung === 'left' || richtung === 'right') && getComputedStyle(schritt).transform !== 'none') {
      messung.verschoben[richtung] += 1;
      if (document.querySelector('[data-testid="preview-publish"]')) { messung.vorschauVerschoben += 1; }
    }
    requestAnimationFrame(bild);
  };
  requestAnimationFrame(bild);
  new MutationObserver(() => {
    const taste = document.querySelector<HTMLElement>('[data-testid="wizard-show-preview"]');
    if (fenster.__vorschauSofort && taste) {
      fenster.__vorschauSofort = false;
      taste.click();
    }
  }).observe(document, { childList: true, subtree: true });
}

/** Wartet, bis die Einblendung vorbei ist – erst dann beginnt beim nächsten Wechsel eine neue. */
const eingeblendet = async (page: Page): Promise<void> => {
  await expect(page.locator('.step-content')).not.toHaveAttribute('data-slide', /.+/);
};

const wechsle = async (page: Page, taste: 'Weiter' | 'Zurück', schritt: number): Promise<void> => {
  await page.getByTestId('wizard-footer-bar').getByRole('button', { name: taste, exact: true }).click();
  // Schritt 1 steht ohne Parameter in der Adresse
  await expect(page).toHaveURL(new RegExp(schritt === 1 ? '/tournament/new(\\?step=1)?$' : `/tournament/new\\?step=${String(schritt)}`));
  await eingeblendet(page);
};

/** Alle Schritte vor und zurück, am Ende die Vorschau noch während der Einblendung von Schritt 6. */
async function durchDenAssistenten(page: Page): Promise<Messung> {
  await page.addInitScript(messeJedesBild);
  await page.goto('/#/tournament/new');
  await page.locator('input[placeholder*="Hallencup"]').first().fill('Hallencup Nord');
  await page.locator('input[placeholder*="Sporthalle"]').first().fill('Sporthalle Nordheim');
  await page.locator('input[type="date"]').first().fill('2030-01-05');
  await page.locator('input[type="time"]').first().fill('09:00');
  await wechsle(page, 'Weiter', 2);
  await page.getByTestId('wizard-type-classic').click();
  for (const schritt of [3, 4, 5]) { await wechsle(page, 'Weiter', schritt); }
  for (const schritt of [4, 3, 2, 1]) { await wechsle(page, 'Zurück', schritt); }
  for (const schritt of [2, 3, 4, 5]) { await wechsle(page, 'Weiter', schritt); }
  await page.getByTestId('wizard-generate-teams').click();
  await page.evaluate(() => { (window as unknown as Fenster).__vorschauSofort = true; });
  await wechsle(page, 'Weiter', 6);
  await expect(page.getByTestId('preview-publish')).toBeVisible({ timeout: 15000 });
  return page.evaluate(() => (window as unknown as Fenster).__messung);
}

for (const [breite, hoehe] of [[390, 844], [1440, 900]] as const) {
  test(`@OB-021 Schrittwechsel vor und zurück: in keinem Bild rollt die Seite quer (${String(breite)} px)`, async ({ page }) => {
    await page.setViewportSize({ width: breite, height: hoehe });

    const messung = await durchDenAssistenten(page);

    expect(messung.quer).toBeLessThanOrEqual(0);
    // Gegenbeispiel: die Einblendung gibt es weiter, in beide Richtungen und auch über der Vorschau
    expect(messung.verschoben.right).toBeGreaterThan(0);
    expect(messung.verschoben.left).toBeGreaterThan(0);
    expect(messung.vorschauVerschoben).toBeGreaterThan(0);
  });
}

test('@OB-021 „Bewegung reduzieren“: der Schrittwechsel bewegt nichts', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });

  const messung = await durchDenAssistenten(page);

  expect(messung.quer).toBeLessThanOrEqual(0);
  expect(messung.verschoben).toEqual({ left: 0, right: 0 });
});
