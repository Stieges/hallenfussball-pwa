/**
 * E2E: „Spiel fortsetzen“ nach einem Abpfiff von Hand (Fortsetzen PR-6; @AP-015 Z. 1, @SL-074, @SL-268; Befund C-FORTSETZEN-NACH-HANDABPFIFF-FEHLT).
 * Ablauf (Uhr vorgespult mit `page.clock`): Anpfiff -> Tor FC Nord -> nach 1:00 von Hand abgepfiffen (Halten, „Beenden“) -> im Endstand steht
 * „Spiel fortsetzen“ -> 20 Sekunden danach der Dialog OHNE Regler -> „Fortsetzen“: das Spiel läuft mit der Restzeit von vorher weiter.
 * Gegenbeispiel: nach mehr als 30 Sekunden steht „Spiel fortsetzen“ nicht mehr da. Bilder nur, wenn FORTSETZEN_PR6_BILDER gesetzt ist
 * (Handy 390 × 844 und Laptop 1440 × 900; das Bild des Endstands entsteht VOR der Prüfung der Taste, damit es auch am Stand vor PR-6 entsteht).
 */
import type { Page } from '@playwright/test';
import { test, expect } from '../helpers/test-fixtures';
import { wartePicker } from '../helpers/cockpitNeu';
import { abpfiffHalten } from '../helpers/abpfiff';

const ID = 'e2e-fortsetzen-hand-cup';
const TEAMS = ['f1', 'f2', 'f3', 'f4'].map((n) => `00000000-0000-4000-8000-0000000000${n}`);
const NAMEN = ['FC Nord', 'SV Süd', 'TSV Ost', 'FC West'];
const PAARE: Array<[number, number]> = [[0, 1], [2, 3]];

/** Ein Abschnitt zu 6 Minuten: der Abpfiff von Hand nach 1:00 liegt weit vor dem Ablauf. */
function cup() {
  const date = new Date(Date.now() + 86_400_000).toISOString().split('T')[0];
  return {
    id: ID, status: 'published', publishedAt: new Date().toISOString(), sport: 'football', sportId: 'football-indoor',
    tournamentType: 'classic', mode: 'classic', numberOfFields: 1, numberOfTeams: 4, numberOfGroups: 1, groupSystem: 'roundRobin',
    groupPhaseGameDuration: 6, groupPhaseBreakDuration: 2, gameDuration: 6, breakDuration: 2, gamePeriods: 1,
    placementLogic: ['points', 'goalDifference', 'goalsFor'], finals: { enabled: false }, isKidsTournament: false,
    hideScoresForPublic: false, hideRankingsForPublic: false, resultMode: 'goals', pointSystem: { win: 3, draw: 1, loss: 0 },
    title: 'Fortsetzen-Cup', ageClass: 'U12', date, timeSlot: '10:00 - 14:00', startDate: date, startTime: '10:00',
    location: { name: 'Test-Halle' },
    teams: TEAMS.map((id, i) => ({ id, name: NAMEN[i], group: 'A' })),
    matches: PAARE.map(([a, b], i) => ({
      id: `00000000-0000-4000-8000-0000000008${i + 10}`, matchNumber: i + 1, round: i + 1, field: 1, group: 'A', phase: 'groupStage',
      slotA: { kind: 'team', teamId: TEAMS[a] }, slotB: { kind: 'team', teamId: TEAMS[b] }, matchStatus: 'scheduled',
      scheduledTime: `${date}T10:${String(i * 8).padStart(2, '0')}:00.000Z`,
    })),
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
}

const GROESSEN = [{ name: 'handy-390', width: 390, height: 844 }, { name: 'laptop-1440', width: 1440, height: 900 }] as const;

async function bild(page: Page, name: string, groesse: string): Promise<void> {
  const ordner = process.env.FORTSETZEN_PR6_BILDER;
  if (!ordner) { return; }
  // Erst nach dem Ende der Einblendungen (endliche Animationen), sonst scheint die Tafel durch den Dialog (Review PR #656, K4)
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
    .map((a) => a.finished.catch(() => undefined))));
  await page.screenshot({ path: `${ordner}/${name}-${groesse}.png` });
}

/** Spiel 1 anpfeifen, ein Tor für FC Nord, eine Minute spielen und von Hand abpfeifen: Stand 1:0, Spielzeit 1:00. */
async function vonHandAbgepfiffen(page: Page): Promise<void> {
  await page.goto(`/#/tournament/${ID}/live`);
  await page.getByTestId('match-start-button').click({ timeout: 15000 });
  await expect(page.getByTestId('match-pause-button')).toBeVisible();
  await page.getByTestId('goal-button-home').click();
  await expect(page.getByTestId('scoreboard-box-links')).toHaveText('1');
  await wartePicker(page);
  await page.keyboard.press('Escape');
  await page.clock.fastForward(60_000);
  await abpfiffHalten(page);
  await expect(page.getByTestId('scoreboard-state')).toContainText('Ende', { timeout: 10_000 });
  await expect(page.getByTestId('scoreboard-score')).toHaveText('1:0');
}

test.describe('Cockpit: Spiel fortsetzen nach dem Abpfiff von Hand (PR-6)', () => {
  test.beforeEach(async ({ page, seedIndexedDB }, testInfo) => {
    test.skip(testInfo.project.name.includes('iPhone'), 'Safe-Area-Emulation verdeckt Tasten (wie live-cockpit.spec.ts)');
    await page.clock.install();
    await seedIndexedDB({ tournaments: [cup()] });
  });

  for (const g of GROESSEN) {
    test(`[E2E] @AP-015 Z. 1 / @SL-074 ${g.name}: von Hand abgepfiffen, 20 s danach „Spiel fortsetzen“ ohne Regler → das Spiel läuft mit 1:0 und der Restzeit von vorher weiter`, async ({ page }) => {
      await page.setViewportSize({ width: g.width, height: g.height });
      await vonHandAbgepfiffen(page);
      await page.clock.fastForward(20_000);
      await bild(page, 'endstand-nach-handabpfiff', g.name);
      await expect(page.getByTestId('match-continue-button')).toHaveText(/Spiel fortsetzen/);
      await page.getByTestId('match-continue-button').click();
      const dialog = page.getByTestId('resume-finished-dialog');
      await expect(dialog).toBeVisible();
      await expect(dialog.getByTestId('resume-rest-stepper')).toHaveCount(0);
      await expect(dialog.getByTestId('resume-ohne-regler')).toContainText('Restzeit von vorher');
      await bild(page, 'dialog-ohne-regler', g.name);
      await dialog.getByTestId('resume-apply').click();
      await expect(dialog).toHaveCount(0);
      await expect(page.getByTestId('scoreboard-state')).toContainText('Live');
      await expect(page.getByTestId('scoreboard-score')).toHaveText('1:0');
      await expect(page.getByTestId('match-pause-button')).toBeVisible();
      await bild(page, 'fortgesetzt', g.name);
    });
  }

  test('[E2E] @AP-015 Z. 6 / @SL-268 Z. 2 nach einem Abpfiff von Hand und mehr als 30 Sekunden steht „Spiel fortsetzen“ nicht mehr da', async ({ page }) => {
    await vonHandAbgepfiffen(page);
    await expect(page.getByTestId('match-continue-button')).toBeVisible();
    await page.clock.fastForward(31_000);
    await expect(page.getByTestId('match-continue-button')).toHaveCount(0);
  });
});
