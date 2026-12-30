/**
 * @W1-047 „Gruppe Nord“ und „Gruppe Süd“ sind in Spielplan, Zuschauer-Seite und Spielplan-PDF zu unterscheiden, nirgends „Gruppe GR“.
 * @W4-053 „Gruppen & Felder“: Gruppen und Felder benennen ja, Felder je Gruppe zuweisen nein.
 * Bilder: Ordner aus GK_BILDER (sonst im Testergebnis-Ordner). Nur Projekt `desktop` (setzt Fenster selbst).
 */
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page, TestInfo } from '@playwright/test';
import { test, expect } from './helpers/test-fixtures';
import { readLayout } from '../../src/lib/pdf/__tests__/pdfjsLayout';
import { buildVisualTournament, freezeClock } from './visual/helpers';

const CODE = 'GRPW47';
const NAMES = ['FC Nordstadt', 'SV Südpark', 'TSV Westtal', 'BSC Ostring', 'SG Hafen', 'VfL Mitte', 'TuS Bergfeld', 'SC Talheim'];
const TEAMS = NAMES.map((name, i) => ({ id: `00000000-0000-4000-8000-0000000047${String(i + 1).padStart(2, '0')}`, name, group: i < 4 ? 'A' : 'B' }));
const PAIRS: [number, number][] = [[0, 1], [2, 3], [0, 2], [1, 3], [0, 3], [1, 2]];

function turnier(id: string, extra: Record<string, unknown> = {}) {
  const matches = PAIRS.flatMap(([a, b], round) => [0, 4].map((offset, g) => ({
    id: `00000000-0000-4000-8000-00000047${String(round)}${String(g)}00`,
    round: round + 1,
    teamA: TEAMS[a + offset].id,
    teamB: TEAMS[b + offset].id,
    field: g + 1,
    matchStatus: 'scheduled' as const,
    scheduledTime: `2026-03-14T${String(10 + Math.floor(round / 4)).padStart(2, '0')}:${String((round % 4) * 12).padStart(2, '0')}:00.000Z`,
  })));
  const data = buildVisualTournament({
    id,
    title: 'Nordstadt Hallencup',
    matches,
    extra: {
      teams: TEAMS, numberOfTeams: 8, numberOfGroups: 2, numberOfFields: 2, groupSystem: 'groupsAndFinals',
      groups: [{ id: 'A', customName: 'Gruppe Nord', allowedFieldIds: ['field-1'] }, { id: 'B', customName: 'Gruppe Süd' }],
      fields: [{ id: 'field-1', defaultName: 'Feld 1' }, { id: 'field-2', defaultName: 'Feld 2' }],
      isPublic: true, shareCode: CODE, ...extra,
    },
  }) as { matches: Record<string, unknown>[] };
  data.matches = data.matches.map((m, i) => ({ ...m, group: i % 2 === 0 ? 'A' : 'B', matchNumber: i + 1, phase: 'groupStage' }));
  return data;
}

const bildOrdner = (info: TestInfo): string => {
  const dir = process.env.GK_BILDER ?? info.outputPath();
  mkdirSync(dir, { recursive: true });
  return dir;
};
const bild = (page: Page, info: TestInfo, name: string) => page.screenshot({ path: join(bildOrdner(info), `${name}.png`), animations: 'disabled' });

test.describe('@W1-047 @W4-053 Gruppennamen und Felder', () => {
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'nur Projekt desktop (setzt Fenster selbst)');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await freezeClock(page);
  });

  for (const [name, width, height] of [['390', 390, 844], ['1440', 1440, 900]] as const) {
    test(`Spielplan ${name}`, async ({ page, seedIndexedDB }, info) => {
      await page.setViewportSize({ width, height });
      await seedIndexedDB({ tournaments: [turnier('w1047-plan')] });
      await page.goto('/#/tournament/w1047-plan/schedule');
      await expect(page.getByTestId('schedule-filter-bar')).toBeVisible();
      await expect(page.locator('body')).toContainText('NO');
      await expect(page.locator('body')).not.toContainText(/Gruppe GR|Gr\. GR/);
      await page.getByRole('heading', { name: /Gruppenphase|Vorrunde/ }).first().evaluate((el) => el.scrollIntoView());
      await bild(page, info, `spielplan-${name}`);
    });

    test(`Assistent „Gruppen & Felder“ ${name}`, async ({ page, seedIndexedDB }, info) => {
      await page.setViewportSize({ width, height });
      await seedIndexedDB({ tournaments: [turnier('w4053-entwurf', { status: 'draft', matches: [] })] });
      await page.goto('/#/tournament/w4053-entwurf/edit?step=4');
      for (const title of [/Felder benennen/, /Gruppen benennen/]) {
        await page.getByRole('button', { name: title }).click();
      }
      await expect(page.locator('input[value="Gruppe Nord"]')).toBeVisible();
      await expect(page.getByText('Gruppen-Feld-Zuordnung')).toHaveCount(0);
      await expect(page.locator('input[type="checkbox"]')).toHaveCount(0);
      await page.getByRole('button', { name: /Felder benennen/ }).evaluate((el) => el.scrollIntoView());
      await bild(page, info, `assistent-${name}`);
    });
  }

  test('Zuschauer-Seite 390', async ({ page, seedIndexedDB }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedIndexedDB({ tournaments: [turnier('w1047-public')] });
    await page.goto(`/#/live/${CODE}`);
    await expect(page.locator('body')).toContainText('Gruppe NO');
    await expect(page.locator('body')).toContainText('Gruppe SÜ');
    await expect(page.locator('body')).not.toContainText('Gruppe GR');
    await bild(page, info, 'zuschauer-390');
  });

  test('Spielplan-PDF', async ({ page, seedIndexedDB }, info) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedIndexedDB({ tournaments: [turnier('w1047-pdf')] });
    await page.goto('/#/tournament/w1047-pdf/schedule');
    await page.getByTestId('schedule-action-pdf').click();
    const download = page.waitForEvent('download');
    await page.getByTestId('pdf-save').click();
    const path = await (await download).path();
    copyFileSync(path, join(bildOrdner(info), 'spielplan.pdf'));
    const text = (await readLayout(new Uint8Array(readFileSync(path)))).flatMap((p) => p.texts.map((item) => item.str));
    expect(text).toContain('NO');
    expect(text).toContain('SÜ');
    expect(text).not.toContain('GR');
  });
});
