/**
 * Arbeitsplatz, erste sichtbare Scheibe (PR-A, nur ansehen): @AB-001, @AB-004, @AB-030, @AB-039, @AB-040, @AB-051, @AB-064, @AB-066, @AB-069, @AB-070.
 * Gemessen an der echten Seite `/#/tournament/<id>/turniertag` (lokaler Stand, Saaten `arbeitsplatz-*`, keine Produktion). Nur Profil `desktop` (setzt das Fenster selbst).
 */
import { test, expect } from '@playwright/test';
import { neuLaden } from './helpers/neuLaden';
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

test('@AB-001 [E2E] Laptop 1280 × 720: links die Phasenleiste, in der Mitte die Tafel von Feld 1', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 1, 1280, 720);
  await expect(page.getByTestId('phasenleiste')).toBeVisible();
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  const leiste = await page.getByTestId('phasenleiste').boundingBox();
  const tafel = await page.getByTestId('scoreboard').boundingBox();
  expect((leiste?.x ?? 0) + (leiste?.width ?? 0)).toBeLessThanOrEqual(tafel?.x ?? 0);
});

test('@AB-004 Zeile 2 [E2E] Phase „Turniertag“: „Spiel leiten“ ist die aktuelle Ansicht, alle sechs Punkte stehen da', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 1, 1280, 720);
  await expect(page.getByTestId('phase-punkt-turniertag-spielLeiten')).toHaveAttribute('aria-current', 'page');
  for (const punkt of ['spielLeiten', 'spielplanBearbeiten', 'helfer', 'bildschirme', 'hallenton', 'farbenLeibchen']) {
    await expect(page.getByTestId(`phase-punkt-turniertag-${punkt}`)).toBeVisible();
  }
});

test('@AB-030 Zeile 1 [E2E] Phase „Turniertag“: die Adresse nennt das Feld, die Auswahl steht darin', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 1, 1280, 720);
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  expect(page.url()).toContain('/turniertag');
  expect(page.url()).toContain('f=1');
});

test('@AB-030 Zeile 5 [E2E] das Feld 2: nach dem Neuladen steht wieder Feld 2 (Adresse und Stand des zweiten Felds, 1 : 0)', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 2, 1280, 720);
  await expect(page.getByTestId('scoreboard-box-links')).toHaveText('1');
  await expect(page.getByTestId('scoreboard-box-rechts')).toHaveText('0');
  await neuLaden(page);
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  expect(page.url()).toContain('f=2');
  await expect(page.getByTestId('scoreboard-box-links')).toHaveText('1');
  await expect(page.getByTestId('scoreboard-box-rechts')).toHaveText('0');
});

test('@AB-039 [E2E] oben stehen Stand und Uhr mit den Teamnamen links und rechts, darüber nichts außer dem Hinweis', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 1, 1280, 720);
  const [links, rechts, boxLinks, boxRechts, uhr] = await Promise.all(
    ['scoreboard-name-links', 'scoreboard-name-rechts', 'scoreboard-box-links', 'scoreboard-box-rechts', 'scoreboard-state'].map((id) => page.getByTestId(id).boundingBox()),
  );
  expect(links?.x).toBeLessThan(rechts?.x ?? 0);
  expect(boxLinks?.x).toBeLessThan(boxRechts?.x ?? 0);
  await expect(page.getByTestId('scoreboard-name-links')).not.toBeEmpty();
  await expect(page.getByTestId('scoreboard-name-rechts')).not.toBeEmpty();
  // Stand und Uhr stehen im oberen Teil des Fensters (die Mitte beginnt mit der Tafel)
  expect(boxLinks?.y ?? Infinity).toBeLessThan(360);
  expect(uhr?.y ?? Infinity).toBeLessThan(360);
});

test('@AB-040 Zeile 3 [E2E] Laptop 1440 × 900, langer Teamname: die Farbbalken beider Teams liegen auf einer Höhe, der Name bleibt vollständig lesbar', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 1, 1440, 900);
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  const links = await page.getByTestId('scoreboard-box-links').boundingBox();
  const rechts = await page.getByTestId('scoreboard-box-rechts').boundingBox();
  expect(links?.y).toBeCloseTo(rechts?.y ?? -1, 0);
  expect(links?.height).toBeCloseTo(rechts?.height ?? -1, 0);
  // vollständig lesbar: der Name ragt nicht über seinen Kasten hinaus
  const name = await page.getByTestId('scoreboard-name-rechts').evaluate((el) => ({ breite: el.scrollWidth, sichtbar: el.clientWidth }));
  expect(name.breite).toBeLessThanOrEqual(name.sichtbar + 1);
});

test('@AB-066 Zeile 1 [E2E] nur ansehen: der feste Hinweis nennt die heutige Ansicht, außer seiner Taste gibt es keine Eintragstaste', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 1, 1280, 720);
  await expect(page.getByTestId('arbeitsplatz-zur-heutigen-ansicht')).toBeVisible();
  await expect(page.getByTestId('arbeitsplatz-mitte').getByRole('button')).toHaveCount(1);
});

