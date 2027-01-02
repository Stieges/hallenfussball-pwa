/**
 * @ZP-120 Die App warnt, wenn ein Spiel vor dem Spiel liegt, aus dem sein Teilnehmer kommt.
 * Olli tauscht im Bearbeiten-Modus Viertelfinale 1 mit Halbfinale 1 und wählt „Speichern“: Die App fragt nach. „Zurück“
 * ändert nichts, „Trotzdem speichern“ übernimmt den Tausch.
 * Bilder: Ordner aus ZP120_SCR (Handy 390 und PC 1440). Läuft nur im Projekt `desktop` (setzt Fenster selbst).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './helpers/test-fixtures';
import { buildVisualTournament, freezeClock, FIXED_DATE } from './visual/helpers';

const ID = 'zp120-tournament';
const GERAETE = [
  { name: '390', width: 390, height: 844 },
  { name: '1440', width: 1440, height: 900 },
] as const;
const uuid = (n: number): string => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const TEAMS = ['FC Nordstadt', 'SV Südpark', 'TSV Westtal', 'BSC Ostring'].map((name, i) => ({ id: uuid(i + 1), name }));
const [VF1, VF2, HF1] = [uuid(11), uuid(12), uuid(13)];

const team = (i: number) => ({ kind: 'team', teamId: TEAMS[i].id });
const sieger = (matchId: string) => ({ kind: 'matchResult', matchId, role: 'winner' });

const spiel = (id: string, nummer: number, label: string, phase: string, uhr: string, field: number, seiten: Record<string, unknown>) => ({
  id, matchNumber: nummer, round: nummer, label, field, phase, isFinal: true, matchStatus: 'scheduled',
  scheduledTime: `${FIXED_DATE}T${uhr}:00`, ...seiten,
});

const turnier = (): Record<string, unknown> => buildVisualTournament({
  id: ID,
  title: 'Nordstadt Hallencup',
  extra: {
    teams: TEAMS,
    numberOfFields: 2,
    fields: [{ id: 'field-1', defaultName: 'Feld 1' }, { id: 'field-2', defaultName: 'Feld 2' }],
    groupPhaseGameDuration: 10,
    finalRoundGameDuration: 10,
    groupPhaseBreakDuration: 0,
    finals: { final: true, thirdPlace: false },
    matches: [
      spiel(VF1, 1, 'Viertelfinale 1', 'quarterfinal', '14:00', 1, { slotA: team(0), slotB: team(1) }),
      spiel(VF2, 2, 'Viertelfinale 2', 'quarterfinal', '14:00', 2, { slotA: team(2), slotB: team(3) }),
      spiel(HF1, 3, '1. Halbfinale', 'semifinal', '14:20', 1, {
        slotA: { kind: 'pending', source: sieger(VF1) }, slotB: { kind: 'pending', source: sieger(VF2) },
        originA: sieger(VF1), originB: sieger(VF2),
      }),
    ],
  },
});

test.describe('@ZP-120 Spiel vor seinem Vorgänger', () => {
  test.beforeEach(({ browserName }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt Fenstergröße selbst');
  });

  for (const g of GERAETE) {
    test(`@ZP-120 ${g.name}: Tausch von Viertelfinale 1 mit Halbfinale 1 fragt nach`, async ({ page, seedIndexedDB }, testInfo) => {
      const ordner = process.env.ZP120_SCR ?? testInfo.outputDir;
      mkdirSync(ordner, { recursive: true });
      await page.setViewportSize({ width: g.width, height: g.height });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await freezeClock(page);
      await seedIndexedDB({ tournaments: [turnier()] });
      await page.goto(`/#/tournament/${ID}/schedule`);

      // Spielzeile (PC) bzw. Karte (Handy) eines Finalspiels
      const zeile = (id: string) => page.getByTestId(new RegExp(`^final-(row|card)-${id}$`)).filter({ visible: true });
      const bearbeiten = page.getByTestId('schedule-edit-start');

      await bearbeiten.click();
      await page.getByTestId(`swap-with-${VF1}`).filter({ visible: true }).first().click();
      await page.getByTestId('swap-with-select').selectOption(HF1);
      await page.getByTestId('confirm-dialog-confirm').click();
      await expect(page.getByTestId('schedule-unsaved-count')).toContainText('1 Änderung');
      await page.getByTestId('schedule-edit-save').click();

      const dialog = page.getByTestId('schedule-conflict-dialog');
      await expect(dialog.or(bearbeiten).first()).toBeVisible();
      await page.screenshot({ path: join(ordner, `speichern-${g.name}.png`), animations: 'disabled' });
      await expect(dialog).toContainText('Halbfinale 1 beginnt vor dem Ende von Viertelfinale 1.');

      // „Zurück“: nichts übernommen; „Abbrechen“ und „Verwerfen“ zeigt den alten Stand
      await dialog.getByTestId('confirm-dialog-cancel').click();
      await expect(page.getByTestId('schedule-unsaved-count')).toContainText('1 Änderung');
      await page.getByTestId('schedule-edit-cancel').click();
      await page.getByTestId('confirm-dialog-confirm').click();
      await expect(bearbeiten).toBeVisible();
      await expect(zeile(VF1)).toContainText('14:00');
      await expect(zeile(HF1)).toContainText('14:20');

      // Bestätigen übernimmt
      await bearbeiten.click();
      await page.getByTestId(`swap-with-${VF1}`).filter({ visible: true }).first().click();
      await page.getByTestId('swap-with-select').selectOption(HF1);
      await page.getByTestId('confirm-dialog-confirm').click();
      await page.getByTestId('schedule-edit-save').click();
      await dialog.getByTestId('confirm-dialog-confirm').click();
      await expect(bearbeiten).toBeVisible();
      await expect(zeile(VF1)).toContainText('14:20');
      await expect(zeile(HF1)).toContainText('14:00');
    });
  }
});
