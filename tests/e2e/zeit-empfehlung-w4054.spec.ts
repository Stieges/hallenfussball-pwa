/**
 * @W4-054: Die Zeit-Empfehlung nennt die Dauer des Spielplans, der nach dem Übernehmen entsteht – im echten Assistenten,
 * am Handy (390 px).
 */
import { test, expect } from './helpers/test-fixtures';
import { buildVisualTournament } from './visual/helpers';

const ID = 'w4054-turnier';
const TEAMS = Array.from({ length: 8 }, (_, i) => ({
  id: `00000000-0000-4000-8000-0000000000d${String(i + 1)}`,
  name: `Team ${String(i + 1)}`,
  group: i % 2 === 0 ? 'A' : 'B',
}));

const entwurf = () => buildVisualTournament({
  id: ID,
  title: 'Hallencup Zeitrahmen',
  matches: [],
  extra: {
    status: 'draft', lastVisitedStep: 3, teams: TEAMS, numberOfTeams: 8, numberOfGroups: 2, numberOfFields: 2,
    groupSystem: 'groupsAndFinals', finalsConfig: { preset: 'top-4' }, minRestSlots: 1,
    groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, finalRoundGameDuration: 10, finalRoundBreakDuration: 2,
    breakBetweenPhases: 5,
  },
});

test('@W4-054 2 Stunden reichen nicht: Karte und Schätzung nennen 2 Std. 10 Minuten', async ({ page, seedIndexedDB }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedIndexedDB({ tournaments: [entwurf()] });
  await page.goto(`/#/tournament/${ID}/edit?step=3`);
  await page.getByRole('button', { name: /Smart-Konfiguration/ }).click();

  await page.locator('#available-hours').fill('2');
  await page.locator('#available-minutes').fill('0');
  const haken = page.locator('#smart-config-panel input[type="checkbox"]');
  for (const nr of [1, 2, 3]) { await haken.nth(nr).check(); }
  await page.getByRole('button', { name: 'Optimale Konfiguration berechnen' }).click();

  await expect(page.getByTestId('smart-config-duration')).toHaveText('Turnierdauer: 2 Std. 10 Minuten');
  await expect(page.getByTestId('smart-config-teams-short')).toContainText('Die Zeit reicht mit 8 Teams nicht');

  await page.getByRole('button', { name: 'Empfohlene Konfiguration übernehmen' }).click();
  await expect(page.getByTestId('smart-config-applied')).toBeVisible();
  await expect(page.getByTestId('duration-estimate')).toContainText('2 Std. 10 Minuten');
});
