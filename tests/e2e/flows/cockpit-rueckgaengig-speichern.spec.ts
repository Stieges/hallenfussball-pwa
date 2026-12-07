/**
 * E2E: „Rückgängig“ wartet aufs Speichern (PR-7, Entscheidung E; @SL-260, @SL-261, @SL-067).
 * Ablauf: Anpfiff -> Foul bei 3:00 -> Tor FC Nord (1:0) -> „Rückgängig“ sofort danach: Die Leiste zeigt „wird zurückgenommen …“
 * (`match-undo-pending`, mindestens 0,5 s), das Tor ist zurückgenommen (0:0), Anpfiff und Foul bleiben, das Spiel läuft weiter.
 * Gegenbeispiel @SL-261: 10 Sekunden nach dem Anpfiff nimmt „Rückgängig“ das Foul zurück, nie den Anpfiff.
 * Die Verzögerung des Speicherns um 400 ms ist in den Ebenen `[Engine]` und `[App]` geprüft (Vitest); hier läuft die echte Oberfläche.
 * Bilder nur, wenn RUECKGAENGIG_BILDER gesetzt ist.
 */
import type { Page } from '@playwright/test';
import { test, expect } from '../helpers/test-fixtures';
import { tippeTor } from '../helpers/cockpitNeu';

const ID = 'e2e-rueckgaengig-cup';
const TEAMS = ['f1', 'f2', 'f3', 'f4'].map((n) => `00000000-0000-4000-8000-0000000000${n}`);
const NAMEN = ['FC Nord', 'SV Süd', 'TSV Ost', 'FC West'];
const PAARE: Array<[number, number]> = [[0, 1], [2, 3]];

function cup() {
  const date = new Date(Date.now() + 86_400_000).toISOString().split('T')[0];
  return {
    id: ID, status: 'published', publishedAt: new Date().toISOString(), sport: 'football', sportId: 'football-indoor',
    tournamentType: 'classic', mode: 'classic', numberOfFields: 1, numberOfTeams: 4, numberOfGroups: 1, groupSystem: 'roundRobin',
    groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, gameDuration: 10, breakDuration: 2, gamePeriods: 1,
    placementLogic: ['points', 'goalDifference', 'goalsFor'], finals: { enabled: false }, isKidsTournament: false,
    hideScoresForPublic: false, hideRankingsForPublic: false, resultMode: 'goals', pointSystem: { win: 3, draw: 1, loss: 0 },
    title: 'Rückgängig-Cup', ageClass: 'U12', date, timeSlot: '10:00 - 14:00', startDate: date, startTime: '10:00',
    location: { name: 'Test-Halle' },
    teams: TEAMS.map((id, i) => ({ id, name: NAMEN[i], group: 'A' })),
    matches: PAARE.map(([a, b], i) => ({
      id: `00000000-0000-4000-8000-0000000009${i + 10}`, matchNumber: i + 1, round: i + 1, field: 1, group: 'A', phase: 'groupStage',
      slotA: { kind: 'team', teamId: TEAMS[a] }, slotB: { kind: 'team', teamId: TEAMS[b] }, matchStatus: 'scheduled',
      scheduledTime: `${date}T10:${String(i * 12).padStart(2, '0')}:00.000Z`,
    })),
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
}

async function bild(page: Page, name: string, projekt: string, breite?: { width: number; height: number }): Promise<void> {
  const ordner = process.env.RUECKGAENGIG_BILDER;
  if (!ordner) { return; }
  if (breite) { await page.setViewportSize(breite); }
  await page.screenshot({ path: `${ordner}/${name}-${projekt}.png` });
}

async function anpfiff(page: Page): Promise<void> {
  await page.goto(`/#/tournament/${ID}/live`);
  await page.getByTestId('match-start-button').click({ timeout: 15000 });
  await expect(page.getByTestId('match-pause-button')).toBeVisible();
}

async function foul(page: Page): Promise<void> {
  await page.getByTestId('foul-button-away').click();
  await expect(page.getByTestId('match-undo-button')).toBeEnabled();
}

test.describe('Cockpit: Rückgängig wartet aufs Speichern (PR-7)', () => {
  test.beforeEach(async ({ page, seedIndexedDB }, testInfo) => {
    test.skip(testInfo.project.name.includes('iPhone'), 'Safe-Area-Emulation verdeckt Tasten (wie live-cockpit.spec.ts)');
    await page.clock.install();
    await seedIndexedDB({ tournaments: [cup()] });
  });

  test('@SL-260 Tor, sofort Rückgängig: „wird zurückgenommen …“ steht da, danach 0:0, Spiel läuft weiter', async ({ page }, testInfo) => {
    await anpfiff(page);
    await page.clock.fastForward(180_000);
    await foul(page);
    await tippeTor(page, 'home');
    await expect(page.getByTestId('scoreboard-score')).toHaveText('1:0');
    await page.getByTestId('match-undo-button').click();
    await expect(page.getByTestId('match-undo-pending')).toHaveText('wird zurückgenommen …');
    await bild(page, 'wird-zurueckgenommen', testInfo.project.name);
    await bild(page, 'wird-zurueckgenommen-1440', testInfo.project.name, { width: 1440, height: 900 });
    await expect(page.getByTestId('scoreboard-score')).toHaveText('0:0');
    await page.clock.fastForward(1_000);
    await expect(page.getByTestId('match-undo-pending')).toHaveCount(0);
    await expect(page.getByTestId('scoreboard-state')).toContainText('Live');
    await expect(page.getByTestId('match-pause-button')).toBeVisible();
  });

  test('@SL-261 @SL-067 Anpfiff vor 10 Sekunden: Rückgängig nimmt das Foul zurück, nie den Anpfiff', async ({ page }) => {
    await anpfiff(page);
    await page.clock.fastForward(10_000);
    await foul(page);
    await page.getByTestId('match-undo-button').click();
    await expect(page.getByTestId('match-undo-pending')).toBeVisible();
    await page.clock.fastForward(1_000);
    await expect(page.getByTestId('match-undo-pending')).toHaveCount(0);
    await expect(page.getByTestId('scoreboard-state')).toContainText('Live');
    await expect(page.getByTestId('match-start-button')).toHaveCount(0);
    await expect(page.getByTestId('match-pause-button')).toBeVisible();
  });
});
