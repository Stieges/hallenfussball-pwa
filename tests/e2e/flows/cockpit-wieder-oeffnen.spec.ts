/**
 * E2E: „Wieder öffnen“ der Turnierleitung im Cockpit (Korrektur-Paket PR E, T11a; @SL-075 Regel D, @FU-133, @AP-015; Abgrenzung @EK-061).
 * Ablauf (Uhr vorgespult mit `page.clock`): Anpfiff -> Tor FC Nord -> nach 1:00 von Hand abgepfiffen -> nach mehr als 30 Sekunden ist „Spiel fortsetzen“
 * weg, die Turnierleitung (lokales Gerät) hat „Wieder öffnen“ -> Dialog mit Pflicht-Grund -> das Spiel läuft mit 1:0 und der Restzeit von vorher weiter.
 * Bilder nur, wenn WIEDER_OEFFNEN_BILDER gesetzt ist (mit WIEDER_OEFFNEN_DUNKEL=1 im dunklen Farbschema) (Handy 390 × 844, Tablet 820 × 1180, Laptop 1440 × 900).
 */
import type { Page } from '@playwright/test';
import { test, expect } from '../helpers/test-fixtures';
import { wartePicker } from '../helpers/cockpitNeu';
import { abpfiffHalten } from '../helpers/abpfiff';

const ID = 'e2e-wieder-oeffnen-cup';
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
    title: 'Wieder-öffnen-Cup', ageClass: 'U12', date, timeSlot: '10:00 - 14:00', startDate: date, startTime: '10:00',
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

const GROESSEN = [{ name: 'handy-390', width: 390, height: 844 }, { name: 'tablet-820', width: 820, height: 1180 }, { name: 'laptop-1440', width: 1440, height: 900 }] as const;

async function bild(page: Page, name: string, groesse: string): Promise<void> {
  const ordner = process.env.WIEDER_OEFFNEN_BILDER;
  if (!ordner) { return; }
  // Erst nach dem Ende der Einblendungen (endliche Animationen), sonst scheint die Tafel durch den Dialog (Review PR #656, K4)
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
    .map((a) => a.finished.catch(() => undefined))));
  await page.screenshot({ path: `${ordner}/${name}-${groesse}.png` });
}

/**
 * Nach den 30 Sekunden zeigt das Cockpit das nächste Spiel; die Turnierleitung ruft Spiel 1 über den Spielplan wieder auf (@SL-292): Tipp auf die Karte,
 * „Wieder öffnen“ im Aktionsblatt führt per Route ins Cockpit von Spiel 1 (`?matchId=`), das Cockpit springt nicht weiter.
 */
