/**
 * E2E (offline, Gast = Turnierleitung): ein beendetes K.-o.-Spiel wird im Cockpit bzw. im Spielplan korrigiert.
 * @EK-018 (Unentschieden → Strafstoß-Abfrage, Regel-Satz), @EK-053 (Sieger statt Strafstoßschießen; Spielplan und Protokoll),
 * @EK-065 (vorbelegt), @EK-066 („Wieder öffnen“ nur nach Spiel am Feld, führt ins Cockpit), @EK-068/@EK-069 (nur das
 * Strafstoßergebnis), @FU-154 (Direkteingabe, Haupttaste am Handy).
 * Bilder nur, wenn KORREKTUR_BILDER gesetzt ist. Messung: dieselbe wie `npm run visual:metrics` (hartBefunde).
 */
import type { Page } from '@playwright/test';
import { test, expect } from '../helpers/test-fixtures';
import { wartePicker } from '../helpers/cockpitNeu';
import { abpfiffHalten } from '../helpers/abpfiff';
import { hartBefunde } from '../helpers/hallentonPruefstand';
import { neuLaden } from '../helpers/neuLaden';

const NORD = '00000000-0000-4000-8000-0000000000c1';
const OST = '00000000-0000-4000-8000-0000000000c2';
const WEST = '00000000-0000-4000-8000-0000000000c3';
const HF1 = '00000000-0000-4000-8000-0000000027a1';
const FINALE = '00000000-0000-4000-8000-0000000027a2';
const ID = 'e2e-korrektur-strafstoss';

function turnier(tiebreaker = 'shootout', finale: 'scheduled' | 'running' = 'scheduled'): Record<string, unknown> {
  const date = new Date(Date.now() + 86_400_000).toISOString().split('T')[0];
  const sieger = { kind: 'matchResult', matchId: HF1, role: 'winner' };
  return {
    id: ID, status: 'published', publishedAt: new Date().toISOString(), sport: 'football', sportId: 'football-indoor', tournamentType: 'classic', mode: 'classic',
    numberOfFields: 2, numberOfTeams: 3, numberOfGroups: 1, groupSystem: 'groupsAndFinals',
    groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, gameDuration: 10, breakDuration: 2, gamePeriods: 1,
    placementLogic: ['points', 'goalDifference', 'goalsFor'], finals: { enabled: true }, finalsConfig: { preset: 'top-4', tiebreaker },
    matchCockpitSettings: { penaltyShootersPerTeam: 3 },
    isKidsTournament: false, hideScoresForPublic: false, hideRankingsForPublic: false, resultMode: 'goals', pointSystem: { win: 3, draw: 1, loss: 0 },
    title: 'Korrektur-Cup', ageClass: 'U12', date, timeSlot: '10:00 - 14:00', startDate: date, startTime: '10:00', location: { name: 'Halle Nord' },
    teams: [{ id: NORD, name: 'FC Nord' }, { id: OST, name: 'SC Ost' }, { id: WEST, name: 'TSV West' }],
    matches: [
      {
        id: HF1, matchNumber: 1, round: 1, field: 1, phase: 'semifinal', isFinal: true, label: 'Halbfinale 1', teamA: NORD, teamB: OST,
        slotA: { kind: 'team', teamId: NORD }, slotB: { kind: 'team', teamId: OST }, matchStatus: 'scheduled', scheduledTime: `${date}T10:00:00.000Z`, time: '10:00',
      },
      {
        id: FINALE, matchNumber: 2, round: 2, field: 2, phase: 'final', isFinal: true, finalType: 'final', label: 'Finale', teamA: 'TBD', teamB: WEST,
        slotA: { kind: 'pending', source: sieger }, originA: sieger, slotB: { kind: 'team', teamId: WEST }, matchStatus: finale,
        ...(finale === 'running' ? { scoreA: 0, scoreB: 0 } : {}), scheduledTime: `${date}T10:30:00.000Z`, time: '10:30',
      },
    ],
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
}

const zeile = (page: Page) => page.locator(`[data-testid="final-row-${HF1}"], [data-testid="final-card-${HF1}"]`).filter({ visible: true });
/** @SL-289: Schüsse liegen mehr als die Doppeltipp-Sperre (1 s) auseinander. */
const naechsterSchuss = (page: Page): Promise<void> => page.waitForTimeout(1100);

/** Am Spielfeld: Halbfinale 1 endet 2:1, oder 1:1 und FC Nord gewinnt das Strafstoßschießen 2:0. */
async function spieleAmFeld(page: Page, ende: '2:1' | 'strafstoss'): Promise<void> {
  await page.goto(`/#/tournament/${ID}/live`);
  await page.getByTestId('match-start-button').click({ timeout: 15_000 });
  await expect(page.getByTestId('match-pause-button')).toBeVisible();
  const tore = ende === '2:1' ? (['home', 'away', 'home'] as const) : (['home', 'away'] as const);
  for (const seite of tore) {
    await page.getByTestId(`goal-button-${seite}`).click();
    await wartePicker(page);
    await page.keyboard.press('Escape');
  }
  await expect(page.getByTestId('scoreboard-score')).toHaveText(ende === '2:1' ? '2:1' : '1:1');
  await abpfiffHalten(page);
  if (ende === '2:1') {
    await expect(page.getByTestId('scoreboard-state')).toContainText('Ende', { timeout: 10_000 });
    return;
  }
  const dialog = page.getByTestId('penalty-shootout-dialog');
  for (const [nr, taste] of [[1, 'scored'], [1, 'missed'], [2, 'scored'], [2, 'missed']] as const) {
    await dialog.getByTestId(`penalty-shot-${taste}`).click();
    const seite = taste === 'scored' ? 'home' : 'away';
    if (!(nr === 2 && seite === 'away')) {
      await expect(dialog.getByTestId(`penalty-shot-${nr}-${seite}`)).toHaveAttribute('data-state', taste);
      await naechsterSchuss(page);
    }
  }
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('scoreboard-state')).toContainText('Ende', { timeout: 10_000 });
}

