/**
 * @TM-154 „Ein Spiel mit offener Paarung lässt sich nicht eintragen“ (Befund C-FINAL-UNBESETZT-EINGABE), Ebene Browser.
 * Offline (lokaler Speicher), Laptop 1440 px und Handy 390 px. Das Finale „Sieger Halbfinale 1“ gegen „Sieger Halbfinale 2“:
 *  Zeile 1: Platzhalter ohne Tor-Felder, ohne „Ergebnis speichern“, ohne „Nicht angetreten“
 *  Zeile 2: sind beide Halbfinale entschieden, stehen die Teams dort und die Eingabe ist da
 *  Zeile 3: steht erst ein Team fest, bleibt die Eingabe gesperrt
 * Im Stand „offen“ hat kein Halbfinale ein Ergebnis: Den Sieger eines entschiedenen Spiels trägt die App ohne Konto beim
 * Öffnen gleich ins Finale ein (@TM-251), der Platzhalter stünde nur kurz da.
 * Bilder nach TM154_BILDER (sonst in den Ausgabeordner des Tests). Läuft nur im Projekt `desktop` (setzt die Fenstergröße selbst).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './helpers/test-fixtures';
import { buildVisualTournament } from './visual/helpers';

const ID = 'tm154-finale';
const T = (n: number): string => `00000000-0000-4000-8000-0000000000a${String(n)}`;
const HF1 = '00000000-0000-4000-8000-000000154001';
const HF2 = '00000000-0000-4000-8000-000000154002';
const FINALE = '00000000-0000-4000-8000-000000154003';
const ZEIT = '2026-03-14T09:00:00.000Z';

type Stand = 'offen' | 'entschieden' | 'einer';
const sieger = (matchId: string) => ({ kind: 'pending', source: { kind: 'matchResult', matchId, role: 'winner' } });
const team = (n: number) => ({ kind: 'team', teamId: T(n) });
const halbfinale = (id: string, nr: number, a: number, b: number, fertig: boolean) => ({
  id, round: nr, field: 1, isFinal: true, phase: 'semifinal', label: `${String(nr - 9)}. Halbfinale`, matchNumber: nr,
  slotA: team(a), slotB: team(b), scheduledTime: ZEIT, time: '10:00',
  ...(fertig ? { matchStatus: 'finished', status: 'FINISHED', scoreA: 2, scoreB: 1, finishedAt: ZEIT } : { matchStatus: 'running', status: 'RUNNING', scoreA: 0, scoreB: 0, timerStartTime: ZEIT }),
});

function turnier(stand: Stand): Record<string, unknown> {
  const finale = {
    id: FINALE, round: 12, field: 1, isFinal: true, phase: 'final', label: 'Finale', matchNumber: 12, scheduledTime: ZEIT, time: '11:00',
    matchStatus: 'scheduled', status: 'SCHEDULED',
    slotA: stand === 'entschieden' ? team(1) : stand === 'einer' ? team(1) : sieger(HF1),
    slotB: stand === 'entschieden' ? team(3) : sieger(HF2),
  };
  return buildVisualTournament({
    id: ID, title: 'Hallencup Nord',
    extra: {
      groupSystem: 'groupsAndFinals', numberOfTeams: 4, finals: { enabled: true },
      matches: [halbfinale(HF1, 10, 1, 2, stand !== 'offen'), halbfinale(HF2, 11, 3, 4, stand === 'entschieden'), finale],
    },
  });
}

const GERAETE = [{ name: 'laptop', width: 1440, height: 900 }, { name: 'handy', width: 390, height: 844 }] as const;

async function oeffne(page: Page, seed: (d: Record<string, unknown>) => Promise<void>, stand: Stand, breite: number, hoehe: number): Promise<void> {
  await page.setViewportSize({ width: breite, height: hoehe });
  await page.addInitScript(() => localStorage.setItem('hallenfussball-settings', JSON.stringify({ language: 'de' })));
  await seed({ tournaments: [turnier(stand)] });
  await page.goto(`/#/tournament/${ID}/schedule`);
  await expect(page.getByTestId('schedule-action-pdf')).toBeAttached({ timeout: 15000 });
}

/** Alles, was zum Finale eine Eingabe wäre, im sichtbaren Teil (Tabelle bzw. Karten, je nach Fenster). */
const eingabeAmFinale = (page: Page) => page.locator(
  `[data-testid^="match-score-input-${FINALE}"]:visible, [data-testid^="final-score-input-${FINALE}"]:visible, [data-testid="match-score-save-${FINALE}"]:visible, [data-testid="final-score-save-${FINALE}"]:visible, [data-testid="forfeit-mark-${FINALE}"]:visible`,
);

async function bild(page: Page, outputDir: string, name: string): Promise<void> {
  const ordner = process.env.TM154_BILDER ?? outputDir;
  mkdirSync(ordner, { recursive: true });
  await page.screenshot({ path: join(ordner, `${name}.png`), fullPage: true });
}

test.describe('@TM-154 Finale mit offener Paarung', () => {
  test.beforeEach(({ browserName }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt Fenstergröße selbst');
  });

  for (const g of GERAETE) {
    test(`@TM-154 Zeile 1 · Browser · ${g.name}: Platzhalter ohne Tor-Felder, Speichern und „Nicht angetreten“`, async ({ page, seedIndexedDB }, testInfo) => {
      await oeffne(page, seedIndexedDB, 'offen', g.width, g.height);
      await expect(page.getByText('Sieger Halbfinale 1').locator('visible=true').first()).toBeVisible();
      await expect(page.getByText('Sieger Halbfinale 2').locator('visible=true').first()).toBeVisible();
      await expect(eingabeAmFinale(page)).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Nicht angetreten' }).locator('visible=true')).toHaveCount(0);
      await bild(page, testInfo.outputDir, `tm154-offen-${g.name}`);
    });

    test(`@TM-154 Zeile 2 · Browser · ${g.name}: sind beide Halbfinale entschieden, stehen die Teams da und die Eingabe ist da`, async ({ page, seedIndexedDB }, testInfo) => {
      await oeffne(page, seedIndexedDB, 'entschieden', g.width, g.height);
      await expect(eingabeAmFinale(page).first()).toBeVisible();
      await bild(page, testInfo.outputDir, `tm154-entschieden-${g.name}`);
    });

    test(`@TM-154 Zeile 3 · Browser · ${g.name}: steht erst ein Team fest, bleibt die Eingabe gesperrt`, async ({ page, seedIndexedDB }, testInfo) => {
      await oeffne(page, seedIndexedDB, 'einer', g.width, g.height);
      await expect(page.getByText('Sieger Halbfinale 2').locator('visible=true').first()).toBeVisible();
      await expect(eingabeAmFinale(page)).toHaveCount(0);
      await bild(page, testInfo.outputDir, `tm154-ein-team-${g.name}`);
    });
  }
});
