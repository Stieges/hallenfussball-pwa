/**
 * @ZP-121 Das Konfliktfenster der Rasteransicht erklärt die Konflikte und bietet nur an, was es kann.
 * Olli tauscht Viertelfinale 1 mit Halbfinale 1, öffnet im Raster die Anzeige der Fehler und Warnungen und schließt sie
 * wieder: Die Änderung bleibt ungespeichert im Entwurf.
 * Bilder: Ordner aus ZP121_SCR (PC 1440). Läuft nur im Projekt `desktop` (setzt Fenster selbst).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './helpers/test-fixtures';
import { buildVisualTournament, freezeClock, FIXED_DATE } from './visual/helpers';

const ID = 'zp121-tournament';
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

const FAELLE = [
  { name: 'de', sprache: 'de', thema: 'light', anzeige: '0 Fehler / 2 Warnungen', satz: 'Halbfinale 1 beginnt vor dem Ende von Viertelfinale 1.', schliessen: 'Schließen' },
  { name: 'en', sprache: 'en', thema: 'light', anzeige: '0 errors / 2 warnings', satz: 'Semifinal 1 starts before Quarterfinal 1 ends.', schliessen: 'Close' },
  { name: 'de-dunkel', sprache: 'de', thema: 'dark', anzeige: '0 Fehler / 2 Warnungen', satz: 'Halbfinale 1 beginnt vor dem Ende von Viertelfinale 1.', schliessen: 'Schließen' },
] as const;

const gruppe = (nr: number, field: number, a: number, b: number) => ({
  id: uuid(20 + nr), matchNumber: nr, round: 1, field, phase: 'groupStage', isFinal: false, matchStatus: 'scheduled',
  scheduledTime: `${FIXED_DATE}T10:00:00`, slotA: team(a), slotB: team(b),
});

/** Feld 1 zur selben Zeit doppelt belegt (Spiel 1 und 2), FC Nordstadt doppelt eingeteilt (Spiel 1 und 3). */
const doppelt = (): Record<string, unknown> => buildVisualTournament({
  id: ID,
  title: 'Nordstadt Hallencup',
  extra: {
    teams: TEAMS,
    numberOfFields: 2,
    fields: [{ id: 'field-1', defaultName: 'Feld 1' }, { id: 'field-2', defaultName: 'Feld 2' }],
    groupPhaseGameDuration: 10,
    groupPhaseBreakDuration: 0,
    matches: [gruppe(1, 1, 0, 1), gruppe(2, 1, 2, 3), gruppe(3, 2, 0, 2)],
  },
});

test.describe('@ZP-121 Konfliktfenster der Rasteransicht', () => {
  test.beforeEach(({ browserName }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt Fenstergröße selbst');
  });

  for (const fall of FAELLE) {
    test(`@ZP-121 1440 ${fall.name}: erklärt die Konflikte, bietet nur Schließen an, der Entwurf bleibt`, async ({ page, seedIndexedDB }, testInfo) => {
      const ordner = process.env.ZP121_SCR ?? testInfo.outputDir;
      mkdirSync(ordner, { recursive: true });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: fall.thema });
      await freezeClock(page);
      await page.addInitScript((language) => localStorage.setItem('hallenfussball-settings', JSON.stringify({ language })), fall.sprache);
      await seedIndexedDB({ tournaments: [turnier()] });
      await page.goto(`/#/tournament/${ID}/schedule`);

      await page.getByTestId('schedule-edit-start').click();
      await page.getByTestId(`swap-with-${VF1}`).filter({ visible: true }).first().click();
      await page.getByTestId('swap-with-select').selectOption(HF1);
      await page.getByTestId('confirm-dialog-confirm').click();
      await page.getByTestId('schedule-view-grid').click();

      const anzeige = page.getByRole('button', { name: /(Fehler|errors?) \/ / });
      await anzeige.click();
      const dialog = page.getByTestId('conflict-dialog');
      await expect(dialog).toBeVisible();
      await page.screenshot({ path: join(ordner, `fenster-${fall.name}.png`), animations: 'disabled' });

      await expect(anzeige).toHaveText(fall.anzeige);
      await expect(dialog).toContainText(fall.satz);
      // Kreuz und Fußtaste, beide „Schließen“ – kein Speichern
      await expect(dialog.getByRole('button')).toHaveCount(2);
      await expect(dialog.getByRole('button', { name: fall.schliessen })).toHaveCount(2);

      await page.getByTestId('conflict-close').click();
      await expect(dialog).toBeHidden();
      await expect(page.getByTestId('schedule-unsaved-count')).toContainText(fall.sprache === 'de' ? '1 Änderung' : '1 change not saved');
      await expect(anzeige).toHaveText(fall.anzeige);
    });
  }

  test('@ZP-121 1440: Feld und Team doppelt – jede Marke nennt ihr Spiel', async ({ page, seedIndexedDB }, testInfo) => {
    const ordner = process.env.ZP121_SCR ?? testInfo.outputDir;
    mkdirSync(ordner, { recursive: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await freezeClock(page);
    await page.addInitScript(() => localStorage.setItem('hallenfussball-settings', JSON.stringify({ language: 'de' })));
    await seedIndexedDB({ tournaments: [doppelt()] });
    await page.goto(`/#/tournament/${ID}/schedule`);
    await page.getByTestId('schedule-view-grid').click();
    await page.getByTestId('schedule-edit-start').click();
    await page.getByRole('button', { name: /Fehler \/ / }).click();
    const dialog = page.getByTestId('conflict-dialog');
    await expect(dialog).toBeVisible();
    await page.screenshot({ path: join(ordner, 'fenster-doppelt.png'), animations: 'disabled' });
    await expect(dialog).toContainText('Spiel 1 · 10:00 · Feld 1');
    await expect(dialog).toContainText('Spiel 2 · 10:00 · Feld 1');
    await expect(dialog).toContainText('Spiel 3 · 10:00 · Feld 2');
  });
});
