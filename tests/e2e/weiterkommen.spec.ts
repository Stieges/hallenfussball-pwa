/**
 * „Weiterkommen festlegen“ in der echten App ohne Konto (hf-pt8f, @TM-062, @TM-081, @TM-231, @TM-233, @ET-006, @LZ-015),
 * Handy 390 px und Laptop 1440 px: Halbfinale 1 „beide nicht angetreten“ → „Später festlegen“ → „Offene Punkte“ →
 * festlegen → übrige Spiele → vollständiger Endstand. Je Gerät Bilder (nach WK_BILDER) und Messung ohne HART-Befund.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { test, expect } from './helpers/test-fixtures';
import { buildVisualTournament } from './visual/helpers';
import { animationenFertig } from './helpers/animationenFertig';
import { neuLaden } from './helpers/neuLaden';
// @ts-expect-error – .mjs ohne Typen; die echte Messfunktion von `npm run visual:metrics`
import { messeSeite } from '../../scripts/visual-metrics/browser-messung.mjs';

const GRENZEN = {
  'ueberlauf.dokument': 1, 'ueberlauf.element': 1, 'text.abgeschnitten': 1, 'ueberlappung.text': 2, 'verdeckt.bedienelement': true,
  'titel.wortbruch': 0, 'kontrast.text': 4.5, 'kontrast.text-gross': 3, 'touch.min': 44, 'touch.primaer': 56, 'primaer.sichtbar': 0, 'schrift.min': 11,
};

const ID = 'wk-weiterkommen';
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [NORD, SUED, WEST, BERG] = [uuid(0xa1), uuid(0xa2), uuid(0xa3), uuid(0xa4)];
const [HF1, HF2, PLATZ3, FINALE] = [uuid(701), uuid(702), uuid(703), uuid(704)];

const team = (teamId: string) => ({ kind: 'team', teamId });
const aus = (matchId: string, role: 'winner' | 'loser') => ({ kind: 'pending', source: { kind: 'matchResult', matchId, role } });
const spiel = (id: string, matchNumber: number, time: string, label: string, slotA: unknown, slotB: unknown, extra: Record<string, unknown> = {}) => ({
  id, round: matchNumber, matchNumber, field: 1, label, isFinal: true, phase: 'semifinal', slotA, slotB,
  scheduledTime: `2026-03-14T${time}:00`, time, matchStatus: 'scheduled', status: 'SCHEDULED', ...extra,
});

function turnier(): Record<string, unknown> {
  const basis = buildVisualTournament({
    id: ID, title: 'Hallencup Nord',
    extra: { groupSystem: 'groupsAndFinals', finals: { final: true, thirdPlace: true, fifthSixth: false, seventhEighth: false } },
  });
  const namen = ['FC Nord', 'SV Süd', 'TSV West', 'DJK Berg'];
  return {
    ...basis,
    teams: [NORD, SUED, WEST, BERG].map((id, index) => ({ id, name: namen[index] })),
    matches: [
      // Nummern, Zeiten und Teams wie in den freigegebenen Bildern
      spiel(HF1, 7, '14:00', '1. Halbfinale', team(NORD), team(BERG)),
      spiel(HF2, 8, '14:15', '2. Halbfinale', team(SUED), team(WEST), { matchStatus: 'finished', status: 'FINISHED', scoreA: 2, scoreB: 1, finishedAt: '2026-03-14T14:25:00.000Z' }),
      spiel(PLATZ3, 9, '14:30', 'Spiel um Platz 3', aus(HF1, 'loser'), team(WEST), { phase: 'thirdPlace', finalType: 'thirdPlace' }),
      spiel(FINALE, 10, '14:45', 'Finale', aus(HF1, 'winner'), team(SUED), { phase: 'final', finalType: 'final' }),
    ],
  };
}

const GERAETE = [
  { name: '390', width: 390, height: 844, art: 'handy' },
  { name: '1440', width: 1440, height: 900, art: 'laptop' },
] as const;
type Geraet = (typeof GERAETE)[number];

async function bild(page: Page, outputDir: string, name: string): Promise<void> {
  const ordner = process.env.WK_BILDER ?? outputDir;
  mkdirSync(ordner, { recursive: true });
  await animationenFertig(page);
  await page.screenshot({ path: join(ordner, `${name}.png`) });
}

async function ohneHartBefund(page: Page, geraet: Geraet, wo: string): Promise<void> {
  await animationenFertig(page);
  const m: { befunde: { metrik: string; selektor: string; ist: unknown; schwere?: string }[] } = await page.evaluate(messeSeite, {
    art: geraet.art, g: GRENZEN, randPx: 0, primarySelektor: '[data-primary], [data-variant="primary"]', extraInhalte: [],
  });
  expect(m.befunde.filter((b) => b.schwere === undefined || b.schwere === 'HART'), `${wo} ${geraet.name}`).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'keine waagerechte Rollleiste').toBe(true);
}

const sichtbar = (page: Page, testId: string): Locator => page.locator(`[data-testid="${testId}"]:visible`).first();

async function blattOeffnen(page: Page, matchId: string): Promise<void> {
  await sichtbar(page, `match-actions-open-${matchId}`).click();
  await expect(page.getByTestId('match-action-menu')).toBeVisible();
}

async function wertungOeffnen(page: Page, matchId: string): Promise<void> {
  await blattOeffnen(page, matchId);
  await page.getByTestId('match-action-forfeit').click();
}

async function ergebnis(page: Page, matchId: string, heim: string, gast: string): Promise<void> {
  const feld = (seite: 'home' | 'away') => page.locator(`[data-testid="final-score-input-${matchId}-${seite}"]:visible, [data-testid="match-score-input-${matchId}-${seite}"]:visible`).first();
  await feld('home').fill(heim);
  await feld('away').fill(gast);
  await page.locator(`[data-testid="final-score-save-${matchId}"]:visible, [data-testid="match-score-save-${matchId}"]:visible`).first().click();
}

test.describe('Weiterkommen festlegen ohne Konto (@TM-062, @TM-231)', () => {
  test.beforeEach(({ browserName }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt Fenstergröße selbst');
  });

  for (const geraet of GERAETE) {
    test(`${geraet.name}: beide nicht angetreten → später → Offene Punkte → festlegen → vollständiger Endstand`, async ({ page, seedIndexedDB }, testInfo) => {
      await page.setViewportSize({ width: geraet.width, height: geraet.height });
      await seedIndexedDB({ tournaments: [turnier()] });
      await page.goto(`/#/tournament/${ID}/schedule`);

      await wertungOeffnen(page, HF1);
      await page.getByTestId('forfeit-choice-both').click();
      await expect(page.getByTestId('forfeit-dialog')).toContainText('Danach legst du fest, wer weiterkommt.');
      await page.getByTestId('forfeit-confirm').click();

      // gleich danach fragt die App (@TM-062); die Adresse nennt das Spiel
      const dialog = page.getByTestId('advancement-dialog');
      await expect(dialog).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`weiterkommen=${HF1}`));
      await expect(page.getByRole('heading', { name: 'Halbfinale 1: Weiterkommen festlegen' })).toBeVisible();
      await ohneHartBefund(page, geraet, 'Dialog');
      await bild(page, testInfo.outputDir, `dialog-halbfinale-${geraet.name}`);

      await page.getByTestId('advancement-later').click();
      await expect(dialog).toHaveCount(0);
      await expect(page).not.toHaveURL(/weiterkommen=/);

      await sichtbar(page, 'offene-punkte-knopf').click();
      const eintrag = page.getByTestId(`offene-punkte-festlegen-${HF1}`);
      await expect(eintrag).toContainText('Beide Teams nicht angetreten');
      await ohneHartBefund(page, geraet, 'Offene Punkte');
      await bild(page, testInfo.outputDir, `offene-punkte-${geraet.name}`);
      await eintrag.click();

      // Neuladen behält den Dialog
      await expect(dialog).toBeVisible();
      await neuLaden(page);
      await expect(dialog).toBeVisible();
      const festlegen = page.getByTestId('advancement-confirm');
      await expect(festlegen).toBeDisabled();
      await page.getByTestId(`advancement-choice-B`).click();
      await page.getByTestId('advancement-reason').fill('Los');
      await expect(page.getByTestId('advancement-outcome')).toContainText('DJK Berg');
      await bild(page, testInfo.outputDir, `dialog-gewaehlt-${geraet.name}`);
      await festlegen.click();
      await expect(dialog).toHaveCount(0);
      await expect(sichtbar(page, 'offene-punkte-knopf')).toHaveCount(0);

      await ergebnis(page, PLATZ3, '1', '0');
      await ergebnis(page, FINALE, '3', '1');
      await page.goto(`/#/tournament/${ID}/standings`);
      await page.getByRole('button', { name: 'Endstand', exact: true }).or(page.getByRole('tab', { name: 'Endstand', exact: true })).click();
      const zeilen = page.getByTestId('final-standing-row');
      await expect(zeilen).toHaveCount(4);
      await expect(zeilen.nth(0)).toContainText('DJK Berg');
      await expect(zeilen.nth(1)).toContainText('SV Süd');
      await expect(zeilen.nth(2)).toContainText('FC Nord');
      await expect(zeilen.nth(3)).toContainText('TSV West');
      await bild(page, testInfo.outputDir, `endstand-${geraet.name}`);
    });

    test(`${geraet.name}: am Spiel „… ändern“ – Aktionsblatt nennt das Spiel, Dialog zeigt die bisherige Wahl (@TM-233)`, async ({ page, seedIndexedDB }, testInfo) => {
      await page.setViewportSize({ width: geraet.width, height: geraet.height });
      await seedIndexedDB({ tournaments: [turnier()] });
      await page.goto(`/#/tournament/${ID}/schedule`);
      await wertungOeffnen(page, HF1);
      await page.getByTestId('forfeit-choice-both').click();
      await page.getByTestId('forfeit-confirm').click();
      const dialog = page.getByTestId('advancement-dialog');
      await expect(dialog).toBeVisible();

      const blatt = page.getByTestId('match-action-menu');
      await page.getByTestId('advancement-later').click();
      await blattOeffnen(page, HF1);
      await expect(blatt).toContainText('Halbfinale 1');
      await expect(page.getByTestId('match-action-advancement')).toHaveText(/Weiterkommen festlegen/);
      await bild(page, testInfo.outputDir, `aktionsblatt-${geraet.name}`);
      await page.getByTestId('match-action-advancement').click();
      await page.getByTestId(`advancement-choice-B`).click();
      await page.getByTestId('advancement-reason').fill('Los');
      await page.getByTestId('advancement-confirm').click();
      await expect(dialog).toHaveCount(0);

      await blattOeffnen(page, HF1);
      await page.getByTestId('match-action-advancement').click();
      await expect(page.getByRole('heading', { name: 'Halbfinale 1: Weiterkommen ändern' })).toBeVisible();
      await expect(page.getByTestId('advancement-previous')).toContainText('DJK Berg');
      await expect(page.getByTestId('advancement-reason')).toHaveValue('');
      await ohneHartBefund(page, geraet, 'Ändern');
      await bild(page, testInfo.outputDir, `dialog-aendern-${geraet.name}`);
    });
  }

  test('@TM-233 ist das Finale schon gespielt, bleibt die Festlegung lesbar; Finale „beide“ fragt nach den Plätzen (@LZ-015)', async ({ page, seedIndexedDB }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedIndexedDB({ tournaments: [turnier()] });
    await page.goto(`/#/tournament/${ID}/schedule`);
    const dialog = page.getByTestId('advancement-dialog');
    await wertungOeffnen(page, HF1);
    await page.getByTestId('forfeit-choice-both').click();
    await page.getByTestId('forfeit-confirm').click();
    await page.getByTestId('advancement-choice-B').click();
    await page.getByTestId('advancement-reason').fill('Los');
    await page.getByTestId('advancement-confirm').click();
    await expect(dialog).toHaveCount(0);

    await blattOeffnen(page, HF1);
    await expect(page.getByTestId('match-action-advancement')).toHaveText(/Weiterkommen ändern/);
    await bild(page, testInfo.outputDir, 'aktionsblatt-festgelegt-390');
    await page.getByTestId('match-action-menu-close').click();

    await wertungOeffnen(page, FINALE);
    await page.getByTestId('forfeit-choice-both').click();
    await expect(page.getByTestId('forfeit-dialog')).toContainText('Danach legst du fest, wer auf welchem Platz steht.');
    await page.getByTestId('forfeit-confirm').click();
    await expect(page.getByRole('heading', { name: 'Finale: Plätze festlegen' })).toBeVisible();
    await expect(page.getByTestId('advancement-choice-shared')).toHaveCount(0);
    await bild(page, testInfo.outputDir, 'dialog-finale-390');
    await page.getByTestId('advancement-later').click();

    // das Folgespiel ist begonnen: die Aktion bleibt, der Dialog ist nur lesbar
    await blattOeffnen(page, HF1);
    await page.getByTestId('match-action-advancement').click();
    await expect(page.getByTestId('advancement-locked')).toBeVisible();
    await expect(page.getByTestId('advancement-confirm')).toHaveCount(0);
    await ohneHartBefund(page, GERAETE[0], 'gesperrt');
    await bild(page, testInfo.outputDir, 'dialog-gesperrt-390');
  });

  test('@TM-234 Spiel um Platz 3 läuft schon mit FC Nord: nur DJK Berg wählbar, mit Grund', async ({ page, seedIndexedDB }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const lage = turnier() as { matches: Record<string, unknown>[] };
    lage.matches = lage.matches.map((m) => (m.id !== PLATZ3 ? m : {
      ...m, slotA: { kind: 'team', teamId: NORD, resolvedFrom: { kind: 'matchResult', matchId: HF1, role: 'loser' } }, matchStatus: 'running', status: 'RUNNING',
    }));
    await seedIndexedDB({ tournaments: [lage] });
    await page.goto(`/#/tournament/${ID}/schedule`);
    await wertungOeffnen(page, HF1);
    await page.getByTestId('forfeit-choice-both').click();
    await page.getByTestId('forfeit-confirm').click();

    await expect(page.getByTestId('advancement-choice-A')).toBeDisabled();
    await expect(page.getByTestId('advancement-dialog')).toContainText('Nicht möglich: Das Spiel um Platz 3 läuft schon oder ist gespielt.');
    await page.getByTestId('advancement-choice-B').click();
    await page.getByTestId('advancement-reason').fill('Los');
    await ohneHartBefund(page, GERAETE[0], 'Wahl blockiert');
    await bild(page, testInfo.outputDir, 'dialog-wahl-blockiert-390');
    await page.getByTestId('advancement-confirm').click();
    await expect(page.getByTestId('advancement-dialog')).toHaveCount(0);
  });

  test('@ET-006 „teilen“ nur beim Platzierungsspiel: Spiel um Platz 3 ja, Halbfinale nein', async ({ page, seedIndexedDB }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedIndexedDB({ tournaments: [turnier()] });
    await page.goto(`/#/tournament/${ID}/schedule`);
    await wertungOeffnen(page, HF1);
    await page.getByTestId('forfeit-choice-both').click();
    await page.getByTestId('forfeit-confirm').click();
    await expect(page.getByTestId('advancement-dialog')).toBeVisible();
    await expect(page.getByTestId('advancement-choice-shared')).toHaveCount(0);
    await page.getByTestId(`advancement-choice-B`).click();
    await page.getByTestId('advancement-reason').fill('Los');
    await page.getByTestId('advancement-confirm').click();
    await expect(page.getByTestId('advancement-dialog')).toHaveCount(0);

    await wertungOeffnen(page, PLATZ3);
    await page.getByTestId('forfeit-choice-both').click();
    await page.getByTestId('forfeit-confirm').click();
    await expect(page.getByTestId('advancement-choice-shared')).toBeVisible();
    await bild(page, testInfo.outputDir, 'dialog-platz3-390');
  });
});
