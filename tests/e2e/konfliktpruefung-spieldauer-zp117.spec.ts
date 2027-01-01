/**
 * @ZP-117 Die Konfliktprüfung im Spielplan rechnet mit der echten Dauer jedes Spiels (Spielzeit der Phase samt Halbzeitpause).
 * Olli legt im Bearbeiten-Modus das Finale auf Feld 1 und wählt „Speichern“: Bei Überschneidung fragt die App, sonst speichert sie sofort.
 * Bilder: Ordner aus ZP117_SCR (handy 390 und Laptop 1440). Läuft nur im Projekt `desktop` (setzt Fenster selbst).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './helpers/test-fixtures';
import { buildVisualTournament, freezeClock, FIXED_DATE } from './visual/helpers';

const ID = 'zp117-tournament';
const GERAETE = [
  { name: '390', width: 390, height: 844 },
  { name: '1440', width: 1440, height: 900 },
] as const;
const TEAMS = ['FC Nordstadt', 'SV Südpark', 'TSV Westtal', 'BSC Ostring'].map((name, i) => ({
  id: `00000000-0000-4000-8000-0000000000c${i + 1}`,
  name,
}));

interface Fall {
  name: string;
  titel: string;
  gruppe: number;
  finale: number;
  halbzeit?: number;
  anstossFinale: string;
  fragt: boolean;
}

const FAELLE: Fall[] = [
  { name: 'warnung-fehlte', titel: 'Finale 15 Min. um 14:12: Rückfrage', gruppe: 10, finale: 15, anstossFinale: '14:12', fragt: true },
  { name: 'anschluss', titel: 'Finale 15 Min. um 14:15: ohne Rückfrage', gruppe: 10, finale: 15, anstossFinale: '14:15', fragt: false },
  { name: 'falscher-alarm', titel: 'Finale 8 Min. bei Gruppenphase 12 Min. um 14:10: ohne Rückfrage', gruppe: 12, finale: 8, anstossFinale: '14:10', fragt: false },
  { name: 'halbzeit', titel: 'Halbzeitpause zählt: 10 + 3 Min., um 14:12: Rückfrage', gruppe: 10, finale: 10, halbzeit: 3, anstossFinale: '14:12', fragt: true },
];

/** Spiel um Platz 3 um 14:00 auf Feld 1, Finale auf Feld 2 (noch ohne Überschneidung). */
function turnier(f: Fall): Record<string, unknown> {
  const spiel = (id: string, nummer: number, phase: 'thirdPlace' | 'final', uhr: string, field: number, a: number) => ({
    id, matchNumber: nummer, round: nummer, field, phase, finalType: phase, isFinal: true, matchStatus: 'scheduled',
    slotA: { kind: 'team', teamId: TEAMS[a].id }, slotB: { kind: 'team', teamId: TEAMS[a + 1].id },
    scheduledTime: `${FIXED_DATE}T${uhr}:00`,
  });
  return buildVisualTournament({
    id: ID,
    title: 'Nordstadt Hallencup',
    extra: {
      teams: TEAMS,
      numberOfFields: 2,
      fields: [{ id: 'field-1', defaultName: 'Feld 1' }, { id: 'field-2', defaultName: 'Feld 2' }],
      groupPhaseGameDuration: f.gruppe,
      finalRoundGameDuration: f.finale,
      groupPhaseBreakDuration: 0,
      gamePeriods: f.halbzeit === undefined ? 1 : 2,
      halftimeBreak: f.halbzeit ?? 0,
      finals: { final: true, thirdPlace: true },
      matches: [spiel('zp117-p3', 1, 'thirdPlace', '14:00', 1, 0), spiel('zp117-finale', 2, 'final', f.anstossFinale, 2, 2)],
    },
  });
}

test.describe('@ZP-117 Konfliktprüfung mit echter Spieldauer', () => {
  test.beforeEach(({ browserName }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt Fenstergröße selbst');
  });

  for (const g of GERAETE) {
    for (const f of FAELLE) {
      test(`@ZP-117 ${g.name}: ${f.titel}`, async ({ page, seedIndexedDB }, testInfo) => {
        const ordner = process.env.ZP117_SCR ?? testInfo.outputDir;
        mkdirSync(ordner, { recursive: true });
        await page.setViewportSize({ width: g.width, height: g.height });
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await freezeClock(page);
        await seedIndexedDB({ tournaments: [turnier(f)] });
        await page.goto(`/#/tournament/${ID}/schedule`);
        await page.getByTestId('schedule-edit-start').click();
        // Feld-Auswahl des Finales: Zeile am Laptop, Karte am Handy
        const feld = page.getByTestId(/^final-(row|card)-zp117-finale$/).filter({ visible: true }).locator('select');
        await feld.selectOption('1');
        await expect(page.getByTestId('schedule-unsaved-count')).toContainText('1 Änderung');
        await page.getByTestId('schedule-edit-save').click();
        const dialog = page.getByRole('dialog');
        const gespeichert = page.getByTestId('schedule-edit-start');
        await expect(dialog.or(gespeichert).first()).toBeVisible();
        if (await dialog.count() === 0) {
          await page.getByTestId('final-row-zp117-finale').or(page.getByTestId('final-card-zp117-finale')).filter({ visible: true }).scrollIntoViewIfNeeded();
        }
        await page.screenshot({ path: join(ordner, `${f.name}-${g.name}.png`), animations: 'disabled' });

        if (f.fragt) {
          await expect(dialog).toContainText('Feld 1 hat zwei überlappende Spiele');
        } else {
          await expect(gespeichert).toBeVisible();
          await expect(dialog).toHaveCount(0);
        }
      });
    }
  }
});