/** Direkteingabe im Spielplan: 1:1, Strafstoßschießen 4:3. */
async function trageEin(page: Page): Promise<void> {
  await page.goto(`/#/tournament/${ID}/schedule`);
  await expect(zeile(page)).toHaveCount(1, { timeout: 15_000 });
  const felder = zeile(page).locator('[data-testid^="match-score-input-"], [data-testid^="final-score-input-"]');
  await felder.nth(0).fill('1');
  await felder.nth(1).fill('1');
  await zeile(page).getByRole('button', { name: 'Ergebnis speichern' }).click();
  await page.getByTestId('result-entry-shootout-home').fill('4');
  await page.getByTestId('result-entry-shootout-away').fill('3');
  await page.getByTestId('result-entry-shootout-save').click();
  await expect(page.getByTestId('result-entry-shootout-dialog')).toHaveCount(0);
  await expect(zeile(page)).toContainText(/\(4(:3 i\. E\.)?\)/);
}

/** Korrektur-Dialog aus dem Spielplan öffnen und den Endstand setzen; bei Gleichstand stehen die Strafstoßfelder darunter (@EK-070). */
async function korrigiereImSpielplan(page: Page, heim: number, gast: number): Promise<void> {
  await page.goto(`/#/tournament/${ID}/schedule`);
  await zeile(page).getByText('FC Nord').first().click();
  await page.getByTestId('match-action-correct').click();
  await page.getByTestId('cockpit-korrektur-home').fill(String(heim));
  await page.getByTestId('cockpit-korrektur-away').fill(String(gast));
}

async function tippeSchiessen(page: Page, heim: string, gast: string): Promise<void> {
  await page.getByTestId('cockpit-korrektur-penalty-home').fill(heim);
  await page.getByTestId('cockpit-korrektur-penalty-away').fill(gast);
}

const weiter = (page: Page) => page.getByTestId('cockpit-korrektur-weiter').click();

async function speichereMitGrund(page: Page): Promise<void> {
  await page.getByTestId('result-entry-reason').selectOption('input_error');
  await page.getByTestId('result-entry-save').click();
  await expect(page.getByTestId('result-entry-reason-dialog')).toHaveCount(0);
  await expect(page.getByTestId('cockpit-korrektur-dialog')).toHaveCount(0);
}

