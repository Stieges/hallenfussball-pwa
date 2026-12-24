/**
 * E2E: „Spiel fortsetzen“ entfällt, sobald auf demselben Feld ein anderes Spiel angepfiffen ist (@SL-075 Z. 1, @AP-015).
 * Gleiche Daten wie cockpit-fortsetzen.spec.ts (Spiel 1 endet nach 2:00 von selbst mit 1:0); einziger Unterschied: Spiel 2 desselben Felds
 * steht in der Turnierkopie auf `running` (der Anpfiff kam von einem anderen Gerät an) oder noch auf `scheduled`.
 * Läuft auf dem Feld laut Kopie schon ein anderes Spiel, fragt der Anpfiff von Spiel 1 nach (@SL-290); diese Fälle wählen „Trotzdem anpfeifen“.
 * Bilder nur, wenn FOLGESPIEL_BILDER gesetzt ist.
 */
import type { Page } from '@playwright/test';
import { test, expect } from '../helpers/test-fixtures';
import { wartePicker } from '../helpers/cockpitNeu';

const ID = 'e2e-folgespiel-cup';
const TEAMS = ['f1', 'f2', 'f3', 'f4'].map((n) => `00000000-0000-4000-8000-0000000000${n}`);
const NAMEN = ['FC Nord', 'SV Süd', 'TSV Ost', 'FC West'];
const PAARE: Array<[number, number]> = [[0, 1], [2, 3]];

/** Ein Abschnitt zu 2 Minuten: das Spiel endet nach 2:00 von selbst. */
/** `folgespielStatus`: Stand von Spiel 2 (gleiches Feld) in der Turnierkopie des Geräts. */
/** `haengend`: ein drittes Spiel desselben Felds läuft laut Kopie schon länger (Anpfiff laut Server VOR Spiel 1, dessen Serverzeit die Kopie ebenfalls trägt: gleichartige Zeiten).
 *  `drittesSpaeter`: das dritte Spiel wurde NACH Spiel 1 angepfiffen; die Zeiten sind nicht gleichartig vergleichbar, Regel D sperrt über „läuft“ (Rückfall). */
