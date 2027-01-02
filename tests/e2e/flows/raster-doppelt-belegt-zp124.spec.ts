/**
 * E2E @ZP-124: Liegen zwei Spiele zur selben Zeit auf demselben Feld, zeigt das Raster beide.
 * Offline (Gast = Turnierleitung), eingefrorene Zeit. Daten: zwei Felder; 10:00 Spiel 1 und 2, 10:13 Spiel 3 und 4
 * beide auf Feld 1 (doppelt belegt), 10:26 Spiel 5 auf Feld 1.
 * Bilder: Ordner aus ZP124_SCR (PC 1280/1440, hell/dunkel, kurze und 50 Zeichen lange Namen). Hohes Fenster statt
 * `fullPage`: dessen Größenwechsel kann die App auf die Liste zurückschalten (@ZP-111).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page, TestInfo } from '@playwright/test';
import { test, expect } from '../helpers/test-fixtures';
import { buildVisualTournament, freezeClock, FIXED_DATE } from '../visual/helpers';

const ID = 'zp124-tournament';
const uuid = (n: number): string => `00000000-0000-4000-8000-0000000124${String(n).padStart(2, '0')}`;
const KURZ = ['FC Nordstadt', 'SV Südpark', 'TSV Westtal', 'BSC Ostring'];
const LANG = [
  'Sportfreunde Nordstadt-Rosengarten 1924 U12 weiß I',
  'Spielvereinigung Südpark/Mühlenfeld Jugend U12 II',
  'Turn- und Sportverein Westtal an der Aue U12 blau',
  'Ballsportclub Ostring Wiesengrund Nachwuchs U12 I',
];

const turnier = (namen: string[]): Record<string, unknown> => {
  const teams = namen.map((name, i) => ({ id: uuid(i + 1), name }));
  const spiel = (nr: number, uhr: string, field: number, a: number, b: number) => ({
    id: uuid(10 + nr), matchNumber: nr, round: nr, field, group: 'A', phase: 'groupStage', isFinal: false, matchStatus: 'scheduled',
    scheduledTime: `${FIXED_DATE}T${uhr}:00`, slotA: { kind: 'team', teamId: teams[a].id }, slotB: { kind: 'team', teamId: teams[b].id },
  });
  return buildVisualTournament({
    id: ID,
    title: 'Hallencup Ost',
    extra: {
      teams,
      numberOfFields: 2,
      fields: [{ id: 'field-1', defaultName: 'Feld 1' }, { id: 'field-2', defaultName: 'Feld 2' }],
      groupPhaseGameDuration: 10,
      groupPhaseBreakDuration: 3,
      matches: [spiel(1, '10:00', 1, 0, 1), spiel(2, '10:00', 2, 2, 3), spiel(3, '10:13', 1, 0, 2), spiel(4, '10:13', 1, 1, 3), spiel(5, '10:26', 1, 0, 3)],
    },
  });
};

const kopf = (page: Page, nr: number) => page.locator(`xpath=//span[normalize-space()='Spiel ${nr}']`).first();
const griff = (page: Page, nr: number) => page.locator(`xpath=//span[normalize-space()='Spiel ${nr}']/preceding-sibling::div[1]`).first();
const karte = (page: Page, nr: number) => kopf(page, nr).locator('xpath=ancestor::div[2]');
const zaehler = (page: Page) => page.getByTestId('schedule-unsaved-count');

async function kasten(page: Page, nr: number) {
  const box = await karte(page, nr).boundingBox();
  if (!box) { throw new Error(`Spiel ${nr} nicht sichtbar`); }
  return box;
}

/** Freier Platz in Feld 2 auf der Höhe von Spiel `nr`. */
async function freierPlatz(page: Page, nr: number) {
  const spalte = await page.getByText('Feld 2', { exact: true }).first().boundingBox();
  if (!spalte) { throw new Error('Spalte Feld 2 nicht sichtbar'); }
  const zeile = await kasten(page, nr);
  return { x: spalte.x + spalte.width / 2, y: zeile.y + zeile.height / 2 };
}

/** Mitte der Zelle 10:13 / Feld 1 (über die dort sichtbaren Karten 3 und 4). */
async function doppelPlatz(page: Page) {
  const boxen = [];
  for (const nr of [3, 4]) {
    if (await kopf(page, nr).count() > 0) { boxen.push(await kasten(page, nr)); }
  }
  const oben = Math.min(...boxen.map((b) => b.y));
  const unten = Math.max(...boxen.map((b) => b.y + b.height));
  return { x: boxen[0].x + boxen[0].width / 2, y: (oben + unten) / 2 };
}

async function ziehe(page: Page, nr: number, ziel: () => Promise<{ x: number; y: number }>) {
  await karte(page, nr).scrollIntoViewIfNeeded();
  const [von, k] = [await griff(page, nr).boundingBox(), await kasten(page, nr)];
  if (!von) { throw new Error('Griff nicht sichtbar'); }
  const start = { x: von.x + von.width / 2, y: von.y + von.height / 2 };
  const z = await ziel();
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 20, start.y + 20, { steps: 5 });
  await page.mouse.move(z.x - (k.x + k.width / 2 - start.x), z.y - (k.y + k.height / 2 - start.y), { steps: 15 });
  await page.mouse.up();
}

