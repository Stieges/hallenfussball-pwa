/**
 * @W1-048 Gruppenfilter, Teilnehmerliste, Team-Auswahl/„Mein Team“ und Filter der Turnierverwaltung nennen die eigenen
 * Gruppennamen; ein Name mit 50 Zeichen bringt weder Seite noch Dialog zum waagerechten Scrollen.
 * Nur Projekt `desktop` (setzt Fenster selbst).
 */
import type { Locator, Page } from '@playwright/test';
import { test, expect } from './helpers/test-fixtures';
import { buildVisualTournament, freezeClock } from './visual/helpers';

const CODE = 'GRPW48';
const LANG = 'Nordweststadtsporthallenmannschaftsvergleichsrunde'; // 50 Zeichen ohne Leerzeichen
const NAMES = ['FC Nordstadt', 'SV Südpark', 'TSV Westtal', 'BSC Ostring', 'SG Hafen', 'VfL Mitte', 'TuS Bergfeld', 'SC Talheim'];
const TEAMS = NAMES.map((name, i) => ({ id: `00000000-0000-4000-8000-0000000048${String(i + 1).padStart(2, '0')}`, name, group: i < 4 ? 'A' : 'B' }));
const PAIRS: [number, number][] = [[0, 1], [2, 3], [0, 2], [1, 3], [0, 3], [1, 2]];

function turnier(id: string, nameA: string) {
  const matches = PAIRS.flatMap(([a, b], round) => [0, 4].map((offset, g) => ({
    id: `00000000-0000-4000-8000-00000048${String(round)}${String(g)}00`,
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
      groups: [{ id: 'A', customName: nameA }, { id: 'B', customName: 'Gruppe Süd' }],
      fields: [{ id: 'field-1', defaultName: 'Feld 1' }, { id: 'field-2', defaultName: 'Feld 2' }],
      isPublic: true, shareCode: CODE,
    },
  }) as { matches: Record<string, unknown>[] };
  data.matches = data.matches.map((m, i) => ({ ...m, group: i % 2 === 0 ? 'A' : 'B', matchNumber: i + 1, phase: 'groupStage' }));
  return data;
}

const seiteOhneQuerScrollen = async (page: Page) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
};
/** Auch kein scrollbarer Bereich innerhalb (z. B. der Dialog) wird breiter als sein Kasten. */
const bereichOhneQuerScrollen = async (bereich: Locator) => {
  const ueberstand = await bereich.evaluate((el) => Math.max(0, ...[el, ...el.querySelectorAll('*')]
    .filter((n) => getComputedStyle(n).overflowX !== 'visible')
    .map((n) => n.scrollWidth - n.clientWidth)));
  expect(ueberstand).toBeLessThanOrEqual(0);
};

test.describe('@W1-048 Gruppen heißen beim Filtern und Auswählen wie benannt', () => {
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'nur Projekt desktop (setzt Fenster selbst)');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await freezeClock(page);
  });

  for (const width of [360, 390, 1440]) {
    for (const [fall, nameA] of [['Gruppe Nord', 'Gruppe Nord'], ['50 Zeichen', LANG]] as const) {
      test(`Zuschauer-Seite ${String(width)}, ${fall}`, async ({ page, seedIndexedDB }) => {
        await page.setViewportSize({ width, height: 844 });
        await seedIndexedDB({ tournaments: [turnier('w1048-public', nameA)] });
        await page.goto(`/#/live/${CODE}`);
        const taste = page.getByTestId('public-group-chip-A');
        await expect(taste).toHaveAccessibleName(`${nameA} (NO)`);
        await expect(taste).toHaveText('NO');
        await expect(page.getByTestId('public-group-chip-B')).toHaveText('SÜ');
        await taste.click();
        await expect(page).toHaveURL(/[?&]g=A(&|$)/);
        // Nur der Spielplan: die verborgenen Tabellen nennen weiter alle Gruppen
        await expect(page.locator('.group-stage-schedule')).toContainText('FC Nordstadt');
        await expect(page.locator('.group-stage-schedule')).not.toContainText('SG Hafen');
        await page.getByTestId('public-participants-toggle').click();
        await expect(page.getByTestId('public-participants-list').getByRole('heading', { level: 3 })).toHaveText([nameA, 'Gruppe Süd']);
        await seiteOhneQuerScrollen(page);

        await page.getByTestId('my-team-choose').click();
        const dialog = page.getByTestId('team-selector-dialog');
        await expect(dialog.getByRole('button', { name: /FC Nordstadt/ })).toContainText(nameA);
        await bereichOhneQuerScrollen(dialog);
        await seiteOhneQuerScrollen(page);
      });

      test(`Filter der Turnierverwaltung ${String(width)}, ${fall}`, async ({ page, seedIndexedDB }) => {
        await page.setViewportSize({ width, height: 900 });
        await seedIndexedDB({ tournaments: [turnier('w1048-plan', nameA)] });
        await page.goto('/#/tournament/w1048-plan/schedule?g=A');
        if (width < 768) {
          await expect(page.getByTestId('schedule-filter-bar-mobile-chips')).toContainText(nameA);
          await seiteOhneQuerScrollen(page);
          await page.getByTestId('schedule-filter-bar-mobile-button').click();
        }
        const select = page.getByTestId(width < 768 ? 'filter-sheet-group' : 'filter-group');
        await expect(select.locator('option')).toHaveText(['Alle Gruppen', nameA, 'Gruppe Süd']);
        await expect(select).toHaveValue('A');
        await seiteOhneQuerScrollen(page);
      });
    }
  }
});
