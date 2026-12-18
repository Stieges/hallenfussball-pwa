/**
 * E2E (offline, lokale Engine, Laptop 1280): Tasten im Strafstoß-Dialog des Cockpits. Szenarien: @SL-281 (E öffnet, Esc schließt ohne Rückfrage),
 * @SL-282 (T, Nummer, Enter), @SL-284 (Strg/Cmd+Z nimmt den letzten Schuss zurück), @SL-285 (1, F, Leertaste wirken im Dialog nicht),
 * @SL-286 (Hinweise an „Tor“ und „Daneben“ mit Maus). Baut auf @SL-153, @SL-189 auf. Ablauf: E → T → 7 → Enter → Strg+Z → Esc.
 * Bilder für die Bildseite nur, wenn STRAFSTOSS_TASTEN_BILDER gesetzt ist.
 */
import type { Page } from '@playwright/test';
import { test, expect } from '../helpers/test-fixtures';
import { wartePicker } from '../helpers/cockpitNeu';
import { abpfiffHalten } from '../helpers/abpfiff';

const NORD = '00000000-0000-4000-8000-0000000000d1';
const SUED = '00000000-0000-4000-8000-0000000000d2';
const WEST = '00000000-0000-4000-8000-0000000000d3';
const HF1 = '00000000-0000-4000-8000-0000000028a1';
const FINALE = '00000000-0000-4000-8000-0000000028a2';
const ID = 'e2e-strafstoss-tasten';

