/**
 * Torauswahl bei der Ergebnis-Korrektur (hf-9ld9 PR3), offline als Gast (= Turnierleitung). Spiel 1 wird im Cockpit gespielt
 * (FC-Tore #9 und #7, ein Gegentor ohne Nummer), dann in drei Wegen gesenkt:
 *  - @EK-011 Spielplan und Cockpit (ein beendetes Spiel hat in der Zeile keine Eingabefelder, @EK-063): dieselbe Auswahl, ohne Wahl kein Speichern, Liste und Verlauf passen.
 *  - @EK-074 zurück auf den alten Stand: der Schütze bekommt sein Tor zurück.
 *  - @EK-072 „Spielabbruch“: keine Auswahl.
 *  - @EK-032 inzwischen geändert: nichts gespeichert, die Auswahl ist verworfen.
 * Bilder nur mit TORAUSWAHL_BILDER=<Ordner>.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { test, expect } from '../helpers/test-fixtures';
import { mitSpielplan } from '../helpers/seedMatches';
import { wartePicker } from '../helpers/cockpitNeu';
import { abpfiffHalten } from '../helpers/abpfiff';

const TOURNAMENT = 'hf9ld9-torauswahl';
const BILDER = process.env.TORAUSWAHL_BILDER;
// Reihenfolge so, dass in Spiel 1 FC Nord zu Hause spielt.
const TEAMS = ['SC Ost', 'SV Süd', 'TSV West', 'FC Nord'].map((name, i) => ({ id: `00000000-0000-4000-8000-000000009f0${String(i + 1)}`, name }));

function turnier(): Record<string, unknown> {
  const date = new Date(Date.now() - 86_400_000).toISOString().split('T')[0];
  return mitSpielplan({
    id: TOURNAMENT, status: 'published', sport: 'football', sportId: 'football-indoor', tournamentType: 'classic', mode: 'classic',
    numberOfFields: 1, numberOfTeams: 4, numberOfGroups: 1, groupSystem: 'roundRobin', finals: { enabled: false },
    groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, gameDuration: 10, breakDuration: 2, finalRoundDuration: 10,
    placementLogic: ['points', 'goalDifference', 'goalsFor'],
    isKidsTournament: false, hideScoresForPublic: false, hideRankingsForPublic: false, resultMode: 'goals',
    pointSystem: { win: 3, draw: 1, loss: 0 }, title: 'Hallencup Nord', ageClass: 'U12',
    date, timeSlot: '10:00 - 14:00', startDate: date, startTime: '10:00', location: { name: 'Halle Nord' },
    teams: TEAMS, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  });
}

const zeile = (page: Page) => page.getByRole('article', { name: /^Spiel 1:/ });
const tippeZeile = (page: Page): Promise<void> => zeile(page).getByText('FC Nord').first().click();

async function bild(page: Page, name: string, projekt: string): Promise<void> {
  if (!BILDER) { return; }
  mkdirSync(BILDER, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(BILDER, `${name}-${projekt}.png`), animations: 'disabled' });
}

/** Tor mit Rückennummer bzw. ohne. */
async function tor(page: Page, seite: 'home' | 'away', nummer?: number): Promise<void> {
  await page.getByTestId(`goal-button-${seite}`).click();
  await wartePicker(page);
  const picker = page.getByTestId('number-picker');
  if (nummer === undefined) {
    await picker.getByRole('button', { name: 'ohne Nummer' }).click();
  } else {
    await page.keyboard.type(String(nummer));
    await page.keyboard.press('Enter');
  }
  await expect(picker).toBeHidden();
}

async function spiele(page: Page): Promise<void> {
  await page.goto(`/#/tournament/${TOURNAMENT}/live`);
  await page.getByTestId('match-start-button').click({ timeout: 15_000 });
  await expect(page.getByTestId('match-pause-button')).toBeVisible();
  await tor(page, 'home', 9);
  await tor(page, 'home', 7);
  await tor(page, 'away');
  await expect(page.getByTestId('scoreboard-score')).toHaveText('2:1');
  await abpfiffHalten(page);
  await expect(page.getByTestId('match-correct-button')).toBeVisible({ timeout: 15_000 });
}

/** Stand im Dialog eingeben und weiter zum Grund. */
async function standEingeben(page: Page, heim: number, gast: number): Promise<void> {
  await page.getByTestId('cockpit-korrektur-home').fill(String(heim));
  await page.getByTestId('cockpit-korrektur-away').fill(String(gast));
  await page.getByTestId('cockpit-korrektur-weiter').click();
  await expect(page.getByTestId('result-entry-reason-dialog')).toBeVisible();
}

async function grund(page: Page, wahl: 'input_error' | 'spielabbruch' = 'input_error'): Promise<void> {
  if (wahl === 'spielabbruch') {
    await page.getByTestId('result-entry-reason').selectOption('other');
    await page.getByTestId('result-entry-abandoned').click();
  } else {
    await page.getByTestId('result-entry-reason').selectOption(wahl);
  }
  await page.getByTestId('result-entry-save').click();
}