test.describe('Korrektur eines K.-o.-Spiels mit Strafstoßschießen', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Setzt die Fenstergröße selbst');
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  test('@EK-053 Cockpit: 1:1 n. E. → 2:1 ohne Abfrage; Spielplan und Protokoll zeigen kein gültiges Strafstoßschießen mehr', async ({ page, seedIndexedDB }) => {
    test.setTimeout(process.env.KORREKTUR_BILDER ? 120_000 : 60_000);
    await seedIndexedDB({ tournaments: [turnier()] });
    await spieleAmFeld(page, 'strafstoss');
    await page.getByTestId('match-correct-button').click();
    await page.getByTestId('cockpit-korrektur-home').fill('2');
    await page.getByTestId('cockpit-korrektur-away').fill('1');
    await page.getByTestId('cockpit-korrektur-weiter').click();
    await expect(page.getByTestId('result-entry-reason-dialog')).toBeVisible();
    await expect(page.getByTestId('result-entry-shootout-dialog')).toHaveCount(0);
    await speichereMitGrund(page);

    await page.goto(`/#/tournament/${ID}/live?matchId=${HF1}`);
    await expect(page.getByTestId('event-retracted-mark').first()).toBeVisible({ timeout: 10_000 });
    const ordner = process.env.KORREKTUR_BILDER;
    if (ordner) {
      for (const geraet of GERAETE) {
        for (const schema of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme: schema });
          await page.setViewportSize({ width: geraet.width, height: geraet.height });
          await page.goto(`/#/tournament/${ID}/live?matchId=${HF1}`);
          await neuLaden(page);
          await expect(page.getByTestId('scoreboard-score')).toBeVisible({ timeout: 15_000 });
          const marke = page.getByTestId('event-retracted-mark').filter({ visible: true }).first();
          const blatt = page.getByTestId('match-event-log-button');
          await expect(marke.or(blatt).first()).toBeVisible();
          if (!(await marke.isVisible())) { await blatt.click(); }
          await marke.scrollIntoViewIfNeeded();
          await page.screenshot({ path: `${ordner}/5-protokoll-${geraet.name}-${schema}.png`, animations: 'disabled' });
        }
      }
      await page.setViewportSize({ width: 1280, height: 900 });
    }

    await page.goto(`/#/tournament/${ID}/schedule`);
    await expect(zeile(page)).toContainText(/2\s?:\s?1/, { timeout: 10_000 });
    await expect(page.getByTestId(`final-penalty-${HF1}-home`)).toHaveCount(0);
    await expect(zeile(page)).not.toContainText('i. E.');
  });

  test('@EK-018 @EK-063 @EK-070 @OB-093 Cockpit: 2:1 → 2:2 zeigt die Strafstoßfelder im selben Dialog; ohne Gleichstand verschwinden sie, die Zahlen bleiben', async ({ page, seedIndexedDB }) => {
    test.setTimeout(60_000);
    await seedIndexedDB({ tournaments: [turnier('overtime-then-shootout')] });
    await spieleAmFeld(page, '2:1');
    await page.getByTestId('match-correct-button').click();
    await page.getByTestId('cockpit-korrektur-home').fill('2');
    await page.getByTestId('cockpit-korrektur-away').fill('2');
    await tippeSchiessen(page, '5', '4');
    await page.getByTestId('cockpit-korrektur-away').fill('1');
    await expect(page.getByTestId('cockpit-korrektur-penalty')).toHaveCount(0);
    await page.getByTestId('cockpit-korrektur-away').fill('2');
    await expect(page.getByTestId('cockpit-korrektur-penalty-home')).toHaveValue('5');
    await weiter(page);
    await expect(page.getByTestId('result-entry-reason-dialog')).toBeVisible();
    await expect(page.getByTestId('result-entry-shootout-dialog')).toHaveCount(0);
    await speichereMitGrund(page);
    await page.goto(`/#/tournament/${ID}/schedule`);
    await expect(zeile(page)).toContainText(/2\s?:\s?2 \(5:4 i\. E\.\)/, { timeout: 10_000 });
  });

  test('@EK-065 Spielplan: nach Strafstoßschießen am Feld stehen bei 2:2 die Felder mit 2:0, ohne „Wieder öffnen“; 5:4 wird gespeichert', async ({ page, seedIndexedDB }) => {
    await seedIndexedDB({ tournaments: [turnier()] });
    await spieleAmFeld(page, 'strafstoss');
    await korrigiereImSpielplan(page, 2, 2);
    await expect(page.getByTestId('cockpit-korrektur-penalty-home')).toHaveValue('2');
    await expect(page.getByTestId('cockpit-korrektur-penalty-away')).toHaveValue('0');
    await expect(page.getByTestId('cockpit-korrektur-reopen')).toHaveCount(0);
    await tippeSchiessen(page, '5', '4');
    await weiter(page);
    await speichereMitGrund(page);
    await expect(zeile(page)).toContainText(/\(5(:4 i\. E\.)?\)/, { timeout: 10_000 });
  });

  test('@EK-018 @EK-066 Spielplan: am Feld 2:1 → 2:2 bietet „Wieder öffnen“ an, das ins Cockpit führt; nichts gespeichert', async ({ page, seedIndexedDB }) => {
    test.setTimeout(90_000); // wartet die 30 Sekunden Endstand ab (@SL-152), danach steht „Wieder öffnen“
    await seedIndexedDB({ tournaments: [turnier()] });
    await spieleAmFeld(page, '2:1');
    await korrigiereImSpielplan(page, 2, 2);
    await expect(page.getByTestId('cockpit-korrektur-penalty')).toBeVisible();
    const ordner = process.env.KORREKTUR_BILDER;
    for (const geraet of GERAETE) {
      for (const schema of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: schema });
        await page.setViewportSize({ width: geraet.width, height: geraet.height });
        expect(await messe(page, geraet.art)).toEqual([]);
        if (ordner) { await page.screenshot({ path: `${ordner}/0-abfrage-wieder-oeffnen-${geraet.name}-${schema}.png`, animations: 'disabled' }); }
      }
    }
    await page.getByTestId('cockpit-korrektur-reopen').click();
    await expect(page).toHaveURL(new RegExp(`/tournament/${ID}/live`)); // das Cockpit ersetzt ?matchId= durch das Feld (?f=1)
    await expect(page.getByTestId('cockpit-korrektur-dialog')).toHaveCount(0);
    await expect(page.getByTestId('scoreboard-score')).toHaveText('2:1');
    await expect(page.getByTestId('match-reopen-button')).toBeVisible({ timeout: 45_000 });
    await page.goto(`/#/tournament/${ID}/schedule`);
    await expect(zeile(page)).toContainText(/2\s?:\s?1/, { timeout: 10_000 });
  });

  test('@EK-066 Gegenbeispiel: direkt eingetragen → kein „Wieder öffnen“; @EK-065 vorbelegt 4:3; @OB-093 die Zahlen bleiben beim Ändern des Endstands', async ({ page, seedIndexedDB }) => {
    await seedIndexedDB({ tournaments: [turnier('overtime-then-shootout')] });
    await trageEin(page);
    await korrigiereImSpielplan(page, 2, 2);
    await expect(page.getByTestId('cockpit-korrektur-penalty-home')).toHaveValue('4');
    await expect(page.getByTestId('cockpit-korrektur-penalty-away')).toHaveValue('3');
    await expect(page.getByTestId('cockpit-korrektur-reopen')).toHaveCount(0);
    await page.getByTestId('cockpit-korrektur-away').fill('1');
    await expect(page.getByTestId('cockpit-korrektur-penalty')).toHaveCount(0);
    await page.getByTestId('cockpit-korrektur-away').fill('2');
    await expect(page.getByTestId('cockpit-korrektur-penalty-home')).toHaveValue('4');
  });
});

