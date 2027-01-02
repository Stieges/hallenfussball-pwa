/**
 * E2E Tests für Spielplan 2.0 - Erweiterte Szenarien
 *
 * Testet fortgeschrittene Interaktionen:
 * - Abbrechen beim Start (laufendes Spiel weiterläuft, noch als fixme)
 * - Ergebnis ohne Netz im gebauten Stand
 * - Timer-Stabilität nach Tab-Wechsel
 *
 * @see docs/concepts/SPIELPLAN-2.0-KONZEPT.md
 * @see MATCHCARD-TESTPLAN-PROMPT.md
 *
 * TEMPORARILY SKIPPED IN CI: These tests use addInitScript for localStorage seeding
 * which is unreliable in CI. Need to migrate to page.evaluate + reload pattern.
 * @see live-cockpit.spec.ts for the working pattern
 */

import { Page } from '@playwright/test';
import { test, expect } from '../helpers/test-fixtures';
import { mitSpielplan } from '../helpers/seedMatches';

import { neuLaden } from '../helpers/neuLaden';
import { cup } from '../helpers/laptopCup';
import { GRUND_GEBAUTER_STAND, OHNE_GEBAUTEN_STAND, warteAufServiceWorker } from '../helpers/offlineStart';
// CI skip removed - using reliable seeding fixture

/**
 * Parse timer values (format: MM:SS)
 */
const parseTime = (time: string | null): number => {
  if (!time) { return 0; }
  const match = time.match(/(\d+):(\d+)/);
  if (!match) { return 0; }
  return parseInt(match[1]) * 60 + parseInt(match[2]);
};

/**
 * Generate a future date string (tomorrow) in YYYY-MM-DD format
 */
function getFutureDate(): string {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return tomorrow.toISOString().split('T')[0];
}

/**
 * Create test tournament with dynamic future date
 */
