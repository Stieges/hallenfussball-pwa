/**
 * @TM-070 / @TM-071 Zeile 3 und @TM-165: Die Marke „neu besetzt“ steht beim neu besetzten Finale bis zum Anpfiff, nur bei Turnierleitung und Helfern.
 *  - Spielplan der Leitung (Laptop 1440 px und Handy 390 px): das Finale trägt „neu besetzt“, die Halbfinals tragen sie nicht (@EK-017 Gegenbeispiel)
 *  - Cockpit (geöffnetes Spiel): die Marke steht vor dem Anpfiff und ist nach dem Anpfiff weg
 *  - Zuschauer-Seite: zeigt die Marke nie, auch wenn die Daten des Geräts `reassignedAt` tragen
 * Offline (lokaler Speicher, keine Produktion). Bilder nach TM165_BILDER (sonst in den Ausgabeordner). Läuft nur im Projekt `desktop` (setzt die Fenstergröße selbst).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './helpers/test-fixtures';
import { buildVisualTournament } from './visual/helpers';

const ID = 'tm165-neu-besetzt';
const CODE = 'NEU165';
const T = (n: number): string => `00000000-0000-4000-8000-0000000000a${String(n)}`;
const HF1 = '00000000-0000-4000-8000-000000165001';
const HF2 = '00000000-0000-4000-8000-000000165002';
const FINALE = '00000000-0000-4000-8000-000000165003';
const ZEIT = '2026-03-14T09:00:00.000Z';
const GESETZT = '2026-03-14T09:50:00.000Z';

const team = (n: number) => ({ kind: 'team', teamId: T(n) });
const halbfinale = (id: string, nr: number, a: number, b: number) => ({
  id, round: nr, field: 1, isFinal: true, phase: 'semifinal', label: `${String(nr - 9)}. Halbfinale`, matchNumber: nr,
  slotA: team(a), slotB: team(b), scheduledTime: ZEIT, time: '10:00',
  matchStatus: 'finished', status: 'FINISHED', scoreA: 2, scoreB: 1, finishedAt: ZEIT,
});

/** Das Finale wurde nach einer Korrektur von Halbfinale 1 neu besetzt (Server: reassigned_at) und ist noch nicht angepfiffen. */
function turnier(): Record<string, unknown> {
  const finale = {
    id: FINALE, round: 12, field: 1, isFinal: true, phase: 'final', label: 'Finale', matchNumber: 12, scheduledTime: ZEIT, time: '11:00',
    matchStatus: 'scheduled', status: 'SCHEDULED', slotA: team(2), slotB: team(3), reassignedAt: GESETZT,
  };
  return buildVisualTournament({
    id: ID, title: 'Hallencup Nord',
    extra: {
      groupSystem: 'groupsAndFinals', numberOfTeams: 4, finals: { enabled: true }, isPublic: true, shareCode: CODE,
      matches: [halbfinale(HF1, 10, 1, 2), halbfinale(HF2, 11, 3, 4), finale],
    },
  });
}

const GERAETE = [{ name: 'laptop', width: 1440, height: 900 }, { name: 'handy', width: 390, height: 844 }] as const;

async function oeffne(page: Page, seed: (d: Record<string, unknown>) => Promise<void>, ziel: string, breite: number, hoehe: number, thema: 'light' | 'dark' = 'light'): Promise<void> {
  await page.setViewportSize({ width: breite, height: hoehe });
  await page.emulateMedia({ colorScheme: thema });
  await page.addInitScript(() => localStorage.setItem('hallenfussball-settings', JSON.stringify({ language: 'de' })));
  await seed({ tournaments: [turnier()] });
  await page.goto(ziel);
}

async function bild(page: Page, outputDir: string, name: string): Promise<void> {
  const ordner = process.env.TM165_BILDER ?? outputDir;
  mkdirSync(ordner, { recursive: true });
  await page.screenshot({ path: join(ordner, `${name}.png`), fullPage: true });
}

const markeAmFinale = (page: Page) => page.locator(`[data-testid="match-neu-besetzt-${FINALE}"]:visible`);

test.describe('@TM-165 Marke „neu besetzt“', () => {
  test.beforeEach(({ browserName }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt Fenstergröße selbst');
  });

  for (const g of GERAETE) {
    for (const thema of ['light', 'dark'] as const) {
      test(`@TM-070 Zeile 3 · Spielplan der Leitung · ${g.name} · ${thema}: das neu besetzte Finale trägt „neu besetzt“, die Halbfinals nicht`, async ({ page, seedIndexedDB }, testInfo) => {
        await oeffne(page, seedIndexedDB, `/#/tournament/${ID}/schedule`, g.width, g.height, thema);
        await expect(markeAmFinale(page).first()).toBeVisible({ timeout: 15000 });
        await expect(markeAmFinale(page).first()).toHaveText(/neu besetzt/);
        for (const hf of [HF1, HF2]) {
          await expect(page.locator(`[data-testid="match-neu-besetzt-${hf}"]`)).toHaveCount(0);
        }
        await bild(page, testInfo.outputDir, `spielplan-${g.name}-${thema}`);
      });
    }

    test(`@TM-165 · Cockpit · ${g.name}: die Marke steht vor dem Anpfiff und ist nach dem Anpfiff weg`, async ({ page, seedIndexedDB }, testInfo) => {
      await oeffne(page, seedIndexedDB, `/#/tournament/${ID}/live?f=1`, g.width, g.height);
      await expect(page.getByTestId('match-start-button')).toBeEnabled({ timeout: 20000 });
      await expect(page.getByTestId('cockpit-neu-besetzt')).toBeVisible();
      await expect(page.getByTestId('cockpit-neu-besetzt')).toHaveText(/neu besetzt/);
      await bild(page, testInfo.outputDir, `cockpit-vor-anpfiff-${g.name}`);
      await page.getByTestId('match-start-button').click();
      await expect(page.getByTestId('match-start-button')).toHaveCount(0);
      await expect(page.getByTestId('cockpit-neu-besetzt')).toHaveCount(0);
      await bild(page, testInfo.outputDir, `cockpit-nach-anpfiff-${g.name}`);
    });
  }

  test('@TM-165 · Zuschauer-Seite: nie „neu besetzt“, auch wenn die Daten reassignedAt tragen', async ({ page, seedIndexedDB }, testInfo) => {
    await oeffne(page, seedIndexedDB, `/#/live/${CODE}`, 1440, 900);
    await expect(page.getByText('Hallencup Nord').first()).toBeVisible({ timeout: 25000 });
    await expect(page.getByText('Finale').first()).toBeVisible();
    await expect(page.locator('[data-neu-besetzt]')).toHaveCount(0);
    expect(await page.locator('body').innerText()).not.toMatch(/neu besetzt/i);
    await bild(page, testInfo.outputDir, 'zuschauer-laptop');
  });
});
