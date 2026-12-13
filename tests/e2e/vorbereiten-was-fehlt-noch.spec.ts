/**
 * Vorbereiten V1, PR-2: Seite „Was fehlt noch“ (@VS-028 [E2E]): Zeile antippen, Namen eintragen, „Zurück zur Liste“ tippen – die Zeile ist erledigt,
 * die Zahl offener Zeilen um eins kleiner. Ersatz für „Leibchenfarben nicht eingetragen“ (V6, noch nicht gebaut): die Zeile „Teamname fehlt“ (@VS-022).
 * Saat „Hallencup Süd“ (lokal, ohne Datenbank, keine Produktion). Bilder nach VORBEREITEN_BILDER (sonst Testausgabe). Nur Profil `desktop`.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
// @ts-expect-error – .mjs ohne Typen; derselbe Lader wie bei `npm run visual:metrics --saat`
import { installiereSaat, leseSaat } from '../../scripts/visual-metrics/saat/lader.mjs';

const TURNIER = 'hallencup-sued';

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'desktop', 'setzt das Fenster selbst');
});

test('@VS-028 [E2E] Teamname fehlt: Zeile tippen, Namen eintragen, „Zurück zur Liste“ – Zeile erledigt, Zahl um eins kleiner', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installiereSaat(page.context(), leseSaat(TURNIER));
  await page.goto(`/#/tournament/${TURNIER}/vorbereiten/was-fehlt-noch`);

  const zahl = page.getByTestId('was-fehlt-noch-zahl');
  await expect(zahl).toHaveText(/^\d+ offen/, { timeout: 25000 });
  const vorher = Number(/^(\d+)/.exec((await zahl.textContent()) ?? '')?.[1]);
  const ordner = process.env.VORBEREITEN_BILDER ?? testInfo.outputDir;
  mkdirSync(ordner, { recursive: true });
  await page.screenshot({ path: join(ordner, 'e2e-liste-vorher.png') });

  await page.getByTestId('zeile-teamname').click();
  await expect(page).toHaveURL(/\/teams\?von=was-fehlt-noch/);
  const kopf = page.locator('[data-testid^="team-expand-toggle-"]').filter({ hasText: 'Team 3' }).first();
  await expect(kopf).toBeVisible({ timeout: 25000 });
  const id = (await kopf.getAttribute('data-testid'))?.replace('team-expand-toggle-', '') ?? '';
  await page.getByTestId(`team-expand-arrow-${id}`).click();
  await page.getByTestId(`team-edit-button-${id}`).click();
  await page.getByTestId(`team-rename-input-${id}`).fill('TuS Lindau');
  await page.getByTestId(`team-rename-save-${id}`).click();
  await expect(page.getByTestId(`team-name-${id}`)).toHaveText('TuS Lindau');

  await page.getByTestId('zurueck-zur-liste').click();
  await expect(page).toHaveURL(/\/vorbereiten\/was-fehlt-noch$/);
  await expect(page.getByTestId('zeile-teamname')).toHaveCount(0);
  await page.getByTestId('was-fehlt-noch-erledigt-knopf').click();
  await expect(page.getByTestId('zeile-teamname')).toContainText('Alle Teams haben einen Namen');
  await expect(zahl).toHaveText(`${String(vorher - 1)} offen`);
  await page.screenshot({ path: join(ordner, 'e2e-liste-nachher.png') });
});
