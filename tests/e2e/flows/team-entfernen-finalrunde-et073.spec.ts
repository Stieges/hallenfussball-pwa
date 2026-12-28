/**
 * @ET-073 Ein Team in der Finalrunde lässt sich nicht entfernen (offline, Gast): Reiter „Teams“ der Verwaltung.
 * @ET-077 dasselbe bei laufendem Finale. @ET-076 im selben Turnier: offene Gruppenspiele eines Teams ohne Finalrundenspiel.
 */
import { test, expect } from '../helpers/test-fixtures';

const NORD = '00000000-0000-4000-8000-0000000000e1';
const MITTE = '00000000-0000-4000-8000-0000000000e2';
const SUED = '00000000-0000-4000-8000-0000000000e3';
const WEST = '00000000-0000-4000-8000-0000000000e4';
const TOURNAMENT = 'et073-team-entfernen';

function turnier(finale: Record<string, unknown> = { matchStatus: 'scheduled' }): Record<string, unknown> {
  const date = new Date().toISOString().split('T')[0];
  const spiel = (nr: number, a: string, b: string, extra: Record<string, unknown>) => ({
    id: `00000000-0000-4000-8000-0000000103a${String(nr)}`, round: nr, field: 1, teamA: a, teamB: b,
    slotA: { kind: 'team', teamId: a }, slotB: { kind: 'team', teamId: b },
    scheduledTime: `${date}T10:00:00.000Z`, time: '10:00', ...extra,
  });
  return {
    id: TOURNAMENT, status: 'published', sport: 'football', sportId: 'football-indoor', tournamentType: 'classic', mode: 'classic',
    numberOfFields: 1, numberOfTeams: 4, numberOfGroups: 1, groupSystem: 'groupsAndFinals',
    groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, gameDuration: 10, breakDuration: 2,
    placementLogic: ['points', 'goalDifference', 'goalsFor'], finals: { enabled: true },
    finalsConfig: { preset: 'final-only', tiebreaker: 'shootout' },
    isKidsTournament: false, hideScoresForPublic: false, hideRankingsForPublic: false, resultMode: 'goals',
    pointSystem: { win: 3, draw: 1, loss: 0 }, title: 'Hallencup Nord', ageClass: 'U12',
    date, timeSlot: '10:00 - 14:00', startDate: date, startTime: '10:00', location: { name: 'Halle Nord' },
    teams: [{ id: NORD, name: 'FC Nord' }, { id: MITTE, name: 'SG Mitte' }, { id: SUED, name: 'SV Süd' }, { id: WEST, name: 'TSV West' }],
    matches: [
      spiel(1, SUED, NORD, { matchStatus: 'finished', scoreA: 0, scoreB: 2 }),
      spiel(2, SUED, WEST, { matchStatus: 'scheduled' }),
      spiel(3, SUED, MITTE, { matchStatus: 'scheduled' }),
      spiel(4, NORD, MITTE, { ...finale, isFinal: true, finalType: 'final', label: 'Finale' }),
    ],
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
}

test.describe('@ET-073 @ET-076 Team entfernen in der Verwaltung (offline)', () => {
  test.beforeEach(async ({ seedIndexedDB, page }) => {
    await seedIndexedDB({ tournaments: [turnier()] });
    await page.goto(`/#/tournament/${TOURNAMENT}/teams`);
  });

  test('@ET-073 FC Nord steht im Finale: die App sagt warum und entfernt nicht', async ({ page }) => {
    await page.getByTestId(`team-expand-toggle-${NORD}`).click();
    await page.getByTestId(`team-delete-button-${NORD}`).click();

    const dialog = page.getByTestId('team-removal-blocked-dialog');
    await expect(dialog).toContainText('FC Nord steht in der Finalrunde und kann nicht entfernt werden.');
    await expect(dialog).toContainText('werte das Spiel im Spielplan als „nicht angetreten“');
    const schliessen = page.getByTestId('team-removal-blocked-close');
    await expect(schliessen).toBeFocused();
    expect((await schliessen.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId(`team-card-${NORD}`)).toBeVisible();
  });

  test('@ET-076 SV Süd: vor dem Entfernen steht, dass die offenen Spiele nicht zurückkommen', async ({ page }) => {
    await page.getByTestId(`team-expand-toggle-${SUED}`).click();
    await page.getByTestId(`team-delete-button-${SUED}`).click();

    await expect(page.getByTestId('team-delete-dialog')).toContainText(
      '1 gespieltes Spiel bleibt erhalten. 2 offene Spiele werden gelöscht. Sie kommen nicht zurück, auch wenn du SV Süd wiederherstellst.',
    );
  });

  test('@ET-077 läuft das Finale, nennt der Dialog den Weg über das Beenden', async ({ seedIndexedDB, page }) => {
    const running = { matchStatus: 'running', scoreA: 1, scoreB: 0, timerStartTime: new Date().toISOString(), timerElapsedSeconds: 0 };
    await seedIndexedDB({ tournaments: [turnier(running)] });
    await page.goto(`/#/tournament/${TOURNAMENT}/teams`);
    await page.getByTestId(`team-expand-toggle-${NORD}`).click();
    await page.getByTestId(`team-delete-button-${NORD}`).click();

    await expect(page.getByTestId('team-removal-blocked-dialog')).toContainText(
      'Das Spiel läuft gerade. Spielt FC Nord nicht weiter, beende es mit „Spiel beenden und Ergebnis eintragen“.',
    );
  });
});