test.describe('Nur das Strafstoßergebnis korrigieren', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Setzt die Fenstergröße selbst');
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  /** Im Korrektur-Dialog mit unverändertem Endstand: gesperrt mit Hinweis, neues Ergebnis, Grund, speichern. */
  async function aendereNurSchiessen(page: Page, neu: readonly [string, string], vorherNachher: string): Promise<void> {
    await expect(page.getByTestId('cockpit-korrektur-weiter')).toBeDisabled();
    await expect(page.getByTestId('cockpit-korrektur-hint')).toHaveText('Ändere das Ergebnis, um zu speichern.');
    await page.setViewportSize({ width: 360, height: 740 });
    // Die Anordnung folgt dem Größenwechsel erst mit dem nächsten Zeichnen; pruefeTastenfuss misst nur einmal.
    await expect(page.getByTestId('cockpit-korrektur-weiter')).toHaveCSS('flex-basis', '100%');
    await pruefeTastenfuss(page); // @FU-154: am Handy auch hier die Haupttaste allein unten
    await page.setViewportSize({ width: 1280, height: 900 });
    await tippeSchiessen(page, neu[0], neu[1]);
    await weiter(page);
    await expect(page.getByTestId('result-entry-reason-dialog')).toContainText(vorherNachher);
    await expect(page.getByTestId('result-entry-shootout-dialog')).toHaveCount(0);
    await speichereMitGrund(page);
    await page.goto(`/#/tournament/${ID}/schedule`);
    await expect(zeile(page)).toContainText(`(${neu[0]}:${neu[1]} i. E.)`, { timeout: 10_000 });
  }

  test('@EK-068 @EK-069 @EK-070 Cockpit: am Feld 1:1 (2:0 i. E.), Endstand bleibt, Strafstoßergebnis auf 3:4', async ({ page, seedIndexedDB }) => {
    test.setTimeout(60_000);
    await seedIndexedDB({ tournaments: [turnier()] });
    await spieleAmFeld(page, 'strafstoss');
    await page.getByTestId('match-correct-button').click();
    await expect(page.getByTestId('cockpit-korrektur-dialog')).toContainText('FC Nord 1:1 (2:0 i. E.) SC Ost');
    await aendereNurSchiessen(page, ['3', '4'], 'bisher 1:1 (2:0 i. E.) – neu 1:1 (3:4 i. E.)');
  });

  test('@EK-068 @EK-069 @EK-070 Spielplan: direkt 1:1 (4:3 i. E.) eingetragen, Endstand bleibt, Strafstoßergebnis auf 3:4', async ({ page, seedIndexedDB }) => {
    test.setTimeout(60_000);
    await seedIndexedDB({ tournaments: [turnier()] });
    await trageEin(page);
    await korrigiereImSpielplan(page, 1, 1);
    await aendereNurSchiessen(page, ['3', '4'], 'bisher 1:1 (4:3 i. E.) – neu 1:1 (3:4 i. E.)');
  });

  test('@FU-154 Handy (360 und 390 px): Direkteingabe und reine Strafstoß-Korrektur, Haupttaste allein unten', async ({ page, seedIndexedDB }) => {
    test.setTimeout(60_000);
    await seedIndexedDB({ tournaments: [turnier()] });
    const amHandy = async (): Promise<void> => {
      for (const [breite, hoehe] of [[360, 740], [390, 844]] as const) {
        await page.setViewportSize({ width: breite, height: hoehe });
        expect(await messe(page, 'handy')).toEqual([]);
        await pruefeTastenfuss(page);
      }
      await page.setViewportSize({ width: 1280, height: 900 });
    };
    await page.goto(`/#/tournament/${ID}/schedule`);
    await expect(zeile(page)).toHaveCount(1, { timeout: 15_000 });
    const felder = zeile(page).locator('[data-testid^="match-score-input-"], [data-testid^="final-score-input-"]');
    await felder.nth(0).fill('2');
    await felder.nth(1).fill('2');
    await zeile(page).getByRole('button', { name: 'Ergebnis speichern' }).click();
    await expect(page.getByRole('dialog', { name: 'Es fehlt ein Sieger' })).toContainText('Spiel 1 endete 2:2. Trag das Ergebnis des Strafstoßschießens ein.');
    await amHandy();
    await page.getByTestId('result-entry-shootout-home').fill('4');
    await page.getByTestId('result-entry-shootout-away').fill('3');
    await page.getByTestId('result-entry-shootout-save').click();
    await expect(page.getByTestId('result-entry-shootout-dialog')).toHaveCount(0);
    await expect(zeile(page)).toContainText(/\(4(:3 i\. E\.)?\)/);
    await korrigiereImSpielplan(page, 2, 2);
    await expect(page.getByTestId('cockpit-korrektur-hint')).toBeVisible();
    await amHandy();
  });
});

