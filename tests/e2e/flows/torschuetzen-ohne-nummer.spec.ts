/**
 * „ohne Nummer“ und Taste „Spielabbruch“ (hf-9ld9 PR1), offline als Gast (= Turnierleitung):
 *  - @ET-065: ein im Spielplan direkt eingetragenes Ergebnis steht im vorläufigen Endstand als „ohne Nummer“.
 *  - @EK-042 @EK-072: Korrektur mit „Sonstiges“ + Taste „Spielabbruch“ bringt keine Tore „ohne Nummer“ dazu.
 *  - @EK-010 Gegenbeispiel: dieselbe Erhöhung mit „Eingabefehler“ zählt ein Tor mehr.
 */
import type { Page } from '@playwright/test';
import { test, expect } from '../helpers/test-fixtures';
import { mitSpielplan } from '../helpers/seedMatches';

const TOURNAMENT = 'hf9ld9-ohne-nummer';
const TEAMS = ['FC Nord', 'SV Süd', 'TSV West', 'SC Ost'].map((name, i) => ({ id: `00000000-0000-4000-8000-000000009e0${String(i + 1)}`, name }));

function turnier(): Record<string, unknown> {
  const date = new Date(Date.now() - 86_400_000).toISOString().split('T')[0]; // gestern: keine Rückfrage „Spiel ist erst … geplant“
  return mitSpielplan({
    id: TOURNAMENT, status: 'published', sport: 'football', sportId: 'football-indoor', tournamentType: 'classic', mode: 'classic',
    numberOfFields: 1, numberOfTeams: 4, numberOfGroups: 1, groupSystem: 'roundRobin', finals: { enabled: false },
    groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, gameDuration: 10, breakDuration: 2, finalRoundDuration: 10,
    placementLogic: ['points', 'goalDifference', 'goalsFor'],
    isKidsTournament: false, hideScoresForPublic: false, hideRankingsForPublic: false, resultMode: 'goals',
    pointSystem: { win: 3, draw: 1, loss: 0 }, title: 'Hallencup Nord', ageClass: 'U12',
    date, timeSlot: '10:00 - 14:00', startDate: date, startTime: '10:00', location: { name: 'Halle Nord' },
    teams: TEAMS, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  });
}

const zeile = (page: Page) => page.getByRole('article', { name: /^Spiel 1:/ });
/** Am linken Rand (Uhrzeit) antippen: die Zeilenmitte ist die Stand-Spalte und öffnet direkt die Ergebnis-Eingabe. */
const oeffneAktionen = (page: Page) => zeile(page).click({ position: { x: 24, y: 24 } });

/** Nächstes offenes Spiel (Reihenfolge im Spielplan) antippen → „Ergebnis eintragen“ → Blatt „Endergebnis“. */
async function trageEin(page: Page, heim: number, gast: number): Promise<void> {
  await page.goto(`/#/tournament/${TOURNAMENT}/schedule`);
  await oeffneAktionen(page);
  await page.getByTestId('match-action-enterResult').click();
  const blatt = page.getByTestId('result-sheet');
  await blatt.getByTestId('result-sheet-score-home').fill(String(heim));
  await blatt.getByTestId('result-sheet-score-away').fill(String(gast));
  await blatt.getByTestId('result-sheet-save').click();
  await expect(blatt).toHaveCount(0, { timeout: 10_000 });
}

async function korrigiere(page: Page, heim: number, gast: number, grund: 'spielabbruch' | 'input_error'): Promise<void> {
  await page.goto(`/#/tournament/${TOURNAMENT}/schedule`);
  await oeffneAktionen(page);
  await page.getByTestId('match-action-correct').click();
  await page.getByTestId('cockpit-korrektur-home').fill(String(heim));
  await page.getByTestId('cockpit-korrektur-away').fill(String(gast));
  await page.getByTestId('cockpit-korrektur-weiter').click();
  if (grund === 'spielabbruch') {
    await page.getByTestId('result-entry-reason').selectOption('other');
    const taste = page.getByTestId('result-entry-abandoned');
    await expect(taste).toHaveText('Spielabbruch');
    const box = (await taste.boundingBox())!;
    expect(box.height, 'Taste ≥ 44 px').toBeGreaterThanOrEqual(44);
    expect(box.x >= 0 && box.x + box.width <= page.viewportSize()!.width, 'Taste im Bild').toBe(true);
    await taste.click();
    await expect(page.getByTestId('result-entry-note')).toHaveValue('Spielabbruch');
  } else {
    await page.getByTestId('result-entry-reason').selectOption(grund);
  }
  await page.getByTestId('result-entry-save').click();
  await expect(page.getByTestId('result-entry-reason-dialog')).toHaveCount(0);
  await expect(page.getByTestId('cockpit-korrektur-dialog')).toHaveCount(0);
}

async function oeffneEndstand(page: Page): Promise<void> {
  await page.goto(`/#/tournament/${TOURNAMENT}/standings`);
  await page.getByRole('tab', { name: 'Endstand' }).or(page.getByRole('button', { name: 'Endstand' })).first().click();
  await expect(page.getByTestId('final-scorers')).toBeVisible({ timeout: 15_000 });
}

const reihen = (page: Page) => page.getByTestId('final-scorer-row');

test.describe('hf-9ld9 „ohne Nummer“ und „Spielabbruch“', () => {
  test.beforeEach(async ({ seedIndexedDB }, testInfo) => {
    test.skip(!['mobile-md', 'desktop'].includes(testInfo.project.name), 'Handy 390 und PC');
    await seedIndexedDB({ tournaments: [turnier()] });
  });

  test('@ET-065 @EK-072 direkt 1:0 → „ohne Nummer“; „Spielabbruch“ auf 2:0 bringt kein Tor dazu', async ({ page }) => {
    await trageEin(page, 1, 0);
    await oeffneEndstand(page);
    await expect(reihen(page)).toHaveCount(1);
    await expect(reihen(page).first()).toContainText(/ohne Nummer – \D+1 Tor$/);

    await korrigiere(page, 2, 0, 'spielabbruch');
    await oeffneEndstand(page);
    await expect(reihen(page)).toHaveCount(1);
    await expect(reihen(page).first()).toContainText(/ohne Nummer – \D+1 Tor$/);
  });

  test('@EK-010 Gegenbeispiel: „Eingabefehler“ auf 2:0 → zwei Tore „ohne Nummer“', async ({ page }) => {
    await trageEin(page, 1, 0);
    await korrigiere(page, 2, 0, 'input_error');
    await oeffneEndstand(page);
    await expect(reihen(page)).toHaveCount(1);
    await expect(reihen(page).first()).toContainText(/ohne Nummer – \D+2 Tore$/);
  });
});