function cup(folgespielStatus: 'scheduled' | 'running', haengend = false, drittesSpaeter = false) {
  const date = new Date(Date.now() + 86_400_000).toISOString().split('T')[0];
  return {
    id: ID, status: 'published', publishedAt: new Date().toISOString(), sport: 'football', sportId: 'football-indoor',
    tournamentType: 'classic', mode: 'classic', numberOfFields: 1, numberOfTeams: 4, numberOfGroups: 1, groupSystem: 'roundRobin',
    groupPhaseGameDuration: 2, groupPhaseBreakDuration: 2, gameDuration: 2, breakDuration: 2, gamePeriods: 1,
    placementLogic: ['points', 'goalDifference', 'goalsFor'], finals: { enabled: false }, isKidsTournament: false,
    hideScoresForPublic: false, hideRankingsForPublic: false, resultMode: 'goals', pointSystem: { win: 3, draw: 1, loss: 0 },
    title: 'Fortsetzen-Cup', ageClass: 'U12', date, timeSlot: '10:00 - 14:00', startDate: date, startTime: '10:00',
    location: { name: 'Test-Halle' },
    teams: TEAMS.map((id, i) => ({ id, name: NAMEN[i], group: 'A' })),
    matches: PAARE.map(([a, b], i) => ({
      id: `00000000-0000-4000-8000-0000000008${i + 10}`, matchNumber: i + 1, round: i + 1, field: 1, group: 'A', phase: 'groupStage',
      slotA: { kind: 'team', teamId: TEAMS[a] }, slotB: { kind: 'team', teamId: TEAMS[b] }, matchStatus: i === 1 ? folgespielStatus : 'scheduled',
      scheduledTime: `${date}T10:${String(i * 4).padStart(2, '0')}:00.000Z`,
      // Spiel 1 trägt nur im Fall „Spiel 3 hängt“ einen Anpfiff laut Server; im Fall „Spiel 3 später“ wird Spiel 1 erst im Cockpit angepfiffen (der Server kennt seinen
      // Anpfiff noch nicht): hätte es hier schon einen früheren Anpfiff, hinge Spiel 1 laut @SL-264/@SL-276 und das Cockpit zeigte statt dessen Spiel 3
      ...(haengend && !drittesSpaeter && i === 0 ? { actualStart: `${date}T10:05:00.000Z` } : {}),
    })).concat(haengend ? [{
      id: '00000000-0000-4000-8000-000000000899', matchNumber: 3, round: 3, field: 1, group: 'A', phase: 'groupStage',
      slotA: { kind: 'team', teamId: TEAMS[0] }, slotB: { kind: 'team', teamId: TEAMS[2] }, matchStatus: 'running',
      scheduledTime: `${date}T10:08:00.000Z`, actualStart: drittesSpaeter ? `${date}T10:20:00.000Z` : `${date}T09:50:00.000Z`,
    }] : []),
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
}

async function bild(page: Page, name: string, projekt: string): Promise<void> {
  const ordner = process.env.FOLGESPIEL_BILDER;
  if (ordner) { await page.screenshot({ path: `${ordner}/${name}-${projekt}.png` }); }
}

/** Spiel 1 anpfeifen, ein Tor für FC Nord, die Uhr bis zum Ablauf vorspulen: das Spiel endet von selbst mit 1:0.
 *  `offenesSpiel`: Nummer des Spiels, das auf dem Feld schon läuft; dann muss vor dem Anpfiff die Rückfrage kommen (@SL-290). */
async function endetVonSelbst(page: Page, offenesSpiel?: number): Promise<void> {
  await page.goto(`/#/tournament/${ID}/live`);
  await page.getByTestId('match-start-button').click({ timeout: 15000 });
  if (offenesSpiel !== undefined) {
    await expect(page.getByTestId('anpfiff-rueckfrage')).toContainText(`Spiel ${String(offenesSpiel)} läuft noch`);
    await page.clock.runFor(1100); // die eben geöffnete Frage nimmt noch keine Taste an (@SL-289)
    await page.getByTestId('anpfiff-rueckfrage-trotzdem').click();
  }
  await expect(page.getByTestId('match-pause-button')).toBeVisible();
  await page.getByTestId('goal-button-home').click();
  await expect(page.getByTestId('scoreboard-box-links')).toHaveText('1');
  await wartePicker(page);
  await page.keyboard.press('Escape');
  await page.clock.fastForward(125_000);
  await expect(page.getByTestId('scoreboard-state')).toContainText('Ende', { timeout: 10_000 });
  await expect(page.getByTestId('scoreboard-score')).toHaveText('1:0');
}

test.describe('Cockpit: kein „Spiel fortsetzen“ nach dem Anpfiff des Folgespiels (@SL-075, @AP-015)', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name.includes('iPhone'), 'Safe-Area-Emulation verdeckt Tasten (wie live-cockpit.spec.ts)');
    await page.clock.install();
  });

  test('@AP-015 Gegenbeispiel: Spiel 2 desselben Felds ist noch nicht angepfiffen → im Endstand steht „Spiel fortsetzen“', async ({ page, seedIndexedDB }, testInfo) => {
    await seedIndexedDB({ tournaments: [cup('scheduled')] });
    await endetVonSelbst(page);
    await expect(page.getByTestId('match-continue-button')).toHaveText(/Spiel fortsetzen/);
    await bild(page, 'folgespiel-nicht-angepfiffen', testInfo.project.name);
  });

  test('@SL-075 Z. 1 das nächste Spiel 2 auf demselben Feld ist schon angepfiffen, Spiel 1 vor 5 Sekunden beendet → kein „Spiel fortsetzen“, „Nächstes Spiel“ bleibt', async ({ page, seedIndexedDB }, testInfo) => {
    await seedIndexedDB({ tournaments: [cup('running')] });
    await endetVonSelbst(page, 2);
    await bild(page, 'folgespiel-laeuft', testInfo.project.name);
    await expect(page.getByTestId('match-next-button')).toBeVisible();
    await expect(page.getByTestId('match-continue-button')).toHaveCount(0);
  });

  test('[E2E] @SL-263 Z. 2 Spiel 3 wurde vor Spiel 1 angepfiffen und läuft vergessen noch, Spiel 1 vor 5 Sekunden beendet → „Spiel fortsetzen“ bleibt stehen', async ({ page, seedIndexedDB }, testInfo) => {
    await seedIndexedDB({ tournaments: [cup('scheduled', true)] });
    await endetVonSelbst(page, 3);
    await bild(page, 'folgespiel-haengend', testInfo.project.name);
    await expect(page.getByTestId('match-hanging-row')).toContainText('Spiel 3 ist noch offen'); // @SL-264 Z. 2: die Zeile steht, „Spiel fortsetzen“ bleibt erreichbar
    await expect(page.getByTestId('match-continue-button')).toHaveText(/Spiel fortsetzen/);
  });

  test('[E2E] @SL-263 Z. 3 Rückfall: Anpfiffe nicht vergleichbar (Spiel 1 nur Engine, Spiel 3 nur Server), Spiel 3 läuft, Spiel 1 vor 5 Sekunden beendet → „Spiel fortsetzen“ fehlt (gleichartige Anpfiffzeiten: [App] in ManagementTab.haengend/feldbindung)', async ({ page, seedIndexedDB }) => {
    await seedIndexedDB({ tournaments: [cup('scheduled', true, true)] });
    await endetVonSelbst(page, 3);
    await expect(page.getByTestId('match-next-button')).toBeVisible(); // Anker: Cockpit steht, erst dann zählt die Abwesenheit
    await expect(page.getByTestId('match-continue-button')).toHaveCount(0);
  });

  test('[E2E] @SL-276 Zeile 5: Spiel 3 hängt, Spiel 1 beendet und nicht mehr gehalten, Spiel 2 steht an: das Cockpit zeigt Spiel 2 zum Anpfiff, darüber die Zeile zu Spiel 3', async ({ page, seedIndexedDB }, testInfo) => {
    await seedIndexedDB({ tournaments: [cup('scheduled', true)] });
    await endetVonSelbst(page, 3);
    await page.clock.fastForward(31_000); // die 30 Sekunden des Endstands laufen ab, ohne „Weiter“
    await expect(page.getByTestId('match-start-button')).toBeVisible();
    await expect(page.getByTestId('match-hanging-row')).toContainText('Spiel 3 ist noch offen');
    await bild(page, 'spiel2-mit-zeile-zu-spiel3', testInfo.project.name);
  });
});