test.describe('Korrektur auf kleinem Handy mit langen Teamnamen', () => {
  const HEIM_LANG = 'Sportgemeinschaft Rot-Weiß Nordheim-Süd 1904';
  const GAST_LANG = 'Spielvereinigung Grün-Gelb Kleinstadt-Neudorf';

  test('@EK-069 @EK-070 360x640: der Grund bleibt sichtbar, der untere Rand zeigt weiteren Inhalt und nach dem Scrollen nicht mehr', async ({ page, seedIndexedDB }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Setzt die Fenstergröße selbst');
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    const daten = turnier();
    daten.teams = [{ id: NORD, name: HEIM_LANG }, { id: OST, name: GAST_LANG }, { id: WEST, name: 'TSV West' }];
    await seedIndexedDB({ tournaments: [daten] });
    await trageEin(page);
    await zeile(page).getByText(HEIM_LANG).first().click();
    await page.getByTestId('match-action-correct').click();
    const grund = page.getByTestId('cockpit-korrektur-hint');
    const mehr = page.getByTestId('dialog-surface-more');
    await expect(page.getByTestId('cockpit-korrektur-penalty')).toBeVisible();
    await expect(mehr).toHaveCount(0); // PC: alles passt
    await page.setViewportSize({ width: 360, height: 640 });
    await expect(page.getByTestId('dialog-surface-footer').getByTestId('cockpit-korrektur-hint')).toBeVisible();
    await expect(grund).toBeInViewport({ ratio: 1 });
    await expect(mehr).toBeVisible();
    await expect(page.getByTestId('cockpit-korrektur-penalty-away')).not.toBeInViewport();
    await page.getByTestId('dialog-surface-body').evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await expect(mehr).toHaveCount(0);
    await expect(grund).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('cockpit-korrektur-penalty-away')).toBeInViewport({ ratio: 1 });
  });
});

