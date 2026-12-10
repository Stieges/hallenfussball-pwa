/**
 * @FU-145 Laufendes Spiel im Spielplan: Taste „Beenden“ (Name „Spiel beenden und Ergebnis eintragen“), nur mit vollständigem
 * Ergebnis frei, sonst gesperrt mit Hinweis „Erst Ergebnis eintragen“. Je Beispielzeile des Grundrisses ein Test: Tabelle
 * (Laptop 1440, `match-score-…`) und Karte (Handy 390, `final-score-…`). Offline (Gast, lokale Daten). Läuft nur im Projekt
 * „desktop“ und setzt die Breite selbst. Bilder: Umgebungsvariable BEENDEN_BILDER (Ordner), sonst keine.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from '../helpers/test-fixtures';

const NORD = '00000000-0000-4000-8000-0000000000d1';
const SUED = '00000000-0000-4000-8000-0000000000d2';
const WEST = '00000000-0000-4000-8000-0000000000d3';
const OST = '00000000-0000-4000-8000-0000000000d4';
const HF1 = '00000000-0000-4000-8000-0000000102a1';
const HF2 = '00000000-0000-4000-8000-0000000102a2';
const TOURNAMENT = 'fu145-beenden-taste';

function turnier(): Record<string, unknown> {
  const date = new Date().toISOString().split('T')[0];
  return {
    id: TOURNAMENT, status: 'published', sport: 'football', sportId: 'football-indoor', tournamentType: 'classic', mode: 'classic',
    numberOfFields: 2, numberOfTeams: 4, numberOfGroups: 1, groupSystem: 'groupsAndFinals',
    groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, gameDuration: 10, breakDuration: 2,
    placementLogic: ['points', 'goalDifference', 'goalsFor'], finals: { enabled: true },
    finalsConfig: { preset: 'top-4', tiebreaker: 'shootout' },
    isKidsTournament: false, hideScoresForPublic: false, hideRankingsForPublic: false, resultMode: 'goals',
    pointSystem: { win: 3, draw: 1, loss: 0 }, title: 'Hallencup Speichern', ageClass: 'U12',
    date, timeSlot: '10:00 - 14:00', startDate: date, startTime: '10:00', location: { name: 'Halle Nord' },
    teams: [{ id: NORD, name: 'FC Nord' }, { id: SUED, name: 'SV Süd' }, { id: WEST, name: 'TSV West' }, { id: OST, name: 'SC Ost' }],
    matches: [
      {
        id: HF1, round: 1, field: 1, phase: 'semifinal', label: 'Halbfinale 1', teamA: NORD, teamB: SUED,
        slotA: { kind: 'team', teamId: NORD }, slotB: { kind: 'team', teamId: SUED },
        matchStatus: 'scheduled', scheduledTime: `${date}T10:00:00.000Z`, time: '10:00',
      },
      {
        id: HF2, round: 1, field: 2, phase: 'semifinal', label: 'Halbfinale 2', teamA: WEST, teamB: OST,
        slotA: { kind: 'team', teamId: WEST }, slotB: { kind: 'team', teamId: OST },
        matchStatus: 'running', scoreA: 0, scoreB: 0, timerStartTime: new Date().toISOString(), timerElapsedSeconds: 0,
        scheduledTime: `${date}T10:00:00.000Z`, time: '10:00',
      },
    ],
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
}


const BILDER = process.env.BEENDEN_BILDER;
const PREFIX = process.env.BEENDEN_PREFIX ?? 'nachher';
const LAPTOP = { width: 1440, height: 900 };
const HANDY = { width: 390, height: 844 };

async function oeffne(page: Page, groesse: { width: number; height: number }) {
  await page.setViewportSize(groesse);
  await page.goto(`/#/tournament/${TOURNAMENT}/schedule`);
}
const ebene = (karte: boolean) => (karte ? 'final' : 'match');
const feld = (page: Page, karte: boolean, seite: 'home' | 'away') => page.getByTestId(`${ebene(karte)}-score-input-${HF2}-${seite}`);
const taste = (page: Page, karte: boolean) => page.getByTestId(`${ebene(karte)}-score-save-${HF2}`);
async function bild(page: Page, karte: boolean, name: string) {
  if (!BILDER) { return; }
  await taste(page, karte).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  mkdirSync(BILDER, { recursive: true });
  await page.screenshot({ path: join(BILDER, `${name}.png`) });
}

async function pruefeBeschriftung(page: Page, karte: boolean) {
  await expect(taste(page, karte)).toHaveText('Beenden');
  await expect(taste(page, karte)).toHaveAccessibleName('Spiel beenden und Ergebnis eintragen');
}

/** „klein“: Schrift des Hinweises ist kleiner als die der Taste (Token fontSizes.sm statt der Tastenschrift) */
async function pruefeKlein(page: Page, karte: boolean, hintId: string) {
  const px = (loc: ReturnType<typeof taste>) => loc.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const hinweis = page.getByTestId(hintId);
  expect(await px(hinweis)).toBeLessThan(await px(taste(page, karte)));
  expect(await hinweis.evaluate((el) => getComputedStyle(el).fontWeight)).toBe('400');
}