async function oeffneDialog(page: Page, weg: 'spielplan' | 'cockpit', heim: number, gast: number): Promise<void> {
  if (weg === 'spielplan') {
    await page.goto(`/#/tournament/${TOURNAMENT}/schedule`);
    await tippeZeile(page);
  }
  await page.getByTestId(weg === 'cockpit' ? 'match-correct-button' : 'match-action-correct').click();
  await standEingeben(page, heim, gast);
}

/** Titel, Liste und Tasten stehen links und rechts auf einer Linie. */
async function kantenBuendig(page: Page): Promise<void> {
  const dialog = page.getByTestId('result-entry-goals-dialog');
  await page.waitForTimeout(400); // Einblende-Bewegung des Fensters
  const kante = async (ziel: Locator) => {
    const box = (await ziel.boundingBox())!;
    return { links: Math.round(box.x), rechts: Math.round(box.x + box.width) };
  };
  const zeile = await kante(dialog.getByTestId('result-entry-goal-choice').first());
  expect((await kante(dialog.getByRole('heading'))).links, 'Titel links').toBe(zeile.links);
  expect((await kante(page.getByTestId('result-entry-goals-cancel'))).links, 'Abbrechen links').toBe(zeile.links);
  expect((await kante(page.getByTestId('result-entry-goals-save'))).rechts, 'Speichern rechts').toBe(zeile.rechts);
}

/** Entfallene Zeile: Markierung ohne Einzug; am PC steht die Minute in derselben Spalte wie bei den gültigen Toren. */
async function verlaufBuendig(page: Page): Promise<void> {
  const mark = page.getByTestId('event-removed-mark').first();
  const links = (await mark.boundingBox())!.x;
  expect(Math.abs(links - (await mark.locator('..').boundingBox())!.x), 'Markierung auf der Textkante').toBeLessThanOrEqual(1);
  const platz = page.getByTestId('event-edit-placeholder');
  if ((await platz.count()) === 0) { return; } // schmale Liste hat keine eigene Stift-Spalte
  const zeit = async (reihe: Locator) => Math.round((await reihe.locator(':scope > div > span').first().boundingBox())!.x);
  const gueltig = page.locator('[data-event-type="GOAL"]:not([data-testid])').first();
  expect(await zeit(page.getByTestId('event-row-removed').first()), 'Minute in der Spalte').toBe(await zeit(gueltig));
}