function turnier(): Record<string, unknown> {
  const date = new Date(Date.now() + 86_400_000).toISOString().split('T')[0];
  const sieger = { kind: 'matchResult', matchId: HF1, role: 'winner' };
  return {
    id: ID, status: 'published', publishedAt: new Date().toISOString(), sport: 'football', sportId: 'football-indoor', tournamentType: 'classic', mode: 'classic',
    numberOfFields: 1, numberOfTeams: 3, numberOfGroups: 1, groupSystem: 'groupsAndFinals',
    groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, gameDuration: 10, breakDuration: 2, gamePeriods: 2, halftimeBreak: 1,
    placementLogic: ['points', 'goalDifference', 'goalsFor'], finals: { enabled: true }, finalsConfig: { preset: 'top-4', tiebreaker: 'shootout' },
    isKidsTournament: false, hideScoresForPublic: false, hideRankingsForPublic: false, resultMode: 'goals', pointSystem: { win: 3, draw: 1, loss: 0 },
    title: 'Strafstoß-Tasten-Cup', ageClass: 'U12', date, timeSlot: '10:00 - 14:00', startDate: date, startTime: '10:00', location: { name: 'Halle Nord' },
    teams: [{ id: NORD, name: 'FC Nord' }, { id: SUED, name: 'SC Ost' }, { id: WEST, name: 'TSV West' }],
    matches: [
      {
        id: HF1, matchNumber: 1, round: 1, field: 1, phase: 'semifinal', isFinal: true, label: 'Halbfinale 1', teamA: NORD, teamB: SUED,
        slotA: { kind: 'team', teamId: NORD }, slotB: { kind: 'team', teamId: SUED }, matchStatus: 'scheduled', scheduledTime: `${date}T10:00:00.000Z`, time: '10:00',
      },
      {
        id: FINALE, matchNumber: 2, round: 2, field: 1, phase: 'final', isFinal: true, label: 'Finale', teamA: 'TBD', teamB: WEST,
        slotA: { kind: 'pending', source: sieger }, originA: sieger, slotB: { kind: 'team', teamId: WEST }, matchStatus: 'scheduled', scheduledTime: `${date}T10:30:00.000Z`, time: '10:30',
      },
    ],
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
}

async function bild(page: Page, name: string): Promise<void> {
  const ordner = process.env.STRAFSTOSS_TASTEN_BILDER;
  if (!ordner) { return; }
  await page.screenshot({ path: `${ordner}/${name}-hell.png`, animations: 'disabled' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.screenshot({ path: `${ordner}/${name}-dunkel.png`, animations: 'disabled' });
  await page.emulateMedia({ colorScheme: 'light' });
}

/** Halbfinale 1 anpfeifen, je ein Tor, von Hand abpfeifen: 1:1 → das Strafstoßschießen beginnt. */
async function bisStrafstoss(page: Page): Promise<void> {
  await page.goto(`/#/tournament/${ID}/live`);
  await page.getByTestId('match-start-button').click({ timeout: 15000 });
  await expect(page.getByTestId('match-pause-button')).toBeVisible();
  for (const seite of ['home', 'away'] as const) {
    await page.getByTestId(`goal-button-${seite}`).click();
    await wartePicker(page);
    await page.keyboard.press('Escape');
  }
  await expect(page.getByTestId('scoreboard-score')).toHaveText('1:1');
  await abpfiffHalten(page);
}

test.describe('Cockpit am Laptop: Tasten im Strafstoß-Dialog (@SL-281 bis @SL-286)', () => {
  test.beforeEach(async ({ seedIndexedDB }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Tasten gibt es nur am Laptop (Desktop-Projekt, 1280 × 720, feiner Zeiger)');
    await seedIndexedDB({ tournaments: [turnier()] });
  });

  test('@SL-281 @SL-282 @SL-284 @SL-285 @SL-286 E → T → 7 → Enter → Strg+Z → Esc', async ({ page }) => {
    await bisStrafstoss(page);
    const dialog = page.getByTestId('penalty-shootout-dialog');
    await expect(dialog).toBeVisible({ timeout: 10_000 });

    // @SL-286: Hinweise an „Tor“ und „Daneben“ (Laptop, Maus), Übersicht-Abschnitt siehe Vitest
    await expect(dialog.getByTestId('penalty-taste-tor')).toHaveText('T');
    await expect(dialog.getByTestId('penalty-taste-daneben')).toHaveText('D');
    await bild(page, 'laptop-1280-dialog-mit-hinweisen');

    // @SL-285: 1, F und Leertaste wirken im offenen Dialog nicht (kein Tor, kein Foul, Uhr unverändert, Dialog offen, keine Nummer)
    const zustand = await page.getByTestId('scoreboard-state').textContent();
    await page.keyboard.press('1');
    await page.keyboard.press('f');
    await page.keyboard.press('Space');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId('penalty-shooter-number')).toHaveValue('');
    await expect(page.getByTestId('scoreboard-state')).toHaveText(zustand ?? '');

    // @SL-281: Esc schließt ohne Rückfrage, E öffnet wieder
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(page.getByTestId('penalty-taste-oeffnen')).toHaveText('E');
    await page.keyboard.press('e');
    await expect(dialog).toBeVisible();

    // @SL-282: T, 7, Enter → Treffer FC Nord mit Nr. 7, SC Ost ist am Schuss (erst wenn die Engine den Schuss angenommen hat)
    await page.keyboard.press('t');
    await expect(dialog.getByTestId('penalty-nummer-hinweis')).toBeVisible();
    await bild(page, 'laptop-1280-nummer-wartet');
    await page.keyboard.type('7');
    await page.keyboard.press('Enter');
    await expect(dialog.getByTestId('penalty-shot-1-home')).toHaveAttribute('data-state', 'scored');
    await expect(dialog.getByTestId('penalty-shot-1-home-nr')).toHaveText('7');
    await expect(dialog.getByTestId('penalty-shot-1-away')).toHaveAttribute('data-state', 'current');
    await expect(dialog.getByTestId('penalty-score-home')).toHaveText('1');

    // @SL-284: Strg/Cmd+Z nimmt den letzten Schuss zurück, FC Nord ist wieder am Schuss
    await page.keyboard.press('ControlOrMeta+z');
    await expect(dialog.getByTestId('penalty-shot-1-home')).toHaveAttribute('data-state', 'current', { timeout: 10_000 });
    await expect(dialog.getByTestId('penalty-score-home')).toHaveText('0');

    // @SL-281: Esc schließt ohne Rückfrage, der Stand bleibt stehen
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId('strafstoss-flaeche')).toContainText('0 : 0');
  });

  for (const breite of [1280, 1024]) {
    test(`@SL-282 nach „T“ springt nichts (${breite} px): Knöpfe bleiben stehen, „Enter“ und „Esc“ stehen im Nummernfeld ohne die Eingabe zu überdecken`, async ({ page }) => {
      await page.setViewportSize({ width: breite, height: 720 });
      await bisStrafstoss(page);
      const dialog = page.getByTestId('penalty-shootout-dialog');
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      // Öffnen-Animation abwarten, sonst misst „vorher“ mitten in der Bewegung
      await expect(async () => {
        const a = await dialog.getByTestId('penalty-shot-scored').boundingBox();
        await page.waitForTimeout(250);
        const b = await dialog.getByTestId('penalty-shot-scored').boundingBox();
        expect(b?.y).toBe(a?.y);
      }).toPass({ timeout: 5_000 });
      const vorher = await dialog.getByTestId('penalty-shot-scored').boundingBox();
      await page.keyboard.press('t');
      const enter = dialog.getByTestId('penalty-taste-enter');
      await expect(enter).toBeVisible();
      const nachher = await dialog.getByTestId('penalty-shot-scored').boundingBox();
      expect(nachher?.y).toBe(vorher?.y);
      expect(nachher?.height).toBe(vorher?.height);
      const feld = (await dialog.getByTestId('penalty-shooter-number').boundingBox())!;
      const e = (await enter.boundingBox())!;
      const esc = (await dialog.getByTestId('penalty-taste-esc').boundingBox())!;
      expect(e.x).toBeGreaterThan(feld.x + feld.width / 2 - 1); // Chips rechts im Feld
      expect(esc.x + esc.width).toBeLessThanOrEqual(feld.x + feld.width);
      expect(e.x + e.width).toBeLessThanOrEqual(esc.x);
      await page.keyboard.type('7');
      await expect(dialog.getByTestId('penalty-shooter-number')).toHaveValue('7');
    });
  }

  test('@SL-287 T, 7, Esc → Treffer ohne Nummer, der Dialog bleibt offen', async ({ page }) => {
    await bisStrafstoss(page);
    const dialog = page.getByTestId('penalty-shootout-dialog');
    await expect(dialog).toBeVisible({ timeout: 10_000 });
    await page.keyboard.press('t');
    await page.keyboard.type('7');
    await page.keyboard.press('Escape');
    await expect(dialog.getByTestId('penalty-shot-1-home')).toHaveAttribute('data-state', 'scored');
    await expect(dialog.getByTestId('penalty-shot-1-home-nr')).toHaveCount(0);
    await expect(dialog.getByTestId('penalty-shot-1-away')).toHaveAttribute('data-state', 'current');
    await expect(dialog).toBeVisible();
  });

  test('@SL-283 D, danach leeres Enter → Fehlschuss ohne Nummer', async ({ page }) => {
    await bisStrafstoss(page);
    const dialog = page.getByTestId('penalty-shootout-dialog');
    await expect(dialog).toBeVisible({ timeout: 10_000 });
    await page.keyboard.press('d');
    await page.keyboard.press('Enter');
    await expect(dialog.getByTestId('penalty-shot-1-home')).toHaveAttribute('data-state', 'missed');
    await expect(dialog.getByTestId('penalty-shot-1-home-nr')).toHaveCount(0);
  });
});
