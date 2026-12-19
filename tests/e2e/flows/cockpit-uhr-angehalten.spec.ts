/**
 * E2E: angehaltene Uhr im Live-Cockpit am Laptop und am Handy (PR-06, Plan-Task 6.4; Projekte `desktop` und `mobile-md`).
 *
 * Szenarien: @AP-018 (gestrichelter Rahmen um Stand und Uhr in der Randfarbe der Bedien-Ränder, „angehalten seit …“, „Weiter“ ist die Haupttaste),
 * @AP-019 (Rahmen nur bei Pause im laufenden Abschnitt), @AP-022 („Weiter“ nimmt Rahmen und Hinweis weg), @AP-023 (Ansage „Uhr angehalten“).
 * Die Tafel springt nicht (gleiche Höhe) prüft `cockpit-tafel.spec.ts` (B1). Das zweite Gerät (@AP-020) prüft der Cloud-Test.
 */

import { test, expect } from '../helpers/test-fixtures';
import { mitSpielplan } from '../helpers/seedMatches';

/**
 * Generate a future date string (tomorrow) in YYYY-MM-DD format
 * This ensures tournaments are categorized as "upcoming" not "finished"
 */
function getFutureDate(): string {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return tomorrow.toISOString().split('T')[0];
}

/**
 * Create test tournament with dynamic future date
 * Must be called fresh each time to get current date
 */
