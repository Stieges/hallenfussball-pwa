/** @W1-047, Befund C-GRUPPENKUERZEL-RESTE-PR823 (V7): Das Kürzel-Feld im Assistenten ist am Handy ganz zu sehen. Nur Projekt `desktop`. */
import { test, expect } from './helpers/test-fixtures';
import { buildVisualTournament } from './visual/helpers';

const TEAMS = ['FC Nordstadt', 'SV Südpark', 'TSV Westtal', 'BSC Ostring'].map((name, i) => ({ id: `00000000-0000-4000-8000-0000000147${String(i + 1).padStart(2, '0')}`, name, group: i < 2 ? 'A' : 'B' }));

test.describe('@W1-047 Kürzel-Feld am Handy', () => {
  for (const width of [360, 390]) {
    test(`Kürzel-Felder liegen ganz in der Zeile (${String(width)})`, async ({ page, seedIndexedDB }, info) => {
      test.skip(info.project.name !== 'desktop', 'nur Projekt desktop (setzt Fenster selbst)');
      await page.setViewportSize({ width, height: 844 });
      await seedIndexedDB({
        tournaments: [buildVisualTournament({
          id: 'w1047-feld', title: 'Nordstadt Hallencup', matches: [],
          extra: { status: 'draft', teams: TEAMS, numberOfTeams: 4, numberOfGroups: 2, groupSystem: 'groupsAndFinals', groups: [{ id: 'A', shortCode: 'NO' }, { id: 'B' }] },
        })],
      });
      await page.goto('/#/tournament/w1047-feld/edit?step=4');
      await page.getByRole('button', { name: /Gruppen benennen/ }).click();
      const feld = page.locator('input[value="NO"]');
      await expect(feld).toBeVisible();
      const ueberstand = await feld.evaluate((el) => {
        const zeile = el.closest('.groups-fields-grid');
        return zeile === null ? Number.NaN : el.getBoundingClientRect().right - zeile.getBoundingClientRect().right;
      });
      expect(ueberstand).toBeLessThanOrEqual(0.5);
      // Der Inhalt (zwei Zeichen) passt ins Feld; drei breite Zeichen wie „MWM“ werden auch am Rechner beschnitten (Befund im Bericht).
      expect(await feld.evaluate((el: HTMLInputElement) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    });
  }
});
