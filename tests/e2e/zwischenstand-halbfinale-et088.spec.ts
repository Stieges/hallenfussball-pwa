/**
 * @ET-088 im Browser: „Hallencup Nord“ nach dem ersten Halbfinale. Gesamtplatzierung und vorläufiger Endstand zeigen DJK Berg
 * hinter den Teams im Rennen, ohne Medaille 1 oder 2, mit denselben Zahlen. Bilder: Ordner aus ZWISCHENSTAND_BILDER.
 */
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect } from './helpers/test-fixtures';
import { animationenFertig } from './helpers/animationenFertig';
import { closeGroup, firstSemiPlayed, groupBRunning } from '../../src/core/standings/finalStandings/__tests__/imRennenKit';

type Seed = (data: Record<string, unknown>) => Promise<void>;
type Ansicht = 'platzierung' | 'endstand';

/** @ET-089: Gruppe A abgeschlossen, in Gruppe B ist noch ein Spiel offen, Spiele um alle Plätze. */
const gruppeBSpielt = () => closeGroup(groupBRunning(true), 'A');

async function oeffnen(page: Page, seed: Seed, ansicht: Ansicht, lage = firstSemiPlayed): Promise<void> {
  const tournament = { ...lage(), id: 'zwischenstand', title: 'Hallencup Nord', sportId: 'football-indoor' };
  await seed({ tournaments: [tournament] });
  await page.goto(`/#/tournament/zwischenstand/standings?ansicht=${ansicht}`);
  const anker = ansicht === 'platzierung'
    ? page.getByRole('heading', { name: 'Gesamtplatzierung' })
    : page.getByTestId('final-standings-list');
  await expect(anker).toBeVisible({ timeout: 25000 });
  const hinweis = page.getByRole('button', { name: /notwendig/i });
  if (await hinweis.isVisible()) { await hinweis.click(); }
  await animationenFertig(page);
}

const BREITEN = [[1440, 900], [390, 844]] as const;

test.describe('@ET-088 nach dem ersten Halbfinale', () => {
  test.beforeEach(({ page: _page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'nur Projekt desktop (setzt Fenster selbst)');
  });

  for (const [breite, hoehe] of BREITEN) {
    test(`@ET-088 ${String(breite)}: Berg auf Platz 4 in beiden Ansichten, dieselben Zahlen`, async ({ page, seedIndexedDB }) => {
      await page.setViewportSize({ width: breite, height: hoehe });
      await oeffnen(page, seedIndexedDB, 'endstand');
      const zeilen = page.getByTestId('final-standing-row');
      await expect(zeilen).toHaveCount(8);
      await expect(zeilen.getByTestId('final-standing-team')).toHaveText(
        ['SG Mitte', 'FC Nord', 'SV Süd', 'DJK Berg', 'TSV West', 'VfB Ufer', 'TuS Tal', 'SC Ost'],
      );
      const nord = zeilen.filter({ hasText: 'FC Nord' });
      await expect(nord.getByTestId('final-standing-games')).toHaveText('4');
      await expect(nord.getByTestId('final-standing-points')).toHaveText('10');

      await oeffnen(page, seedIndexedDB, 'platzierung');
      if (breite > 1000) {
        const zellen = async (team: string) => (await page.locator('.ranking-tables tbody tr').filter({ hasText: team })
          .getByRole('cell').allTextContents()).map((t) => t.trim());
        const nordGesamt = await zellen('FC Nord');
        expect([nordGesamt[0], nordGesamt[4], nordGesamt[10]]).toEqual(['2', '4', '10']);
        expect((await zellen('DJK Berg'))[0]).toBe('4');
      }
      const berg = page.locator('.ranking-tables tbody tr').filter({ hasText: 'DJK Berg' });
      await expect(berg.getByTestId('place-medal')).toHaveAttribute('data-medal', 'none');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    });
  }

  for (const [breite, hoehe] of BREITEN) {
    test(`@ET-089 ${String(breite)}: solange Gruppe B spielt, steht TSV West hinter allen Teams aus B, ohne Medaille`, async ({ page, seedIndexedDB }) => {
      await page.setViewportSize({ width: breite, height: hoehe });
      await oeffnen(page, seedIndexedDB, 'platzierung', gruppeBSpielt);
      const zeilen = page.locator('.ranking-tables tbody tr');
      for (const [i, team] of ['SG Mitte', 'FC Nord', 'SV Süd', 'DJK Berg', 'VfB Ufer', 'TuS Tal', 'TSV West', 'SC Ost'].entries()) {
        await expect(zeilen.nth(i)).toContainText(team);
      }
      await expect(zeilen.filter({ hasText: 'TSV West' }).getByTestId('place-medal')).toHaveAttribute('data-medal', 'none');
    });
  }

  test('Bilder (nur mit ZWISCHENSTAND_BILDER)', async ({ page, seedIndexedDB }) => {
    const ordner = process.env.ZWISCHENSTAND_BILDER;
    test.skip(ordner === undefined, 'nur auf Anforderung');
    test.setTimeout(180_000);
    mkdirSync(ordner ?? '', { recursive: true });
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    for (const [breite] of BREITEN) {
      for (const ansicht of ['platzierung', 'endstand'] as const) {
        // hoch statt fullPage: die feste Leiste unten verdeckt sonst Zeilen
        await page.setViewportSize({ width: breite, height: breite > 1000 ? 1500 : 1900 });
        await oeffnen(page, seedIndexedDB, ansicht);
        await page.screenshot({ path: join(ordner ?? '', `${ansicht}-${String(breite)}.png`) });
      }
      await page.setViewportSize({ width: breite, height: breite > 1000 ? 1500 : 1900 });
      await oeffnen(page, seedIndexedDB, 'platzierung', gruppeBSpielt);
      await page.screenshot({ path: join(ordner ?? '', `gruppe-b-spielt-${String(breite)}.png`) });
    }
  });
});
