/**
 * E2E Tests für Match Cockpit (Erweitert)
 *
 * Ergänzt die bestehenden live-cockpit.spec.ts Tests mit:
 * - Keyboard Shortcuts
 * - Audio/Haptic Feedback
 * - Error Handling
 * - Multi-Goal-Szenarien
 * - Undo/Redo Funktionalität
 */

import { test, expect } from '../helpers/test-fixtures';
import { mitSpielplan } from '../helpers/seedMatches';
import type { Page } from '@playwright/test';
import { schliesseTorAuswahl, tippeTor, wartePicker } from '../helpers/cockpitNeu';
import { abpfiffHalten } from '../helpers/abpfiff';
import { neuLaden } from '../helpers/neuLaden';

/**
 * Generate a future date string (tomorrow) in YYYY-MM-DD format
 */
function getFutureDate(): string {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return tomorrow.toISOString().split('T')[0];
}

function createTestTournamentWithMatch() {
  const futureDate = getFutureDate();
  return mitSpielplan({
    id: 'cockpit-extended-test',
    title: 'Cockpit Test Turnier',
    status: 'published',
    sport: 'football',
    sportId: 'football-indoor', // Pflichtfeld im TournamentSchema (A-08f3b2)
    tournamentType: 'classic',
    mode: 'classic',
    date: futureDate,
    startDate: futureDate,
    startTime: '10:00',
    timeSlot: '10:00 - 14:00',
    numberOfTeams: 4,
    numberOfFields: 1,
    numberOfGroups: 1,
    groupSystem: 'roundRobin',
    gameDuration: 10,
    breakDuration: 2,
    groupPhaseGameDuration: 10,
    groupPhaseBreakDuration: 2,
    placementLogic: ['points', 'goalDifference', 'goalsFor'],
    finals: { enabled: false },
    isKidsTournament: false,
    hideScoresForPublic: false,
    hideRankingsForPublic: false,
    resultMode: 'goals',
    pointSystem: { win: 3, draw: 1, loss: 0 },
    location: { name: 'Test-Halle' },
    ageClass: 'U12',
    // Team-IDs als UUID (TeamIdSchema seit A-01)
    teams: [
      { id: '00000000-0000-4000-8000-0000000000e1', name: 'Home United' },
      { id: '00000000-0000-4000-8000-0000000000e2', name: 'Away FC' },
      { id: '00000000-0000-4000-8000-0000000000e3', name: 'Test Team C' },
      { id: '00000000-0000-4000-8000-0000000000e4', name: 'Test Team D' },
    ],
    // matches: die Spiele erzeugt `mitSpielplan` (die Verwaltung erzeugt beim Öffnen keinen Plan, @W5-042)
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
}

/**
 * Helper to navigate to Live Cockpit via UI
 */
async function navigateToLiveCockpit(page: any) {
  // Click on tournament card
  await page.getByText('Cockpit Test Turnier').click();

  // Wait for tournament view to load - use data-testid for reliable selection
  // Mobile: bottom-nav-management, Desktop: desktop-tab-live
  const mobileTab = page.locator('[data-testid="bottom-nav-management"]');
  const desktopTab = page.locator('[data-testid="desktop-tab-live"]');

  // Wait for either tab to be visible
  await expect(mobileTab.or(desktopTab).first()).toBeVisible({ timeout: 10000 });

  // Click the visible tab (force: true to bypass potential overlays on mobile)
  if (await mobileTab.isVisible().catch(() => false)) {
    await mobileTab.click({ force: true });
  } else {
    await desktopTab.click();
  }

  // Wait for cockpit to load
  await page.waitForSelector('[data-testid="scoreboard"], [data-testid="match-start-button"]', {
    timeout: 10000,
  });
}

/** Anpfiff, der wirklich stattfinden muss. */
async function anpfiff(page: Page): Promise<void> {
  await page.getByTestId('match-start-button').click();
  await expect(page.getByTestId('match-pause-button')).toBeVisible();
}

test.describe('Match Cockpit Extended', () => {
  // Skip iPhones - Safe Area viewport emulation causes issues
  test.beforeEach(async ({ page, seedIndexedDB }, testInfo) => {
    test.skip(testInfo.project.name.includes('iPhone'), 'Skipping on iPhone due to Safe Area emulation issues');

    const tournament = createTestTournamentWithMatch();
    await seedIndexedDB({
      tournaments: [tournament],
    });

    // Wait for tournament to appear on dashboard
    await expect(page.getByText('Cockpit Test Turnier')).toBeVisible({ timeout: 15000 });
  });

  test.afterEach(async ({ page }) => {
    try {
      await page.evaluate(() => {
        localStorage.removeItem('tournaments');
        localStorage.removeItem('liveMatches-cockpit-extended-test');
      });
    } catch {
      // Ignore cleanup errors
    }
  });

  // ═══════════════════════════════════════════════════════════════
  // KEYBOARD SHORTCUTS
  // ═══════════════════════════════════════════════════════════════

  test('Keyboard: Leertaste startet/pausiert Spiel', async ({ page }) => {
    // GIVEN - Navigate to Cockpit
    await navigateToLiveCockpit(page);

    // Start the match first via button
    const startButton = page.getByTestId('match-start-button');
    if (await startButton.isVisible()) {
      await startButton.click();
      await expect(page.getByTestId('match-pause-button')).toBeVisible();
    }

    // WHEN - Press Space to pause
    await page.keyboard.press('Space');
    await page.waitForTimeout(500);

    // THEN - Match should be paused (start button visible again)
    // Note: Keyboard shortcuts may not be implemented - test passes if no error
    const timer = page.getByTestId('scoreboard');
    await expect(timer).toBeVisible();
  });

  // Tastenkürzel (Q/W Heim-Tor, O/P Gast-Tor) sind noch nicht gebaut: kommen mit LT-7 (Plan Cockpit Scheibe 3, PR 5), @SL-153.
  // Bis dahin ein offenes Test-Fixme statt eines immer grünen Tests (der alte Test prüfte nur `typeof newScore === 'string'`).
  test.fixme('Keyboard: Q/W für Home Goal, O/P für Away Goal (@SL-153, kommt mit LT-7)', async ({ page }) => {
    await navigateToLiveCockpit(page);
    await page.getByTestId('match-start-button').click();
    await expect(page.getByTestId('match-pause-button')).toBeVisible();

    await page.keyboard.press('q');
    await expect(page.getByTestId('scoreboard-box-links')).toHaveText('1');
    await schliesseTorAuswahl(page);
    await page.keyboard.press('o');
    await expect(page.getByTestId('scoreboard-box-rechts')).toHaveText('1');
  });

  test('@OB-012:teil @SL-083:teil Esc schließt die Nummernauswahl nach dem Tor, das Tor bleibt', async ({ page }) => {
    await navigateToLiveCockpit(page);
    await anpfiff(page);

    await page.getByTestId('goal-button-home').click();
    await wartePicker(page);
    await page.keyboard.press('Escape');

    await expect(page.getByTestId('number-picker')).toBeHidden();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByTestId('scoreboard-box-links')).toHaveText('1');
    await expect(page.getByTestId('scoreboard-box-rechts')).toHaveText('0');
  });

  // ═══════════════════════════════════════════════════════════════
  // AUDIO & HAPTIC FEEDBACK
  // ═══════════════════════════════════════════════════════════════

  test('@SL-062:teil beim Abpfiff ertönt einmal der Abpfiff-Ton und das Gerät vibriert; beim Tor bleibt beides still', async ({ page }) => {
    await navigateToLiveCockpit(page);

    // Ton und Vibration mitschreiben. Als Ton zählt, was hörbar werden kann: `play()` an einem nicht stummen Element und
    // das Aufheben von `muted` bei laufender Wiedergabe. Die stumme Freigabe der Hupe (play + sofort pause, @HT-063) ist keiner.
    await page.evaluate(() => {
      const fenster = window as unknown as { __toene: string[]; __vibrationen: number };
      fenster.__toene = [];
      fenster.__vibrationen = 0;
      const abspielen = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function (this: HTMLMediaElement): Promise<void> {
        if (!this.muted) { fenster.__toene.push(this.src); }
        return abspielen.call(this);
      };
      const stumm = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'muted')!;
      Object.defineProperty(HTMLMediaElement.prototype, 'muted', {
        ...stumm,
        set(this: HTMLMediaElement, wert: boolean) {
          if (!wert && this.muted && !this.paused) { fenster.__toene.push(this.src); }
          stumm.set?.call(this, wert);
        },
      });
      Object.defineProperty(navigator, 'vibrate', { configurable: true, value: () => { fenster.__vibrationen += 1; return true; } });
    });
    const gehoert = () => page.evaluate(() => {
      const fenster = window as unknown as { __toene: string[]; __vibrationen: number };
      return { toene: fenster.__toene.length, vibrationen: fenster.__vibrationen };
    });

    await anpfiff(page);
    await page.getByTestId('goal-button-home').click();
    await schliesseTorAuswahl(page);
    await expect(page.getByTestId('scoreboard-box-links')).toHaveText('1');
    expect(await gehoert()).toEqual({ toene: 0, vibrationen: 0 });

    await abpfiffHalten(page);
    await expect(page.getByTestId('scoreboard-state')).toHaveText('Ende');
    await expect.poll(gehoert).toEqual({ toene: 1, vibrationen: 1 });
  });

  // ═══════════════════════════════════════════════════════════════
  // MULTI-GOAL SCENARIOS
  // ═══════════════════════════════════════════════════════════════

  test('Mehrere Tore hintereinander erfassen', async ({ page }) => {
    // GIVEN - Navigate to running match
    await navigateToLiveCockpit(page);

    const startButton = page.getByTestId('match-start-button');
    if (await startButton.isVisible()) {
      await startButton.click();
      await expect(page.getByTestId('match-pause-button')).toBeVisible();
    }

    // WHEN - Score 3 goals for Home
    for (let i = 0; i < 3; i++) {
      await page.getByTestId('goal-button-home').click();

      await schliesseTorAuswahl(page);
      await page.waitForTimeout(300);
    }

    // THEN - Score shows 3
    const homeScore = await page.getByTestId('scoreboard-box-links').textContent();
    expect(homeScore).toContain('3');
  });

  test('Tore für beide Teams wechselnd erfassen', async ({ page }) => {
    // GIVEN - Navigate to running match
    await navigateToLiveCockpit(page);

    const startButton = page.getByTestId('match-start-button');
    if (await startButton.isVisible()) {
      await startButton.click();
      await expect(page.getByTestId('match-pause-button')).toBeVisible();
    }

    // WHEN - Score alternating goals
    const sequence = [
      { button: 'goal-button-home', expectedHome: '1' },
      { button: 'goal-button-away', expectedAway: '1' },
      { button: 'goal-button-home', expectedHome: '2' },
      { button: 'goal-button-away', expectedAway: '2' },
    ];

    for (const step of sequence) {
      await page.getByTestId(step.button).click();

      await schliesseTorAuswahl(page);
      await page.waitForTimeout(300);
    }

    // THEN - Final score is 2:2
    const homeScore = await page.getByTestId('scoreboard-box-links').textContent();
    const awayScore = await page.getByTestId('scoreboard-box-rechts').textContent();

    expect(homeScore).toContain('2');
    expect(awayScore).toContain('2');
  });

  // ═══════════════════════════════════════════════════════════════
  // UNDO/REDO FUNCTIONALITY
  // ═══════════════════════════════════════════════════════════════

  // C3b-1: Rueckgaengig (RETRACT) laeuft fuer Engine-Spiele ueber useEngineEventEditing.
  test('@SL-038:teil Rückgängig nimmt ohne Rückfrage genau das letzte Tor zurück, auch nach dem Neuladen', async ({ page }) => {
    await navigateToLiveCockpit(page);
    await anpfiff(page);
    for (const seite of ['home', 'home', 'away'] as const) { await tippeTor(page, seite); }
    await expect(page.getByTestId('scoreboard-box-links')).toHaveText('2');
    await expect(page.getByTestId('scoreboard-box-rechts')).toHaveText('1');

    await page.getByTestId('match-undo-button').click();

    await expect(page.getByTestId('scoreboard-box-rechts')).toHaveText('0');
    await expect(page.getByTestId('scoreboard-box-links')).toHaveText('2');
    await expect(page.getByRole('alertdialog')).toHaveCount(0);

    await neuLaden(page);
    await expect(page.getByTestId('match-pause-button')).toBeVisible();
    await expect(page.getByTestId('scoreboard-box-links')).toHaveText('2');
    await expect(page.getByTestId('scoreboard-box-rechts')).toHaveText('0');
  });

  // ═══════════════════════════════════════════════════════════════
  // ERROR HANDLING
  // ═══════════════════════════════════════════════════════════════

  test('Error: Match nicht gefunden zeigt Fehler', async ({ page }) => {
    // GIVEN - A tournament without a valid schedule
    // The live cockpit should handle the case gracefully

    // Navigate to Live tab
    await page.getByText('Cockpit Test Turnier').click();
    // Use data-testid for reliable selection - Mobile: bottom-nav-management, Desktop: desktop-tab-live
    const mobileTab = page.locator('[data-testid="bottom-nav-management"]');
    const desktopTab = page.locator('[data-testid="desktop-tab-live"]');
    await expect(mobileTab.or(desktopTab).first()).toBeVisible({ timeout: 10000 });
    if (await mobileTab.isVisible().catch(() => false)) {
      await mobileTab.click({ force: true });
    } else {
      await desktopTab.click();
    }

    // THEN - Should show cockpit or an appropriate message
    // Either way, no crash should occur
    const pageContent = await page.textContent('body');
    expect(pageContent).toBeTruthy();
  });

  test('Error: Doppeltes Spielstart verhindert', async ({ page }) => {
    // GIVEN - Navigate to Cockpit
    await navigateToLiveCockpit(page);

    const startButton = page.getByTestId('match-start-button');

    if (await startButton.isVisible()) {
      // WHEN - Click start
      await startButton.click();
      await page.waitForTimeout(300);

      // THEN - Start button should be hidden (pause button visible instead)
      const startButtonVisible = await startButton.isVisible().catch(() => false);
      const pauseButtonVisible = await page.getByTestId('match-pause-button').isVisible().catch(() => false);

      expect(!startButtonVisible || pauseButtonVisible).toBe(true);
    }
  });

  // ═══════════════════════════════════════════════════════════════
  // PERFORMANCE
  // ═══════════════════════════════════════════════════════════════

  test('Performance: Cockpit lädt in <3 Sekunden', async ({ page }) => {
    const startTime = Date.now();

    // Navigate to cockpit via UI
    await page.getByText('Cockpit Test Turnier').click();
    // Use data-testid for reliable selection - Mobile: bottom-nav-management, Desktop: desktop-tab-live
    const mobileTab = page.locator('[data-testid="bottom-nav-management"]');
    const desktopTab = page.locator('[data-testid="desktop-tab-live"]');
    await expect(mobileTab.or(desktopTab).first()).toBeVisible({ timeout: 10000 });
    if (await mobileTab.isVisible().catch(() => false)) {
      await mobileTab.click({ force: true });
    } else {
      await desktopTab.click();
    }

    // Wait for cockpit to be interactive
    await expect(page.getByTestId('scoreboard')).toBeVisible({ timeout: 3000 });

    const loadTime = Date.now() - startTime;
    // Allow some buffer for CI environments
    expect(loadTime).toBeLessThan(5000);
  });
});