/** Die Auswahl: Kandidaten, gesperrt ohne Wahl, dann die genannte Nummer. */
async function waehle(page: Page, nummer: number): Promise<void> {
  const dialog = page.getByTestId('result-entry-goals-dialog');
  await expect(dialog).toBeVisible();
  const tore = dialog.getByTestId('result-entry-goal-choice');
  await expect(tore).toHaveCount(2);
  await expect(tore.first()).toContainText('#9');
  await expect(tore.first()).not.toContainText('FC Nord');
  await expect(tore.first()).toHaveAccessibleName(/^Tor\sFC\sNord\s#9,\s\d+\.\sMinute$/);
  await expect(tore.first()).toContainText(/\d+\. Minute/);
  await expect(tore.last()).toContainText('#7');
  await kantenBuendig(page);
  await expect(page.getByTestId('result-entry-goals-save')).toBeDisabled();
  for (const zeileBox of await tore.all()) {
    expect((await zeileBox.boundingBox())!.height, 'Zeile ≥ 44 px').toBeGreaterThanOrEqual(44);
  }
  await tore.filter({ hasText: `#${String(nummer)}` }).click();
  await expect(page.getByTestId('result-entry-goals-save')).toBeEnabled();
}

async function speichere(page: Page): Promise<void> {
  await page.getByTestId('result-entry-goals-save').click();
  await expect(page.getByTestId('result-entry-goals-dialog')).toHaveCount(0);
}

async function torschuetzen(page: Page): Promise<string[]> {
  await page.goto(`/#/tournament/${TOURNAMENT}/standings`);
  await page.getByRole('tab', { name: 'Endstand' }).or(page.getByRole('button', { name: 'Endstand' })).first().click();
  await expect(page.getByTestId('final-scorers')).toBeVisible({ timeout: 15_000 });
  const alle = page.getByRole('button', { name: 'Alle Torschützen anzeigen' });
  if (await alle.isVisible()) { await alle.click(); }
  await expect(page.getByTestId('final-scorer-row').first()).toBeVisible();
  return (await page.getByTestId('final-scorer-row').allInnerTexts()).map((text) => text.replace(/\s+/g, ' ').trim());
}

/** Verlauf im Cockpit (der Spielplan eines lokalen Turniers liest die Einträge der Spielsteuerung nicht). */
async function oeffneVerlauf(page: Page, matchId: string): Promise<void> {
  await page.goto(`/#/tournament/${TOURNAMENT}/live?matchId=${matchId}`);
  await expect(page.getByTestId('scoreboard-score')).toBeVisible({ timeout: 15_000 });
  // Am Handy öffnet eine Taste die Liste, am PC steht sie neben dem Spielfeld.
  if ((page.viewportSize()?.width ?? 0) < 1024) {
    await page.getByTestId('match-event-log-button').click();
    await expect(page.getByTestId('event-log-sheet')).toBeVisible();
  }
}

const spielEins = (daten: Record<string, unknown>): string =>
  (daten.matches as { id: string; matchNumber: number }[]).find((m) => m.matchNumber === 1)!.id;

test.describe('hf-9ld9 Torauswahl bei der Korrektur', () => {
  test.beforeEach(({ page: _page }, testInfo) => {
    test.skip(!['mobile-md', 'desktop'].includes(testInfo.project.name), 'Handy 390 und PC');
  });

  for (const weg of ['spielplan', 'cockpit'] as const) {
    test(`@EK-011 ${weg}: 2:1 → 1:1 fragt #9 oder #7, speichert erst mit Wahl; Liste und Verlauf passen; @EK-074 zurück`, async ({ page, seedIndexedDB }, testInfo) => {
      await seedIndexedDB({ tournaments: [turnier()] });
      await spiele(page);
      await oeffneDialog(page, weg, 1, 1);
      await grund(page);
      await waehle(page, 7);
      await bild(page, `auswahl-${weg}`, testInfo.project.name);
      await speichere(page);

      const danach = await torschuetzen(page);
      expect(danach.join(' | ')).toContain('#9');
      expect(danach.join(' | ')).not.toContain('#7');
      await bild(page, `liste-${weg}`, testInfo.project.name);

      await oeffneVerlauf(page, spielEins(turnier()));
      await expect(page.getByTestId('event-row-removed')).toHaveCount(1);
      await expect(page.getByTestId('event-removed-mark')).toHaveText('entfallen durch Korrektur');
      await verlaufBuendig(page);
      await bild(page, `verlauf-${weg}`, testInfo.project.name);

      await oeffneDialog(page, 'spielplan', 2, 1);
      await expect(page.getByTestId('result-entry-goal-returns')).toHaveText('Tor FC Nord #7 zählt wieder');
      await expect(page.getByTestId('result-entry-goal-instead')).toHaveAttribute('aria-pressed', 'false');
      await bild(page, `zurueck-${weg}`, testInfo.project.name);
      await grund(page);
      await expect(page.getByTestId('result-entry-reason-dialog')).toHaveCount(0);
      const wieder = await torschuetzen(page);
      expect(wieder.join(' | ')).toContain('#7');
      await oeffneVerlauf(page, spielEins(turnier()));
      await expect(page.getByTestId('event-row-removed')).toHaveCount(0);
    });
  }

  test('@EK-072 „Spielabbruch“: keine Auswahl, keine Hinweise, alle Tore bleiben', async ({ page, seedIndexedDB }) => {
    await seedIndexedDB({ tournaments: [turnier()] });
    await spiele(page);
    await oeffneDialog(page, 'spielplan', 0, 1);
    await page.getByTestId('result-entry-reason').selectOption('other');
    await page.getByTestId('result-entry-abandoned').click();
    await expect(page.getByTestId('result-entry-goal-hints')).toHaveCount(0);
    await page.getByTestId('result-entry-save').click();
    await expect(page.getByTestId('result-entry-reason-dialog')).toHaveCount(0);
    await expect(page.getByTestId('result-entry-goals-dialog')).toHaveCount(0);
    const liste = await torschuetzen(page);
    expect(liste.join(' | ')).toContain('#9');
    expect(liste.join(' | ')).toContain('#7');
  });

  test('@EK-032 inzwischen geändert: die Auswahl wird verworfen, nichts gespeichert', async ({ page, context, seedIndexedDB }) => {
    await seedIndexedDB({ tournaments: [turnier()] });
    await spiele(page);
    await oeffneDialog(page, 'spielplan', 1, 1);
    await grund(page);
    await waehle(page, 7);

    const zweite = await context.newPage();
    await oeffneDialog(zweite, 'spielplan', 2, 2);
    await grund(zweite);
    await expect(zweite.getByTestId('result-entry-reason-dialog')).toHaveCount(0);
    await expect(zeile(zweite)).toContainText(/2\s?:\s?2|Nord\D*2.*Ost\D*2/, { timeout: 10_000 }); // erst gespeichert, dann klickt das erste Fenster

    await page.getByTestId('result-entry-goals-save').click();
    await expect(page.getByTestId('cockpit-korrektur-stale')).toContainText('2:2');
    await expect(page.getByTestId('result-entry-goals-dialog')).toHaveCount(0);
    await page.getByTestId('cockpit-korrektur-cancel').click();
    const liste = await torschuetzen(page);
    expect(liste.join(' | ')).toContain('#7');
  });
});