function createTestTournament(einstellungen?: Record<string, unknown>) {
  const futureDate = getFutureDate();
  return mitSpielplan({
    id: 'e2e-test-tournament',
    status: 'published',
    sport: 'football',
    sportId: 'football-indoor', // Pflichtfeld im TournamentSchema (A-08f3b2)
    tournamentType: 'classic',
    mode: 'classic',
    numberOfFields: 1,
    numberOfTeams: 4,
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
    title: 'E2E Test Turnier',
    ageClass: 'U12',
    date: futureDate,
    timeSlot: '10:00 - 14:00',
    startDate: futureDate,
    startTime: '10:00',
    location: { name: 'Test-Halle' },
    // Spielregeln, die ein Test selbst braucht (Testdaten); ohne Angabe gelten die Vorgaben eines neuen Turniers
    ...(einstellungen ? { matchCockpitSettings: einstellungen } : {}),
    // Team-IDs als UUID (TeamIdSchema seit A-01)
    teams: [
      { id: '00000000-0000-4000-8000-0000000000e1', name: 'FC Test A' },
      { id: '00000000-0000-4000-8000-0000000000e2', name: 'FC Test B' },
      { id: '00000000-0000-4000-8000-0000000000e3', name: 'FC Test C' },
      { id: '00000000-0000-4000-8000-0000000000e4', name: 'FC Test D' },
    ],
    // matches: die Spiele erzeugt `mitSpielplan` (die Verwaltung erzeugt beim Öffnen keinen Plan, @W5-042)
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
}

test.describe('Angehaltene Uhr im Cockpit', () => {
  test.beforeEach(async ({ page, seedIndexedDB }, testInfo) => {
    test.skip(testInfo.project.name.includes('iPhone'), 'Skipping on iPhone due to Safe Area emulation issues');
    await seedIndexedDB({ tournaments: [createTestTournament()] });
    await expect(page.getByText('E2E Test Turnier')).toBeVisible({ timeout: 15000 });
    await page.getByText('E2E Test Turnier').click();
    await page.getByText('Live').first().click({ force: true });
    await expect(page.getByTestId('scoreboard')).toBeVisible({ timeout: 10000 });
  });

  test.afterEach(async ({ page }) => {
    try {
      await page.evaluate(() => { localStorage.removeItem('tournaments'); });
    } catch {
      // Aufräumfehler ignorieren (z. B. bei übersprungenem Test)
    }
  });

  test('@AP-018 [App] die Uhr steht: gestrichelter Rahmen in der Randfarbe der Bedien-Ränder um Stand und Uhr, „angehalten seit …“, „Weiter“ ist die Haupttaste', async ({ page }) => {
    await page.getByTestId('match-start-button').click();
    await expect(page.getByTestId('scoreboard-state')).toContainText('Live');
    await page.getByTestId('match-pause-button').click();
    await expect(page.getByTestId('scoreboard')).toHaveAttribute('data-zustand', 'angehalten');
    await expect(page.getByTestId('scoreboard-clock-label')).toContainText(/angehalten seit \d+:\d{2}/);
    const rahmen = page.getByTestId('scoreboard-rahmen');
    await expect(rahmen).toHaveCSS('outline-style', 'dashed');
    // Breite, Abstand und Radius über Probeelemente aus den Tokens (kein fester Wert im Test); der Abstand folgt der Rahmenbreite (Weg A)
    const mass = await page.evaluate(() => {
      const probe = document.createElement('span');
      probe.style.width = 'var(--border-width-medium)';
      probe.style.borderTopLeftRadius = 'var(--border-radius-md)';
      document.body.appendChild(probe);
      const stil = getComputedStyle(probe);
      const ergebnis = { breite: stil.width, radius: stil.borderTopLeftRadius };
      probe.remove();
      return ergebnis;
    });
    await expect(rahmen).toHaveCSS('outline-width', mass.breite);
    await expect(rahmen).toHaveCSS('outline-offset', mass.breite);
    await expect(rahmen).toHaveCSS('border-top-left-radius', mass.radius);
    // Farbe = --color-border-control, aufgelöst über ein Probeelement (kein fester Wert im Test)
    const erwartet = await page.evaluate(() => {
      const probe = document.createElement('span');
      probe.style.color = 'var(--color-border-control)';
      document.body.appendChild(probe);
      const farbe = getComputedStyle(probe).color;
      probe.remove();
      return farbe;
    });
    await expect(rahmen).toHaveCSS('outline-color', erwartet);
    // Stand und Uhr liegen im Rahmen
    const r = (await rahmen.boundingBox())!;
    for (const id of ['scoreboard-box-links', 'scoreboard-box-rechts', 'scoreboard-clock-rest']) {
      const b = (await page.getByTestId(id).boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(r.x - 1);
      expect(b.y).toBeGreaterThanOrEqual(r.y - 1);
      expect(b.x + b.width).toBeLessThanOrEqual(r.x + r.width + 1);
      expect(b.y + b.height).toBeLessThanOrEqual(r.y + r.height + 1);
    }
    await expect(page.getByTestId('match-resume-button')).toHaveAttribute('data-rolle', 'haupt');
  });

  test('@AP-019 vor dem Anpfiff und laufend steht kein Rahmen', async ({ page }) => {
    await expect(page.getByTestId('scoreboard')).toHaveAttribute('data-zustand', 'normal');
    await page.getByTestId('match-start-button').click();
    await expect(page.getByTestId('scoreboard-state')).toContainText('Live');
    await expect(page.getByTestId('scoreboard')).toHaveAttribute('data-zustand', 'normal');
    await expect(page.getByTestId('scoreboard-rahmen')).toHaveCSS('outline-style', 'none');
  });

  test('@AP-022 @AP-023 „Weiter“ nimmt Rahmen und Hinweis weg, die Ansage „Uhr angehalten“ steht nur bei angehaltener Uhr', async ({ page }) => {
    await page.getByTestId('match-start-button').click();
    await expect(page.getByTestId('scoreboard-state')).toContainText('Live');
    await expect(page.getByTestId('scoreboard-ansage')).toBeEmpty();
    await page.getByTestId('match-pause-button').click();
    await expect(page.getByTestId('scoreboard-ansage')).toHaveText('Uhr angehalten');
    await page.getByTestId('match-resume-button').click();
    await expect(page.getByTestId('scoreboard')).toHaveAttribute('data-zustand', 'normal');
    await expect(page.getByTestId('scoreboard-ansage')).toBeEmpty();
    await expect(page.getByText(/angehalten seit/)).toHaveCount(0);
    await expect(page.getByTestId('scoreboard-rahmen')).toHaveCSS('outline-style', 'none');
  });
});