const ordner = (testInfo: TestInfo): string => {
  const pfad = process.env.ZP124_SCR ?? testInfo.outputDir;
  mkdirSync(pfad, { recursive: true });
  return pfad;
};

test.describe('@ZP-124 Raster: doppelt belegter Platz', () => {
  test.beforeEach(({ browserName }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt Fenstergröße selbst');
  });

  async function oeffne(page: Page, seedIndexedDB: (d: Record<string, unknown>) => Promise<void>, o: { namen?: string[]; breite?: number; hoehe?: number; thema?: 'light' | 'dark'; sprache?: 'de' | 'en' } = {}) {
    await page.setViewportSize({ width: o.breite ?? 1440, height: o.hoehe ?? 900 });
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: o.thema ?? 'light' });
    await freezeClock(page);
    await page.addInitScript((language) => localStorage.setItem('hallenfussball-settings', JSON.stringify({ language })), o.sprache ?? 'de');
    await seedIndexedDB({ tournaments: [turnier(o.namen ?? KURZ)] });
    await page.goto(`/#/tournament/${ID}/schedule`);
    await page.getByTestId('schedule-edit-start').click({ timeout: 15_000 });
    await page.getByTestId('schedule-view-grid').click();
    await expect(kopf(page, 5)).toBeVisible();
  }

  for (const breite of [1280, 1440]) {
    for (const thema of ['light', 'dark'] as const) {
      for (const [art, namen] of [['kurz', KURZ], ['lang', LANG]] as const) {
        test(`@ZP-124 ${breite} ${thema} ${art}: beide Spiele lesbar, Platz gekennzeichnet`, async ({ page, seedIndexedDB }, testInfo) => {
          await oeffne(page, seedIndexedDB, { namen: [...namen], breite, hoehe: 1640, thema });
          await page.screenshot({ path: join(ordner(testInfo), `raster-${breite}-${thema}-${art}.png`), animations: 'disabled' });

          await expect(kopf(page, 3)).toBeVisible();
          await expect(kopf(page, 4)).toBeVisible();
          await expect(karte(page, 3)).toContainText(namen[0]);
          await expect(karte(page, 4)).toContainText(namen[3]);
          await expect(page.getByTestId('raster-doppelt')).toHaveText('Doppelt belegt');
        });
      }
    }
  }

  for (const fall of [
    { sprache: 'de', meldung: 'Dieser Platz ist doppelt belegt.', marke: 'Doppelt belegt' },
    { sprache: 'en', meldung: 'This slot is double-booked.', marke: 'Double-booked' },
  ] as const) {
    test(`@ZP-124 ${fall.sprache}: ein drittes Spiel auf den Platz ändert nichts und wird gemeldet`, async ({ page, seedIndexedDB }, testInfo) => {
      await oeffne(page, seedIndexedDB, { sprache: fall.sprache });
      await karte(page, 5).scrollIntoViewIfNeeded();
      const vorher = await kasten(page, 5);
      const zaehlerVorher = await zaehler(page).textContent();
      await ziehe(page, 5, () => doppelPlatz(page));
      // erst wenn die Zieh-Vorschau weg ist, zeigt das Bild den Stand nach dem Ablegen
      await expect(page.getByText('Spiel 5', { exact: true })).toHaveCount(1);
      await page.screenshot({ path: join(ordner(testInfo), `ablegen-${fall.sprache}.png`), animations: 'disabled' });

      await expect(page.getByText(fall.meldung)).toBeVisible();
      await expect(page.getByTestId('raster-doppelt')).toHaveText(fall.marke);
      expect(await zaehler(page).textContent()).toBe(zaehlerVorher);
      await expect.poll(() => kasten(page, 5)).toEqual(vorher);
      await expect(kopf(page, 3)).toBeVisible();
      await expect(kopf(page, 4)).toBeVisible();
    });
  }

  for (const nr of [3, 4]) {
    test(`@ZP-124 Spiel ${nr} lässt sich einzeln auf einen freien Platz ziehen, die Kennzeichnung verschwindet`, async ({ page, seedIndexedDB }) => {
      await oeffne(page, seedIndexedDB);
      await ziehe(page, nr, () => freierPlatz(page, 5));
      await expect(zaehler(page)).toContainText('1 Änderung nicht gespeichert');
      await expect(page.getByTestId('raster-doppelt')).toHaveCount(0);
      const spalte = await freierPlatz(page, 5);
      const verschoben = await kasten(page, nr);
      expect(verschoben.x).toBeLessThan(spalte.x);
      expect(verschoben.x + verschoben.width).toBeGreaterThan(spalte.x);
      await expect(kopf(page, nr === 3 ? 4 : 3)).toBeVisible();
    });
  }
});
