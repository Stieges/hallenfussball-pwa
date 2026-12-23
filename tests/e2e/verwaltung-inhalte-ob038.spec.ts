/**
 * @OB-038, aus den Beispielen „die Überschrift eines Abschnitts in einer Verwaltungsseite“, „die Überschrift eines gesperrten
 * Abschnitts (Struktur-Info)“ und „‚Spiel leiten‘ im Arbeitsplatz und den Reiter ‚Live‘ am Handy → eine Pfeife; das Dreieck steht nur
 * fürs Anpfeifen, Weiterspielen und Abspielen“ (docs/anforderungen/2026-10-02_oberflaeche.md). Gast ohne Server, feste Saaten.
 */
import type { Locator } from '@playwright/test';
import { test, expect } from '@playwright/test';
// @ts-expect-error – .mjs ohne Typen; derselbe Lader wie bei `npm run visual:metrics --saat`
import { installiereSaat, leseSaat } from '../../scripts/visual-metrics/saat/lader.mjs';

const WINKEL_UNTEN = 'm6 9 6 6 6-6';
const WINKEL_OBEN = 'm18 15-6-6-6 6';
const PFEIFE = 'M10 6v4';
const DREIECK_ANPFIFF = 'M7 4.5l12 7.5-12 7.5z';
const EMOJI = /(?![©®™])\p{Extended_Pictographic}|[✓✔✕✖✗✘▼▲▾▴▶●○◉⋮]/u;

// Das ganze Zeichen, nicht der Pfad: ein senkrechter Strich hat keine Breite und gilt sonst als unsichtbar.
const form = (ort: Locator, d: string): Locator => ort.locator(`svg:has(path[d="${d}"])`);

test.beforeEach(() => { test.skip(test.info().project.name !== 'desktop', 'setzt das Fenster selbst'); });

test('@OB-038 Stammdaten 1440 × 900: Abschnitte nur mit Wort, Winkel klappt auf und zu, Struktur-Info mit Schloss', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await installiereSaat(page.context(), leseSaat('hallencup-messlauf'));
  await page.goto('/#/tournament/hallencup-messlauf/admin/metadata');
  const struktur = page.getByRole('button', { name: 'Struktur-Info (gesperrt)' });
  await expect(struktur).toBeVisible({ timeout: 15000 });
  await expect(struktur.locator('svg')).toHaveCount(2); // Schloss davor, Winkel rechts
  const schloss = await struktur.locator('svg').first().boundingBox();
  const wort = await struktur.getByText('Struktur-Info (gesperrt)').boundingBox();
  expect((schloss?.x ?? 0) + (schloss?.width ?? 0)).toBeLessThanOrEqual(wort?.x ?? 0);

  await expect(form(struktur, WINKEL_UNTEN)).toBeVisible();
  await struktur.click();
  await expect(struktur).toHaveAttribute('aria-expanded', 'true');
  await expect(form(struktur, WINKEL_OBEN)).toBeVisible();
  await expect(form(struktur, WINKEL_UNTEN)).toHaveCount(0);
  await struktur.click();
  await expect(struktur).toHaveAttribute('aria-expanded', 'false');
  await expect(form(struktur, WINKEL_UNTEN)).toBeVisible();

  const stammdaten = page.getByRole('button', { name: 'Stammdaten', exact: true });
  await expect(stammdaten.locator('svg')).toHaveCount(1);
  expect((await stammdaten.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(await page.locator('body').innerText()).not.toMatch(EMOJI);
});

test('@OB-038 „Spiel leiten“ 1440 × 900, eingeklappte Leiste: Pfeife', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await installiereSaat(page.context(), leseSaat('arbeitsplatz-zwei-felder'));
  await page.goto('/#/tournament/arbeitsplatz-zwei-felder/turniertag?f=1');
  await expect(page.getByTestId('scoreboard')).toBeVisible({ timeout: 15000 });
  await page.getByTestId('arbeitsplatz-links-aufklapper').click();
  await expect(form(page.getByTestId('schmal-punkt-spielLeiten'), PFEIFE)).toBeVisible();
});

test('@OB-038 Handy 390 × 844: Reiter „Live“ mit Pfeife, das Dreieck steht an „Anpfiff“', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installiereSaat(page.context(), leseSaat('nikolaus-vor-anpfiff'));
  await page.goto('/#/tournament/nikolaus-vor-anpfiff/schedule');
  const live = page.getByTestId('bottom-nav-management');
  await expect(live).toBeVisible({ timeout: 15000 });
  await expect(live).toHaveText('Live');
  await expect(form(live, PFEIFE)).toBeVisible();
  await live.click();
  const anpfiff = page.getByTestId('match-start-button');
  await expect(anpfiff).toBeVisible({ timeout: 20000 });
  await expect(form(anpfiff, DREIECK_ANPFIFF)).toBeVisible();
  await expect(form(anpfiff, PFEIFE)).toHaveCount(0);
});