test.describe('@FU-145 Taste „Beenden“ bei laufendem Spiel', () => {
  test.beforeEach(async ({ seedIndexedDB }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'setzt die Breite selbst (1440 / 390), ein Projekt genügt');
    await seedIndexedDB({ tournaments: [turnier()] });
  });

  test('@FU-145 Zeile 1, Ebene Tabelle (Laptop 1440), beide Felder leer: gesperrt, darunter „Erst Ergebnis eintragen“', async ({ page }) => {
    await oeffne(page, LAPTOP);
    await expect(feld(page, false, 'home')).toHaveValue('');
    await pruefeBeschriftung(page, false);
    await expect(taste(page, false)).toBeDisabled();
    await expect(page.getByTestId(`match-score-save-${HF2}-hint`)).toHaveText('Erst Ergebnis eintragen');
    await expect(taste(page, false)).toHaveAccessibleDescription('Erst Ergebnis eintragen');
    await pruefeKlein(page, false, `match-score-save-${HF2}-hint`);
    await bild(page, false, `${PREFIX}-laptop-leer`);
  });

  test('@FU-145 Zeile 2, Ebene Karte (Handy 390), nur ein Feld gefüllt: gesperrt, darunter „Erst Ergebnis eintragen“', async ({ page }) => {
    await oeffne(page, HANDY);
    await feld(page, true, 'home').fill('3');
    await pruefeBeschriftung(page, true);
    await expect(taste(page, true)).toBeDisabled();
    await expect(page.getByTestId(`final-score-save-${HF2}-hint`)).toHaveText('Erst Ergebnis eintragen');
    await pruefeKlein(page, true, `final-score-save-${HF2}-hint`);
    await bild(page, true, `${PREFIX}-handy-halb`);
  });

  test('@FU-145 Zeile 3, Ebene Tabelle (Laptop 1440), beide gefüllt (3, 1): „Beenden“ frei, kein Hinweis', async ({ page }) => {
    await oeffne(page, LAPTOP);
    await feld(page, false, 'home').fill('3');
    await feld(page, false, 'away').fill('1');
    await pruefeBeschriftung(page, false);
    await expect(taste(page, false)).toBeEnabled();
    await expect(page.getByTestId(`match-score-save-${HF2}-hint`)).toHaveCount(0);
    await bild(page, false, `${PREFIX}-laptop-voll`);
    const box = await taste(page, false).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  });

  test('@FU-145 Zeile 4, Ebene Karte (Handy 390), beide gefüllt (3, 1): „Beenden“ frei, kein Hinweis', async ({ page }) => {
    await oeffne(page, HANDY);
    await feld(page, true, 'home').fill('3');
    await feld(page, true, 'away').fill('1');
    await pruefeBeschriftung(page, true);
    await expect(taste(page, true)).toBeEnabled();
    await expect(page.getByTestId(`final-score-save-${HF2}-hint`)).toHaveCount(0);
    await bild(page, true, `${PREFIX}-handy-voll`);
    const box = await taste(page, true).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  });
});
