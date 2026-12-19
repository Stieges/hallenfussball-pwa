/**
 * E2E (offline, lokale Engine, Laptop): @OB-093 – ein Dialog, der direkt nach dem Schließen eines anderen aufgeht, bleibt offen,
 * auch wenn das Gerät langsam ist (history.back kommt ~60 ms verspätet). Befund C-DIALOG-SCHLIESST-NACHFOLGER.
 * Fall 1: Strafstoß-Dialog nach „Beenden“ bzw. nach Esc und E. Fall 2: Nummernauswahl beim zweiten Tor. @OB-012/@OB-013: Zurück schließt genau den Dialog.
 */
import { test, expect } from '../helpers/test-fixtures';
import { wartePicker } from '../helpers/cockpitNeu';
import { abpfiffHalten } from '../helpers/abpfiff';

const NORD = '00000000-0000-4000-8000-0000000000d1';
const SUED = '00000000-0000-4000-8000-0000000000d2';
const WEST = '00000000-0000-4000-8000-0000000000d3';
const HF1 = '00000000-0000-4000-8000-0000000028a1';
const FINALE = '00000000-0000-4000-8000-0000000028a2';
const ID = 'e2e-dialog-nachfolger';

function turnier(): Record<string, unknown> {
  const date = new Date(Date.now() + 86_400_000).toISOString().split('T')[0];
  const sieger = { kind: 'matchResult', matchId: HF1, role: 'winner' };
  return {
    id: ID, status: 'published', publishedAt: new Date().toISOString(), sport: 'football', sportId: 'football-indoor', tournamentType: 'classic', mode: 'classic',
    numberOfFields: 1, numberOfTeams: 3, numberOfGroups: 1, groupSystem: 'groupsAndFinals',
    groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, gameDuration: 10, breakDuration: 2, gamePeriods: 2, halftimeBreak: 1,
    placementLogic: ['points', 'goalDifference', 'goalsFor'], finals: { enabled: true }, finalsConfig: { preset: 'top-4', tiebreaker: 'shootout' },
    isKidsTournament: false, hideScoresForPublic: false, hideRankingsForPublic: false, resultMode: 'goals', pointSystem: { win: 3, draw: 1, loss: 0 },
    title: 'Dialog-Nachfolger-Cup', ageClass: 'U12', date, timeSlot: '10:00 - 14:00', startDate: date, startTime: '10:00', location: { name: 'Halle Nord' },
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

const VERZOEGERUNG_MS = 60;
const STEHT_OFFEN_MS = 600;

test.describe('Cockpit bei langsamem Gerät: Nachfolger-Dialog bleibt offen (@OB-093)', () => {
  test.beforeEach(async ({ page, seedIndexedDB }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Tasten gibt es nur am Laptop (Desktop-Projekt)');
    await page.addInitScript((ms: number) => {
      const original = window.history.back.bind(window.history);
      window.history.back = () => {
        window.setTimeout(() => original(), ms);
      };
    }, VERZOEGERUNG_MS);
    await seedIndexedDB({ tournaments: [turnier()] });
  });

  test('@OB-093 Fall 2: Nummernauswahl beim zweiten Tor bleibt offen', async ({ page }) => {
    await page.goto(`/#/tournament/${ID}/live`);
    await page.getByTestId('match-start-button').click({ timeout: 15000 });
    await expect(page.getByTestId('match-pause-button')).toBeVisible();
    await page.getByTestId('goal-button-home').click();
    await wartePicker(page);
    await page.keyboard.press('Escape');
    await page.getByTestId('goal-button-away').click();
    await wartePicker(page);
    await page.waitForTimeout(STEHT_OFFEN_MS);
    await expect(page.getByTestId('number-picker')).toBeVisible();
  });

  test('@OB-093 Fall 1 @OB-012 @OB-013: Strafstoß-Dialog nach „Beenden“ und nach Esc, E bleibt offen; Zurück schließt genau ihn', async ({ page }) => {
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
    const dialog = page.getByTestId('penalty-shootout-dialog');
    await expect(dialog).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(STEHT_OFFEN_MS);
    await expect(dialog).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await page.keyboard.press('e');
    await expect(dialog).toBeVisible();
    await page.waitForTimeout(STEHT_OFFEN_MS);
    await expect(dialog).toBeVisible();

    // @OB-093: Zurück schließt danach genau diesen Dialog, die Seite bleibt das Cockpit
    await page.goBack();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/tournament/${ID}/live`));
  });
});
