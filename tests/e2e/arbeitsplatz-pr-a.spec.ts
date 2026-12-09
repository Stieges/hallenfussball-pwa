/**
 * Arbeitsplatz, erste sichtbare Scheibe (PR-A, nur ansehen): @AB-001, @AB-004, @AB-030, @AB-045, @AB-051, @AB-064, @AB-066, @AB-069, @AB-070.
 * Gemessen an der echten Seite `/#/tournament/<id>/turniertag` (lokaler Stand, Saaten `arbeitsplatz-*`, keine Produktion). Nur Profil `desktop` (setzt das Fenster selbst).
 */
import { test, expect } from '@playwright/test';
// @ts-expect-error – .mjs ohne Typen; derselbe Lader wie bei `npm run visual:metrics --saat`
import { installiereSaat, leseSaat } from '../../scripts/visual-metrics/saat/lader.mjs';

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'desktop', 'setzt das Fenster selbst');
});

async function oeffne(page: import('@playwright/test').Page, saat: string, feld: number, breite: number, hoehe: number): Promise<void> {
  await page.setViewportSize({ width: breite, height: hoehe });
  await installiereSaat(page.context(), leseSaat(saat));
  await page.goto(`/#/tournament/${saat}/turniertag?f=${String(feld)}`);
}

test('@AB-001 @AB-004 Laptop 1280 × 720: Phasenleiste links, Tafel von Feld 1 in der Mitte, Feld steht in der Adresse (@AB-030)', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 1, 1280, 720);
  await expect(page.getByTestId('phasenleiste')).toBeVisible();
  await expect(page.getByTestId('phase-punkt-turniertag-spielLeiten')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  expect(page.url()).toContain('f=1');
});

test('@AB-066 nur ansehen: außer der Taste zur heutigen Ansicht gibt es keine Eintragstaste', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 1, 1280, 720);
  await expect(page.getByTestId('arbeitsplatz-zur-heutigen-ansicht')).toBeVisible();
  await expect(page.getByTestId('arbeitsplatz-mitte').getByRole('button')).toHaveCount(1);
});

test('@AB-070 Feld 2 fertig, auf Feld 1 läuft das Finale: Satz mit Taste „Zu Feld 1“, die Taste wechselt das Feld', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-feld2-ohne-spiel', 2, 1280, 720);
  await expect(page.getByTestId('arbeitsplatz-leer-andere-laeuft')).toContainText('Feld 1');
  await page.getByTestId('arbeitsplatz-zu-feld').click();
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  expect(page.url()).toContain('f=1');
});

test('@AB-051 abgeschlossen: Hinweis über dem Stand', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-abgeschlossen', 1, 1280, 720);
  await expect(page.getByTestId('arbeitsplatz-geschlossen-hinweis')).toBeVisible();
});

test('@AB-069 iPad Pro hoch 1024 × 1366: Laptop-Aufbau', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 1, 1024, 1366);
  await expect(page.getByTestId('phasenleiste')).toBeVisible();
});

test('@AB-064 Handy hoch 390 × 844: Hinweis mit Knopf zur heutigen Ansicht desselben Felds', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 1, 390, 844);
  await page.getByTestId('arbeitsplatz-hinweis-zur-heutigen-ansicht').click();
  await expect(page).toHaveURL(/#\/tournament\/arbeitsplatz-zwei-felder\/live\?f=1/);
});

test('Netzprobe (P-1, R-1): das Öffnen und Wechseln des Felds sendet keine schreibende Anfrage', async ({ page }) => {
  const schreibend: string[] = [];
  page.on('request', (r) => { if (!['GET', 'HEAD', 'OPTIONS'].includes(r.method())) { schreibend.push(`${r.method()} ${r.url()}`); } });
  await oeffne(page, 'arbeitsplatz-feld2-ohne-spiel', 2, 1280, 720);
  await expect(page.getByTestId('arbeitsplatz-leer-andere-laeuft')).toBeVisible();
  await page.getByTestId('arbeitsplatz-zu-feld').click();
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  await page.waitForTimeout(1_500);
  expect(schreibend).toEqual([]);
});

test('Zwei-Tab (R-13): Tab 1 Arbeitsplatz, Tab 2 heutige Ansicht, beide offen: gleicher Stand, keine Konflikt-Meldung', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 1, 1280, 720);
  const zweiter = await page.context().newPage();
  await zweiter.goto('/#/tournament/arbeitsplatz-zwei-felder/live?f=1');
  await expect(zweiter.getByTestId('scoreboard')).toBeVisible();
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  // gleicher Stand in beiden Tabs (Heim 2, Gast 1)
  await expect(page.getByTestId('scoreboard-box-links')).toHaveText('2');
  await expect(zweiter.getByTestId('scoreboard-box-links')).toHaveText('2');
  await expect(page.getByTestId('scoreboard-box-rechts')).toHaveText('1');
  await expect(zweiter.getByTestId('scoreboard-box-rechts')).toHaveText('1');
  await page.waitForTimeout(1_500);
  for (const seite of [page, zweiter]) {
    await expect(seite.getByText(/zwischenzeitlich verändert/i)).toHaveCount(0);
  }
});

test.fixme('@AB-002 Zeile 5 und 6: 768 × 540 und 844 × 390 zeigen den Laptop-Aufbau mit eingeklappten Leisten (PR-B)', () => { /* folgt mit PR-B */ });