/** Messung erst, wenn der Dialog fertig eingefahren ist; die Seite dahinter steht oben (sonst zählt die Messung weggescrollte Zeilen). */
async function messe(page: Page, art: string): Promise<string[]> {
  await expect(page.locator('[data-testid="result-entry-shootout-save"], [data-testid="cockpit-korrektur-weiter"], [data-testid="result-entry-save"]')).toBeInViewport({ ratio: 1 });
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
  await page.evaluate(() => { window.scrollTo(0, 0); });
  return hartBefunde(page, art);
}

/** Tasten-Fuß am Handy: „Weiter“ allein über die volle Breite unten, die Nebentasten darüber; kein Umbruch im Tastentext, Tippflächen nach Regel. */
async function pruefeTastenfuss(page: Page): Promise<void> {
  const fuss = page.locator('[data-testid="result-entry-shootout-dialog"], [data-testid="cockpit-korrektur-dialog"]').getByTestId('dialog-actions');
  const masse = await fuss.evaluate((el) => ({
    breite: el.getBoundingClientRect().width,
    tasten: [...el.querySelectorAll('button')].map((b) => {
      const r = b.getBoundingClientRect();
      return { haupt: b.hasAttribute('data-primary'), top: r.top, breite: r.width, hoehe: r.height, ueberlauf: b.scrollWidth > b.clientWidth + 1 };
    }),
  }));
  const haupt = masse.tasten.filter((t) => t.haupt);
  const neben = masse.tasten.filter((t) => !t.haupt);
  expect(haupt).toHaveLength(1);
  expect(Math.abs(haupt[0].breite - masse.breite)).toBeLessThanOrEqual(1);
  expect(haupt[0].hoehe).toBeGreaterThanOrEqual(56);
  for (const taste of neben) {
    expect(taste.top).toBeLessThan(haupt[0].top);
    expect(taste.hoehe).toBeGreaterThanOrEqual(44);
    expect(taste.ueberlauf).toBe(false);
  }
  if (neben.length === 2) { expect(neben[0].top).toBe(neben[1].top); }
}

const GERAETE = [
  { name: 'handy', width: 390, height: 844, art: 'handy' },
  { name: 'tablet', width: 820, height: 1180, art: 'tablet' },
  { name: 'laptop', width: 1440, height: 900, art: 'desktop' },
] as const;