async function zeigeSpiel1(page: Page, groesse: string, mitWiederOeffnen = true): Promise<void> {
  await page.evaluate((id) => { window.location.hash = `#/tournament/${id}/schedule`; }, ID);
  const karte = page.locator('[data-match-card]:visible', { hasText: NAMEN[0] }).first(); // Spiel 1: FC Nord gegen SV Süd
  await expect(karte).toBeVisible({ timeout: 15_000 });
  await karte.getByText(NAMEN[0]).first().click();
  const blatt = page.getByTestId('match-action-menu');
  await expect(blatt).toBeVisible();
  if (!mitWiederOeffnen) {
    await expect(page.getByTestId('match-action-reopen')).toHaveCount(0);
    await expect(page.getByTestId('match-action-correct')).toBeVisible(); // „Korrigieren“ und „Protokoll“ bleiben (@SL-292 Zeile 2)
    await expect(page.getByTestId('match-action-protocol')).toBeVisible();
    await bild(page, 'spielplan-blatt-gesperrt', groesse);
    return;
  }
  await bild(page, 'spielplan-blatt-wieder-oeffnen', groesse);
  await page.getByTestId('match-action-reopen').click();
  await expect(page).toHaveURL(/\/live/);
  await expect(page.getByTestId('scoreboard-state')).toContainText('Ende');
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

test.describe('Cockpit: Wieder öffnen der Turnierleitung (PR E)', () => {
  test.beforeEach(async ({ page, seedIndexedDB }, testInfo) => {
    test.skip(testInfo.project.name.includes('iPhone'), 'Safe-Area-Emulation verdeckt Tasten (wie live-cockpit.spec.ts)');
    if (process.env.WIEDER_OEFFNEN_DUNKEL) { await page.emulateMedia({ colorScheme: 'dark' }); }
    await page.clock.install();
    await seedIndexedDB({ tournaments: [cup()] });
  });

  for (const g of GROESSEN) {
    test(`[E2E] @FU-133 / @SL-075 ${g.name}: 40 s nach dem Abpfiff von Hand gibt es „Wieder öffnen“ statt „Spiel fortsetzen“; ohne Grund geht es nicht, mit Grund läuft das Spiel mit 1:0 weiter`, async ({ page }) => {
      await page.setViewportSize({ width: g.width, height: g.height });
      await vonHandAbgepfiffen(page);
      await page.clock.fastForward(40_000);
      await zeigeSpiel1(page, g.name);
      await expect(page.getByTestId('match-continue-button')).toHaveCount(0);
      await bild(page, 'endstand-mit-wieder-oeffnen', g.name);
      await expect(page.getByTestId('match-reopen-button')).toHaveText(/Wieder öffnen/);
      await page.getByTestId('match-reopen-button').click();
      const dialog = page.getByTestId('reopen-dialog');
      await expect(dialog).toBeVisible();
      await bild(page, 'dialog-grund', g.name);
      await dialog.getByTestId('reopen-apply').click();
      await expect(dialog.getByTestId('reopen-reason-error')).toBeVisible();
      await bild(page, 'dialog-grund-fehlt', g.name);
      await dialog.getByTestId('reopen-reason').selectOption('input_error');
      await dialog.getByTestId('reopen-apply').click();
      await expect(dialog).toHaveCount(0);
      await expect(page.getByTestId('scoreboard-state')).toContainText('Live');
      await expect(page.getByTestId('scoreboard-score')).toHaveText('1:0');
      await expect(page.getByTestId('match-pause-button')).toBeVisible();
      await bild(page, 'wieder-offen', g.name);
    });
  }

  for (const g of GROESSEN) {
    test(`[E2E] @FU-133 Zeile 2 ${g.name}: ist nach dem Spiel auf demselben Feld schon ein anderes angepfiffen, fehlt „Wieder öffnen“ im Spielplan-Blatt`, async ({ page }) => {
      await page.setViewportSize({ width: g.width, height: g.height });
      await vonHandAbgepfiffen(page);
      await page.clock.fastForward(40_000);
      // Das Cockpit zeigt jetzt Spiel 2: anpfeifen
      await page.getByTestId('match-start-button').click({ timeout: 15000 });
      await expect(page.getByTestId('match-pause-button')).toBeVisible();
      // @SL-292 Zeile 2: nach Spiel 1 ist auf Feld 1 Spiel 2 angepfiffen – das Blatt von Spiel 1 bietet „Wieder öffnen“ nicht an, nennt aber „Korrigieren“ und „Protokoll“
      await zeigeSpiel1(page, g.name, false);
    });
  }

  test('[E2E] @SL-075 innerhalb der 30 Sekunden steht „Spiel fortsetzen“ da, „Wieder öffnen“ erst danach', async ({ page }) => {
    await vonHandAbgepfiffen(page);
    await expect(page.getByTestId('match-continue-button')).toBeVisible();
    await expect(page.getByTestId('match-reopen-button')).toHaveCount(0);
    await page.clock.fastForward(31_000);
    await zeigeSpiel1(page, 'einzeln');
    await expect(page.getByTestId('match-continue-button')).toHaveCount(0);
    await expect(page.getByTestId('match-reopen-button')).toBeVisible();
  });
});
