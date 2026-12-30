/**
 * E2E (@OB-097, @W3-051): Die Rasteransicht zeigt nach Verlängerung bzw. Strafstoßschießen den Endstand wie die Liste, ohne
 * höhere Karten; „Automatisch beheben“ steht im Konfliktfenster nur, wenn die Automatik etwas ändert. Offline (Gast =
 * Turnierleitung, Wegwerf-Turnier im lokalen Speicher), ohne Datenbank.
 */
import { writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect } from '../helpers/test-fixtures';
import { cup, ID, TEAMS } from '../helpers/laptopCup';

/** Verzeichnis für Bilder zur Freigabe; ohne Angabe entstehen keine. */
const BILDER = process.env.OB097_BILDER ?? '';
const bild = async (page: Page, name: string): Promise<void> => {
  if (BILDER !== '') { writeFileSync(`${BILDER}/${name}.png`, await page.screenshot()); }
};

const mid = (nr: number) => `00000000-0000-4000-8000-0000000097${String(nr).padStart(2, '0')}`;
const DATUM = '2026-11-28';
const spiel = (nr: number, zeit: string, field: number, home: number, away: number, extra: Record<string, unknown> = {}) => ({
  id: mid(nr), matchNumber: nr, round: nr, field, group: 'A', phase: 'groupStage', scheduledTime: `${DATUM}T${zeit}:00`,
  slotA: { kind: 'team', teamId: TEAMS[home] }, slotB: { kind: 'team', teamId: TEAMS[away] }, matchStatus: 'scheduled', ...extra,
});
const fertig = (scoreA: number, scoreB: number, extra: Record<string, unknown> = {}) => ({ matchStatus: 'finished', scoreA, scoreB, ...extra });
const finale = { group: undefined, phase: 'semifinal', isFinal: true };

const turnier = (matches: unknown[], referees = 0) => ({
  ...cup({ felder: 2 }), date: DATUM, startDate: DATUM, matches,
  ...(referees > 0 ? { refereeConfig: { mode: 'organizer', numberOfReferees: referees, maxConsecutiveMatches: 0 } } : {}),
});

async function raster(page: Page, seed: (d: Record<string, unknown>) => Promise<void>, data: unknown): Promise<void> {
  await seed({ tournaments: [data] });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(`/#/tournament/${ID}/schedule`);
  await page.getByTestId('schedule-view-grid').click({ timeout: 15_000 });
  await expect(page.getByTestId('schedule-filter-bar')).toHaveCount(0);
}

// eslint-disable-next-line no-empty-pattern -- Playwright verlangt das Muster, um an `testInfo` zu kommen
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Raster gibt es nur ab 1280 px (@ZP-111)');
});

test('@OB-097 Raster: 2:1 n. V. und 1:1 (4:3 i. E.), Karte nicht höher als ohne Zusatz', async ({ page, seedIndexedDB }) => {
  await raster(page, seedIndexedDB, turnier([
    spiel(1, '10:00', 1, 0, 1, fertig(2, 0)),
    spiel(2, '10:00', 2, 2, 3, fertig(1, 1)),
    spiel(3, '10:12', 1, 0, 2, { ...finale, ...fertig(1, 1, { overtimeScoreA: 1, overtimeScoreB: 0, decidedBy: 'overtime' }) }),
    spiel(4, '10:12', 2, 1, 3, { ...finale, ...fertig(1, 1, { penaltyScoreA: 4, penaltyScoreB: 3, decidedBy: 'penalty' }) }),
  ]));
  await expect(page.getByTestId(`raster-result-${mid(3)}`)).toHaveText('2:1n. V.');
  await expect(page.getByTestId(`raster-result-${mid(4)}`)).toHaveText('1:1(4:3 i. E.)');
  await expect(page.getByTestId(`raster-result-${mid(1)}`)).toHaveText('2:0');
  const hoehe = async (nr: number) => (await page.getByTestId(`raster-result-${mid(nr)}`).locator('xpath=ancestor::div[2]').boundingBox())!.height;
  expect(await hoehe(3)).toBeLessThanOrEqual(await hoehe(1));
  expect(await hoehe(4)).toBeLessThanOrEqual(await hoehe(1));
  await bild(page, 'raster-pc');
});

const DOPPELT = [spiel(1, '10:00', 1, 0, 1, { referee: 1 }), spiel(2, '10:00', 2, 2, 3, { referee: 1 })];

async function konflikte(page: Page, seed: (d: Record<string, unknown>) => Promise<void>, matches: unknown[]): Promise<void> {
  await seed({ tournaments: [turnier(matches, 2)] });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(`/#/tournament/${ID}/schedule`);
  await page.getByTestId('schedule-edit-start').click({ timeout: 15_000 });
  await page.getByTestId('schedule-view-grid').click();
  await page.getByRole('button', { name: /Fehler \/ / }).click();
  await expect(page.getByTestId('conflict-dialog')).toBeVisible();
}

test('@W3-051 doppelt eingeteilt: keine Taste „Automatisch beheben“, Spiele und Schiedsrichter sind genannt', async ({ page, seedIndexedDB }) => {
  await konflikte(page, seedIndexedDB, DOPPELT);
  await expect(page.getByTestId('conflict-dialog')).toContainText('Schiedsrichter 1 ist zwei Spielen gleichzeitig zugewiesen');
  await expect(page.getByTestId('conflict-auto-resolve')).toHaveCount(0);
  await bild(page, 'konflikte-pc');
});

test('@W3-051 ein Spiel ohne Schiedsrichter: Taste da, sie besetzt es im Entwurf und verschwindet', async ({ page, seedIndexedDB }) => {
  await konflikte(page, seedIndexedDB, [...DOPPELT, spiel(3, '10:30', 1, 0, 2)]);
  await page.getByTestId('conflict-auto-resolve').click();
  await expect(page.getByTestId('conflict-auto-resolve')).toHaveCount(0);
  await expect(page.getByTestId('conflict-dialog')).toContainText('Schiedsrichter 1 ist zwei Spielen gleichzeitig zugewiesen');
  await page.getByTestId('conflict-close').click();
  await expect(page.getByTestId('schedule-unsaved-count')).toContainText('nicht gespeichert');
});