test.describe('Korrektur eines K.-o.-Spiels: Messung und Bilder', () => {
  test.beforeEach(({ browserName: _ }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Setzt die Fenstergröße selbst');
  });

  test('@EK-018 @EK-066 Tasten am Handy (360 und 390 px): „Weiter“ allein unten, auch mit „Wieder öffnen“', async ({ page, seedIndexedDB }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedIndexedDB({ tournaments: [turnier('overtime-then-shootout')] });
    await spieleAmFeld(page, '2:1');
    await korrigiereImSpielplan(page, 2, 2);
    await expect(page.getByTestId('cockpit-korrektur-reopen')).toBeVisible();
    const ordner = process.env.KORREKTUR_BILDER;
    for (const [breite, hoehe] of [[360, 740], [390, 844]] as const) {
      for (const schema of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: schema });
        await page.setViewportSize({ width: breite, height: hoehe });
        expect(await messe(page, 'handy')).toEqual([]);
        await pruefeTastenfuss(page);
        if (ordner) { await page.screenshot({ path: `${ordner}/6-drei-tasten-${breite}-${schema}.png`, animations: 'disabled' }); }
      }
    }
  });

  test('@EK-018 am Feld 2:1, Finale läuft schon: „Es fehlt ein Sieger“, ohne „Wieder öffnen“ – Strafstoßschießen nachholen', async ({ page, seedIndexedDB }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedIndexedDB({ tournaments: [turnier('shootout', 'running')] });
    await spieleAmFeld(page, '2:1');
    await korrigiereImSpielplan(page, 2, 2);
    await expect(page.getByTestId('cockpit-korrektur-not-shot')).toContainText('Hol das Strafstoßschießen nach');
    await expect(page.getByTestId('cockpit-korrektur-reopen')).toHaveCount(0);
    await expect(page.getByTestId('cockpit-korrektur-weiter')).toBeDisabled();
    const ordner = process.env.KORREKTUR_BILDER;
    for (const geraet of GERAETE) {
      for (const schema of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: schema });
        await page.setViewportSize({ width: geraet.width, height: geraet.height });
        expect(await messe(page, geraet.art)).toEqual([]);
        if (ordner) { await page.screenshot({ path: `${ordner}/7-nachholen-${geraet.name}-${schema}.png`, animations: 'disabled' }); }
      }
    }
  });

  test('@EK-018 Golden Goal: der Regel-Satz nennt das Golden Goal', async ({ page, seedIndexedDB }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedIndexedDB({ tournaments: [turnier('goldenGoal')] });
    await trageEin(page);
    await korrigiereImSpielplan(page, 2, 2);
    await expect(page.getByTestId('cockpit-korrektur-rule')).toContainText('Golden Goal');
    const ordner = process.env.KORREKTUR_BILDER;
    for (const geraet of GERAETE) {
      for (const schema of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: schema });
        await page.setViewportSize({ width: geraet.width, height: geraet.height });
        expect(await messe(page, geraet.art)).toEqual([]);
        if (ordner) { await page.screenshot({ path: `${ordner}/4-abfrage-golden-goal-${geraet.name}-${schema}.png`, animations: 'disabled' }); }
      }
    }
  });

  for (const geraet of GERAETE) {
    for (const schema of ['light', 'dark'] as const) {
      test(`@EK-018 ${geraet.name} ${schema}: Abfrage, Fehler, Regel-Satz und Folgenwarnung ohne HART-Befund`, async ({ page, seedIndexedDB }) => {
        test.setTimeout(60_000);
        const bild = async (name: string): Promise<void> => {
          const ordner = process.env.KORREKTUR_BILDER;
          if (ordner) { await page.screenshot({ path: `${ordner}/${name}-${geraet.name}-${schema}.png`, animations: 'disabled' }); }
        };
        await page.emulateMedia({ colorScheme: schema });
        await page.setViewportSize({ width: geraet.width, height: geraet.height });
        await seedIndexedDB({ tournaments: [turnier('overtime-then-shootout', 'running')] });
        await trageEin(page);
        await korrigiereImSpielplan(page, 2, 2);
        await expect(page.getByTestId('cockpit-korrektur-rule')).toContainText('Verlängerung');
        if (geraet.name === 'handy') {
          for (const breite of [360, 390]) {
            await page.setViewportSize({ width: breite, height: geraet.height });
            expect(await messe(page, 'handy')).toEqual([]);
            await pruefeTastenfuss(page);
          }
        }
        expect(await messe(page, geraet.art)).toEqual([]);
        await bild('1-abfrage-verlaengerung');
        await tippeSchiessen(page, '3', '3');
        await expect(page.getByTestId('cockpit-korrektur-penalty-error')).toBeVisible();
        expect(await messe(page, geraet.art)).toEqual([]);
        await bild('2-fehler-gleichstand');
        await tippeSchiessen(page, '3', '5');
        await weiter(page);
        await expect(page.getByTestId('result-entry-folgen')).toBeVisible();
        expect(await messe(page, geraet.art)).toEqual([]);
        await bild('3-folgenwarnung');
      });
    }
  }
});