test('@AB-066 Zeile 3 [E2E] die Tastenkürzel „1“, V, S, Esc und die Leertaste ändern den Stand nicht', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 1, 1280, 720);
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  const vorher = [await page.getByTestId('scoreboard-box-links').innerText(), await page.getByTestId('scoreboard-box-rechts').innerText(), await page.getByTestId('scoreboard-state').innerText()];
  await page.mouse.click(5, 5);
  for (const taste of ['1', 'v', 's', 'Escape', 'Space']) { await page.keyboard.press(taste); }
  await page.waitForTimeout(500);
  const nachher = [await page.getByTestId('scoreboard-box-links').innerText(), await page.getByTestId('scoreboard-box-rechts').innerText(), await page.getByTestId('scoreboard-state').innerText()];
  expect(nachher).toEqual(vorher);
  expect(page.url()).toContain('/turniertag');
});

test('@AB-070 Zeile 1 [E2E] Feld 2 fertig, auf Feld 1 läuft das Finale: der Satz nennt Feld 1, die Taste „Zu Feld 1“ wechselt das Feld', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-feld2-ohne-spiel', 2, 1280, 720);
  await expect(page.getByTestId('arbeitsplatz-leer-andere-laeuft')).toContainText('Auf Feld 2 sind alle Spiele beendet. Auf Feld 1 läuft noch Spiel');
  await page.getByTestId('arbeitsplatz-zu-feld').click();
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  expect(page.url()).toContain('f=1');
});

test('@AB-051 Zeile 1 [E2E] abgeschlossen: der Endstand mit dem Hinweis „Abgeschlossen“, keine Eintragstaste, die Taste „1“ zählt kein Tor', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-abgeschlossen', 1, 1280, 720);
  await expect(page.getByTestId('arbeitsplatz-geschlossen-hinweis')).toContainText('Abgeschlossen');
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  const vorher = await page.getByTestId('scoreboard-box-links').innerText();
  await page.keyboard.press('1');
  await expect(page.getByTestId('arbeitsplatz-mitte').getByRole('button')).toHaveCount(0);
  expect(await page.getByTestId('scoreboard-box-links').innerText()).toBe(vorher);
});

test('@AB-051 Zeile 2 [E2E] abgebrochen: der Stand mit dem Hinweis „Abgebrochen“, keine Eintragstaste', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-abgebrochen', 1, 1280, 720);
  await expect(page.getByTestId('arbeitsplatz-geschlossen-hinweis')).toContainText('Abgebrochen');
  await expect(page.getByTestId('arbeitsplatz-mitte').getByRole('button')).toHaveCount(0);
});

test('@AB-069 Zeile 1 [E2E] iPad Pro hoch 1024 × 1366: Laptop-Aufbau mit Phasenleiste', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 1, 1024, 1366);
  await expect(page.getByTestId('phasenleiste')).toBeVisible();
});

test('@AB-064 [E2E] Handy hoch 390 × 844: Hinweis mit Knopf zur heutigen Ansicht desselben Felds', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 1, 390, 844);
  await page.getByTestId('arbeitsplatz-hinweis-zur-heutigen-ansicht').click();
  await expect(page).toHaveURL(/#\/tournament\/arbeitsplatz-zwei-felder\/live\?f=1/);
});

test('@AB-066 Zeile 4 [E2E] Netzprobe (P-1, R-1): das Öffnen und Wechseln des Felds sendet keine schreibende Anfrage', async ({ page }) => {
  const schreibend: string[] = [];
  page.on('request', (r) => { if (!['GET', 'HEAD', 'OPTIONS'].includes(r.method())) { schreibend.push(`${r.method()} ${r.url()}`); } });
  await oeffne(page, 'arbeitsplatz-feld2-ohne-spiel', 2, 1280, 720);
  await expect(page.getByTestId('arbeitsplatz-leer-andere-laeuft')).toBeVisible();
  await page.getByTestId('arbeitsplatz-zu-feld').click();
  await expect(page.getByTestId('scoreboard')).toBeVisible();
  await page.waitForTimeout(1_500);
  expect(schreibend).toEqual([]);
});

test('@AB-066 Zeile 4 [E2E] Zwei-Tab (R-13): Tab 1 Arbeitsplatz, Tab 2 heutige Ansicht, beide offen: gleicher Stand, keine Konflikt-Meldung', async ({ page }) => {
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

test('@AB-066 Zeile 5 [E2E] zählt die heutige Ansicht in Tab 2 ein Tor, zeigt der Arbeitsplatz in Tab 1 den neuen Stand', async ({ page }) => {
  await oeffne(page, 'arbeitsplatz-zwei-felder', 1, 1280, 720);
  await expect(page.getByTestId('scoreboard-box-links')).toHaveText('2');
  const zweiter = await page.context().newPage();
  await zweiter.goto('/#/tournament/arbeitsplatz-zwei-felder/live?f=1');
  await zweiter.getByTestId('goal-button-home').click();
  await expect(zweiter.getByTestId('scoreboard-box-links')).toHaveText('3');
  await expect(page.getByTestId('scoreboard-box-links')).toHaveText('3', { timeout: 15_000 });
});

test.fixme('@AB-002 Zeile 5 und 6: 768 × 540 und 844 × 390 zeigen den Laptop-Aufbau mit eingeklappten Leisten (PR-B)', () => { /* folgt mit PR-B */ });