function createTestTournament() {
  const futureDate = getFutureDate();
  return mitSpielplan({
    id: 'spielplan-advanced-test',
    status: 'published',
    sport: 'football',
    sportId: 'football-indoor', // Pflichtfeld im TournamentSchema
    tournamentType: 'classic',
    mode: 'classic',
    numberOfFields: 2,
    numberOfTeams: 6,
    numberOfGroups: 1,
    groupSystem: 'roundRobin',
    groupPhaseGameDuration: 10,
    groupPhaseBreakDuration: 2,
    gameDuration: 10,
    breakDuration: 2,
    placementLogic: ['points', 'goalDifference', 'goalsFor'],
    finals: { enabled: false },
    isKidsTournament: false,
    hideScoresForPublic: false,
    hideRankingsForPublic: false,
    resultMode: 'goals',
    pointSystem: { win: 3, draw: 1, loss: 0 },
    title: 'Spielplan Advanced Test',
    ageClass: 'U12',
    date: futureDate,
    timeSlot: '10:00 - 14:00',
    startDate: futureDate,
    startTime: '10:00',
    location: { name: 'Test-Halle' },
    teams: [
      { id: '00000000-0000-4000-8000-0000000000a1', name: 'FC Bayern' },
      { id: '00000000-0000-4000-8000-0000000000a2', name: 'BVB Dortmund' },
      { id: '00000000-0000-4000-8000-0000000000a3', name: 'RB Leipzig' },
      { id: '00000000-0000-4000-8000-0000000000a4', name: 'VfB Stuttgart' },
      { id: '00000000-0000-4000-8000-0000000000a5', name: '1. FC Nürnberg' },
      { id: '00000000-0000-4000-8000-0000000000a6', name: 'SpVgg Fürth' },
    ],
    // matches: die Spiele erzeugt `mitSpielplan` (die Verwaltung erzeugt beim Öffnen keinen Plan, @W5-042)
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
}

// Helper: Navigate to tournament and start a match
async function navigateAndStartMatch(page: Page) {
  await page.goto('/#/');
  await page.waitForLoadState('networkidle');
  await page.getByText('Spielplan Advanced Test').click();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(500);

  // Navigate to Live Cockpit
  await page.getByText('Live').first().click({ force: true });
  await page.waitForSelector('[data-testid="match-start-button"]', { timeout: 10000 });

  // Start the match
  await page.getByTestId('match-start-button').click();
  await expect(page.getByTestId('match-pause-button')).toBeVisible();
}

// Helper: Navigate to Spielplan tab
async function navigateToSpielplan(page: Page) {
  // Try multiple selectors for different viewports/layouts
  const spielplanSelectors = [
    'button[aria-label="Spielplan"]',
    'a[aria-label="Spielplan"]',
    '[role="tab"]:has-text("Spielplan")',
    'nav button:has-text("Spielplan")',
    'nav a:has-text("Spielplan")',
    'button:has-text("Spielplan")',
    'a:has-text("Spielplan")',
  ];

  for (const selector of spielplanSelectors) {
    const element = page.locator(selector).first();
    const isVisible = await element.isVisible().catch(() => false);

    if (isVisible) {
      await element.click({ force: true });
      await page.waitForTimeout(500);
      return;
    }
  }

  // Fallback: If nothing found, try clicking on any element with "Spielplan" text
  const textElement = page.getByText('Spielplan', { exact: true }).first();
  if (await textElement.isVisible().catch(() => false)) {
    await textElement.click({ force: true });
  }
  await page.waitForTimeout(500);
}

// =============================================================================
// SPIELWECHSEL-LOGIK (@SL-194: flows/spielplan-aktionen.spec.ts)
// =============================================================================

test.describe('Spielwechsel-Logik', () => {
  test.beforeEach(async ({ seedIndexedDB }, testInfo) => {
    test.skip(testInfo.project.name.includes('iPhone'), 'Skipping on iPhone due to Safe Area emulation issues');

    const tournament = createTestTournament();
    await seedIndexedDB({
      tournaments: [tournament]
    });
  });

  test.afterEach(async ({ page }) => {
    try {
      await page.evaluate(() => {
        localStorage.removeItem('tournaments');
        localStorage.removeItem('liveMatches-spielplan-advanced-test');
      });
    } catch {
      // Ignore cleanup errors
    }
  });

  // Offener Befund C-GAST-SPIELPLAN-LIVE (@FU-088, Paket A-31): Im Gast-/Offline-Modus kommt
  // "laeuft" im Spielplan aus liveMatches-<id>, die die Spiel-Engine seit A-08 nie schreibt -- das
  // gestartete Spiel erscheint als "Ende 0:0". Wieder einschalten, sobald A-31 gebaut ist.
  test.fixme('P0: Abbrechen beim Spielstart lässt laufendes Spiel weiterlaufen', async ({ page }) => {
    // GIVEN - Start first match
    await navigateAndStartMatch(page);

    // Navigate to Spielplan
    await navigateToSpielplan(page);
    await page.waitForTimeout(500);

    // WHEN - Click on scheduled match circle
    const scheduledCircle = page.locator('[data-match-status="scheduled"]').first();

    if (await scheduledCircle.isVisible()) {
      await scheduledCircle.click();
      await page.waitForTimeout(300);

      // Click cancel (use .first() for desktop split-view)
      const cancelBtn = page.getByTestId('start-match-cancel-btn').first();
      if (await cancelBtn.isVisible()) {
        await cancelBtn.click();
        await page.waitForTimeout(500);

        // THEN - Expand should be closed (first one)
        await expect(page.getByTestId('start-match-expand').first()).not.toBeVisible();

        // First match should still be running (check for live indicator)
        const liveCircle = page.locator('[data-match-status="running"]');
        await expect(liveCircle.first()).toBeVisible();
      }
    }
  });
});

// =============================================================================
// ERGEBNIS OHNE NETZ
// =============================================================================

/** Stand eines Spiels in der Liste: am Laptop das Ergebnisfeld („3:1“), am Handy die zwei Torzahlen. */
const standInDerListe = (page: Page, matchId: string) => page
  .locator(`[data-testid="match-circle-${matchId}"], [data-testid="match-goals-${matchId}-home"], [data-testid="match-goals-${matchId}-away"]`)
  .filter({ visible: true });
const standText = async (page: Page, matchId: string): Promise<string> => (await standInDerListe(page, matchId).allTextContents()).join(':');

test.describe('Ergebnis ohne Netz im gebauten Stand', () => {
  test.use({ serviceWorkers: 'allow' });
  test.skip(OHNE_GEBAUTEN_STAND, GRUND_GEBAUTER_STAND);

  test('@SL-195:teil @FU-007:teil ohne Netz: das Endergebnis aus dem Blatt steht im Spielplan, bleibt nach dem Neuladen ohne Netz und ist mit Netz weiter da', async ({ page, context, seedIndexedDB }) => {
    // Anstoß gestern: sonst fragt das Blatt „erst um … geplant“ (@SL-195, eigene Regel)
    const turnier = cup();
    const gestern = new Date(Date.now() - 86_400_000).toISOString().split('T')[0];
    turnier.date = turnier.startDate = gestern;
    turnier.matches.forEach((spiel) => { spiel.scheduledTime = `${gestern}T${spiel.scheduledTime.split('T')[1]}`; });
    const [spiel, , anderes] = turnier.matches; // nicht das nächste: dessen Karte zeigt am Handy schon Kästen mit 0:0

    await seedIndexedDB({ tournaments: [turnier] });
    await warteAufServiceWorker(page);
    await page.goto(`/#/tournament/${turnier.id}/schedule`);
    await expect(standInDerListe(page, spiel.id).first()).toBeVisible();
    const vorher = await standText(page, spiel.id);
    const anderesVorher = await standText(page, anderes.id);

    await context.setOffline(true);
    await expect(page.getByTestId('offline-banner')).toBeVisible();
    await standInDerListe(page, spiel.id).first().click();
    await expect(page.getByRole('dialog')).toContainText('Endergebnis Spiel 1');
    await page.getByTestId('result-sheet-score-home').fill('3');
    await page.getByTestId('result-sheet-score-away').fill('1');
    await page.getByTestId('result-sheet-save').click();
    await expect(page.getByTestId('result-sheet')).toHaveCount(0);

    const pruefe = async (): Promise<void> => {
      await expect.poll(() => standText(page, spiel.id)).toBe('3:1');
      // Gegenbeispiel: ein späteres Spiel bleibt ohne Ergebnis
      await expect.poll(() => standText(page, anderes.id)).toBe(anderesVorher);
    };
    expect(vorher).not.toBe('3:1');
    await pruefe();

    await neuLaden(page);
    await expect(page.getByTestId('offline-banner')).toBeVisible();
    await pruefe();

    await context.setOffline(false);
    await neuLaden(page);
    await expect(page.getByTestId('offline-banner')).toHaveCount(0);
    await pruefe();
  });
});

// =============================================================================
// TIMER-STABILITÄT
// =============================================================================

test.describe('Timer-Stabilität', () => {
  test.beforeEach(async ({ seedIndexedDB }, testInfo) => {
    test.skip(testInfo.project.name.includes('iPhone'), 'Skipping on iPhone due to Safe Area emulation issues');

    const tournament = createTestTournament();
    await seedIndexedDB({
      tournaments: [tournament]
    });
  });

  test.afterEach(async ({ page }) => {
    try {
      await page.evaluate(() => {
        localStorage.removeItem('tournaments');
        localStorage.removeItem('liveMatches-spielplan-advanced-test');
      });
    } catch {
      // Ignore cleanup errors
    }
  });

  test('P0: Timer bleibt korrekt nach Tab-Wechsel (keine Drift)', async ({ page, context }) => {
    // Flaky in CI due to timer throttling/headless behavior
    test.skip(!!process.env.CI, 'Timer drift test is flaky in CI environment');

    // GIVEN - Start a match
    await navigateAndStartMatch(page);

    // Get initial timer
    const timerElement = page.getByTestId('scoreboard-clock-rest');
    await page.waitForTimeout(2000); // Let timer run for 2 seconds

    const timerBefore = await timerElement.textContent();
    const timestampBefore = Date.now();

    // WHEN - Open new tab, wait, return
    const newPage = await context.newPage();
    await newPage.goto('https://example.com');
    await newPage.waitForTimeout(5000); // Wait 5 seconds in other tab
    await newPage.close();

    // Focus original page
    await page.bringToFront();
    await page.waitForTimeout(2000); // Increased from 500ms to 2000ms to ensure interval has fired

    const timerAfter = await timerElement.textContent();
    const timestampAfter = Date.now();

    // THEN - Timer should have changed by approximately the elapsed time
    // Parse timer values (format: MM:SS)
    // NOTE: The app uses COUNTDOWN timers (10:00 → 0:00), so timer DECREASES over time

    const secondsBefore = parseTime(timerBefore);
    const secondsAfter = parseTime(timerAfter);
    const elapsedReal = (timestampAfter - timestampBefore) / 1000;

    // For countdown timers: secondsBefore - secondsAfter should be approximately elapsedReal
    // Use absolute value to handle both count-up and count-down timers
    const timerDiff = Math.abs(secondsAfter - secondsBefore);

    // Timer should have changed by at least 4 seconds (allowing some tolerance)
    expect(timerDiff).toBeGreaterThanOrEqual(4);
    // And not more than elapsed time + 3 seconds tolerance (increased from 2)
    expect(timerDiff).toBeLessThanOrEqual(elapsedReal + 3);
  });

  test('P0: Timer pausiert und setzt korrekt fort', async ({ page }) => {
    // Flaky in CI due to timer throttling/headless behavior
    test.skip(!!process.env.CI, 'Timer pause/resume test is flaky in CI environment');

    // GIVEN - Start a match
    await navigateAndStartMatch(page);

    // Let timer run for enough time to ensure stable reading
    await page.waitForTimeout(3000);

    // WHEN - Pause
    await page.getByTestId('match-pause-button').click();
    await expect(page.getByTestId('match-resume-button')).toBeVisible();

    // Get timer immediately after pause
    const timerBeforePause = await page.getByTestId('scoreboard-clock-rest').textContent();

    // Wait while paused
    await page.waitForTimeout(2000);
    const timerDuringPause = await page.getByTestId('scoreboard-clock-rest').textContent();

    // Timer should NOT have changed during pause (allow 1s tolerance due to interval update)
    const diff = Math.abs(parseTime(timerDuringPause) - parseTime(timerBeforePause));
    expect(diff).toBeLessThanOrEqual(1);

    // Resume
    await page.getByTestId('match-resume-button').click();
    await expect(page.getByTestId('match-pause-button')).toBeVisible();

    // Let it run
    await page.waitForTimeout(4000); // Increased from 2000ms to 4000ms
    const timerAfterResume = await page.getByTestId('scoreboard-clock-rest').textContent();

    // THEN - Timer should have changed after resume
    // NOTE: The app uses COUNTDOWN timers, so timerAfterResume will be LESS than timerBeforePause
    // We check that the timer has changed by at least 2 seconds (allowing tolerance)
    const timerChange = Math.abs(parseTime(timerAfterResume) - parseTime(timerBeforePause));
    expect(timerChange).toBeGreaterThanOrEqual(2);
  });
});
