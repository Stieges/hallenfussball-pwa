/**
 * Turnier-Sicherung im gebauten Stand ohne Server (Gast): @TE-001, @TE-003, @TE-006, @TE-009, @TE-011, @TE-012. Die Wege mit Server
 * prüfen die Komponententests (`Exports.sicherung.test.tsx`) und der Turniertag-Schritt D14.
 */
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { test, expect } from './helpers/test-fixtures';

const ID = 'e2e-sicherung-cup';
const TEAMS = ['FC Nord', 'SV Süd', 'DJK Berg', 'TuS Tal'].map((name, i) => ({ id: `00000000-0000-4000-8000-0000000009${i + 10}`, name, group: 'A' }));

function cup() {
  const date = '2026-10-03';
  return {
    id: ID, status: 'published', publishedAt: `${date}T08:00:00.000Z`, sport: 'football', sportId: 'football-indoor',
    tournamentType: 'classic', mode: 'classic', numberOfFields: 1, numberOfTeams: 4, numberOfGroups: 1, groupSystem: 'roundRobin',
    groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, gameDuration: 10, breakDuration: 2,
    placementLogic: ['points', 'goalDifference', 'goalsFor'], finals: { enabled: false }, isKidsTournament: false,
    resultMode: 'goals', pointSystem: { win: 3, draw: 1, loss: 0 }, title: 'Hallencup Ost', ageClass: 'U12',
    date, timeSlot: '10:00 - 14:00', startDate: date, startTime: '10:00', location: { name: 'Test-Halle' }, teams: TEAMS,
    lifecycleStatus: 'finished', finishedAt: `${date}T14:00:00.000Z`,
    matches: [{
      id: '00000000-0000-4000-8000-000000000908', matchNumber: 8, round: 1, field: 1, group: 'A', phase: 'groupStage',
      slotA: { kind: 'team', teamId: TEAMS[0].id }, slotB: { kind: 'team', teamId: TEAMS[1].id },
      matchStatus: 'finished', scoreA: 2, scoreB: 1, scheduledTime: `${date}T10:00:00.000Z`,
    }],
    createdAt: `${date}T08:00:00.000Z`, updatedAt: `${date}T08:00:00.000Z`,
  };
}

async function oeffnen(page: Page, seed: (data: Record<string, unknown>) => Promise<void>): Promise<void> {
  await seed({ tournaments: [cup()] });
  await page.goto(`/#/tournament/${ID}/admin/exports`);
  await expect(page.getByTestId('backup-download')).toBeVisible({ timeout: 15000 });
}

test.describe('Turnier-Sicherung', () => {
  test('@TE-009 vor dem Speichern steht der Datenschutz-Hinweis; Abbrechen speichert nichts', async ({ page, seedIndexedDB }) => {
    await oeffnen(page, seedIndexedDB);
    let downloads = 0;
    page.on('download', () => { downloads += 1; });
    const taste = page.getByTestId('backup-download');
    await expect(taste).toHaveText('Turnier exportieren');

    await taste.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Die Datei enthält Namen und Kontaktdaten. Sie ist nur für den Veranstalter bestimmt.');
    for (const id of ['confirm-dialog-cancel', 'confirm-dialog-confirm']) {
      expect((await page.getByTestId(id).boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
    await page.getByTestId('confirm-dialog-cancel').click();
    await expect(dialog).toBeHidden();
    await expect(taste).toBeEnabled();
    expect(downloads).toBe(0);
  });

  test('@TE-003 @TE-011 @TE-012 Stand vom Gerät: Datei, Hinweis, fehlender Endstand und fehlende Einträge', async ({ page, seedIndexedDB }) => {
    await oeffnen(page, seedIndexedDB);
    const download = page.waitForEvent('download');
    await page.getByTestId('backup-download').click();
    await page.getByTestId('confirm-dialog-confirm').click();
    const file = await download;

    // @TE-006: Titel, Datum und Uhrzeit im Namen, Version im Inhalt
    expect(file.suggestedFilename()).toMatch(/^Hallencup_Ost_backup_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}\.json$/);
    const inhalt = JSON.parse(await readFile(await file.path(), 'utf8')) as Record<string, unknown>;
    expect(inhalt.version).toBe('2.0');
    expect(inhalt.source).toBe('device');
    expect(inhalt).not.toHaveProperty('finalStandings');

    const hinweis = page.getByTestId('backup-device-notice');
    await expect(hinweis).toContainText('Stand vom Gerät');
    await expect(hinweis).toContainText('Der Endstand fehlt.');
    await expect(hinweis).toContainText('Zu 1 Spiel fehlen die Einträge');
    const hints = inhalt.hints as string[];
    const nichtEnthalten = hints.at(-1) ?? '';
    expect(nichtEnthalten).toContain('Nicht enthalten:');
    for (const zeile of hints.slice(0, -1)) { await expect(hinweis).toContainText(zeile); }
    await expect(page.getByText(nichtEnthalten)).toBeVisible(); // der Satz steht bei der Taste
    const box = await page.getByTestId('backup-download').boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  });
});
