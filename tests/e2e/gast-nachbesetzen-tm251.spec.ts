/**
 * @TM-251 / @TM-252 ohne Konto, echter Browser: fehlende Sieger stehen beim Öffnen da; ein gescheitertes Speichern auf dem
 * Gerät zeigt im Turnier-Fenster und im Admin Center einen Hinweis, der nach dem nächsten Gelingen verschwindet.
 * Lokaler Speicher, keine Produktion. Bilder nach NB_BILDER (sonst in den Ausgabeordner).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page, TestInfo } from '@playwright/test';
import { test, expect } from './helpers/test-fixtures';
import { animationenFertig } from './helpers/animationenFertig';
import { neuLaden } from './helpers/neuLaden';
import { buildVisualTournament } from './visual/helpers';

const ID = 'tm251-nachtragen';
const uuid = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [NORD, SUED, WEST, BERG] = [uuid(0xa1), uuid(0xa2), uuid(0xa3), uuid(0xa4)];
const [HF1, HF2, PLATZ3, FINALE] = [uuid(701), uuid(702), uuid(703), uuid(704)];

const team = (teamId: string) => ({ kind: 'team', teamId });
const aus = (matchId: string, role: 'winner' | 'loser') => ({ kind: 'pending', source: { kind: 'matchResult', matchId, role } });
const spiel = (id: string, matchNumber: number, time: string, label: string, phase: string, slotA: unknown, slotB: unknown, extra: Record<string, unknown> = {}) => ({
  id, round: matchNumber, matchNumber, field: 1, label, isFinal: true, phase, slotA, slotB,
  scheduledTime: `2026-03-14T${time}:00`, time, matchStatus: 'scheduled', status: 'SCHEDULED', ...extra,
});
const ergebnisDa = (scoreA: number, scoreB: number) => ({ matchStatus: 'finished', status: 'FINISHED', scoreA, scoreB });

/** `gespielt`: beide Halbfinals beendet, Finale und Spiel um Platz 3 trotzdem offen. */
function turnier(gespielt: boolean): Record<string, unknown> {
  const basis = buildVisualTournament({
    id: ID, title: 'Hallencup Nord',
    extra: { groupSystem: 'groupsAndFinals', finals: { final: true, thirdPlace: true, fifthSixth: false, seventhEighth: false } },
  });
  const namen = ['FC Nord', 'SV Süd', 'TSV West', 'DJK Berg'];
  return {
    ...basis,
    teams: [NORD, SUED, WEST, BERG].map((id, index) => ({ id, name: namen[index] })),
    matches: [
      spiel(HF1, 7, '14:00', '1. Halbfinale', 'semifinal', team(NORD), team(BERG), gespielt ? ergebnisDa(2, 1) : {}),
      spiel(HF2, 8, '14:15', '2. Halbfinale', 'semifinal', team(SUED), team(WEST), gespielt ? ergebnisDa(3, 0) : {}),
      spiel(PLATZ3, 9, '14:30', 'Spiel um Platz 3', 'thirdPlace', aus(HF1, 'loser'), aus(HF2, 'loser'), { finalType: 'thirdPlace' }),
      spiel(FINALE, 10, '14:45', 'Finale', 'final', aus(HF1, 'winner'), aus(HF2, 'winner'), { finalType: 'final' }),
    ],
  };
}

async function vorbereiten(page: Page, seed: (d: Record<string, unknown>) => Promise<void>, gespielt: boolean): Promise<void> {
  // Auf Wunsch scheitert jedes Schreiben wie bei vollem Speicher: `true` nur am Turnierspeicher, `'alles'` auch an den Einträgen der Spiele.
  await page.addInitScript(() => {
    localStorage.setItem('hallenfussball-settings', JSON.stringify({ language: 'de' }));
    const put = Object.getOwnPropertyDescriptor(IDBObjectStore.prototype, 'put')?.value as IDBObjectStore['put'];
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
      const kaputt = (window as { speicherKaputt?: boolean | 'alles' }).speicherKaputt;
      if (kaputt === 'alles' || (kaputt === true && this.transaction.db.name === 'hallenfussball')) {
        throw new DOMException('Speicher voll', 'QuotaExceededError');
      }
      return put.call(this, value, key);
    };
  });
  await seed({ tournaments: [turnier(gespielt)] });
}

const karte = (page: Page, matchId: string) => page.getByTestId(`final-card-${matchId}`);
const hinweis = (page: Page) => page.getByTestId('save-failed-notice');
const speicher = (page: Page, kaputt: boolean | 'alles') => page.evaluate((wert) => { (window as { speicherKaputt?: boolean | 'alles' }).speicherKaputt = wert; }, kaputt);
const VOLL = 'Die letzte Änderung ist nicht gespeichert. Bitte Speicherplatz freigeben.';
const feld = (page: Page, matchId: string, seite: 'home' | 'away') => page.locator(`[data-testid="final-score-input-${matchId}-${seite}"]:visible, [data-testid="match-score-input-${matchId}-${seite}"]:visible`).first();

async function eintippen(page: Page, matchId: string): Promise<void> {
  await feld(page, matchId, 'home').fill('2');
  await feld(page, matchId, 'away').fill('1');
  await page.locator(`[data-testid="final-score-save-${matchId}"]:visible, [data-testid="match-score-save-${matchId}"]:visible`).first().click();
}

function bilder(page: Page, testInfo: TestInfo, zusatz: string): (name: string) => Promise<void> {
  const ordner = process.env.NB_BILDER ?? testInfo.outputDir;
  mkdirSync(ordner, { recursive: true });
  return async (name) => {
    await animationenFertig(page);
    await page.screenshot({ path: join(ordner, `${name}-${zusatz}.png`) });
  };
}

async function besetzt(page: Page): Promise<void> {
  await expect(karte(page, FINALE)).toContainText('FC Nord');
  await expect(karte(page, FINALE)).toContainText('SV Süd');
  await expect(karte(page, PLATZ3)).toContainText('DJK Berg');
  await expect(karte(page, PLATZ3)).toContainText('TSV West');
}

async function ergebnis(page: Page, matchId: string): Promise<void> {
  const feld = (seite: 'home' | 'away') => page.locator(`[data-testid="final-score-input-${matchId}-${seite}"]:visible, [data-testid="match-score-input-${matchId}-${seite}"]:visible`);
  await feld('home').first().fill('2');
  await feld('away').first().fill('1');
  await page.locator(`[data-testid="final-score-save-${matchId}"]:visible, [data-testid="match-score-save-${matchId}"]:visible`).first().click();
  await expect(feld('home')).toHaveCount(0);
}

test.describe('Nachtragen und Speicher-Hinweis ohne Konto', () => {
  test.beforeEach(({ browserName }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt Fenstergröße selbst');
  });

  test('@TM-251 Öffnen trägt fehlende Sieger nach, auch nach erneutem Laden', async ({ page, seedIndexedDB }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await vorbereiten(page, seedIndexedDB, true);
    await page.goto(`/#/tournament/${ID}/schedule`);
    await besetzt(page);
    await neuLaden(page);
    await besetzt(page);
  });

  for (const [breite, hoehe] of [[390, 844], [1440, 900]]) {
    for (const thema of ['light', 'dark'] as const) {
      test(`@TM-252 Hinweis in beiden Fenstern, verschwindet nach dem Gelingen (${String(breite)}, ${thema})`, async ({ page, seedIndexedDB }, testInfo) => {
        const ordner = process.env.NB_BILDER ?? testInfo.outputDir;
        mkdirSync(ordner, { recursive: true });
        const bild = async (name: string) => {
          await animationenFertig(page);
          await page.screenshot({ path: join(ordner, `${name}-${String(breite)}-${thema}.png`) });
        };
        await page.setViewportSize({ width: breite, height: hoehe });
        await page.emulateMedia({ colorScheme: thema, reducedMotion: 'reduce' });
        await vorbereiten(page, seedIndexedDB, false);
        await page.goto(`/#/tournament/${ID}/schedule`);
        await ergebnis(page, HF1);
        await expect(karte(page, FINALE)).toContainText('FC Nord');
        await expect(hinweis(page)).toHaveCount(0);

        await speicher(page, true);
        await ergebnis(page, HF2);
        await expect(hinweis(page)).toHaveText(VOLL);
        await expect(hinweis(page)).toHaveRole('alert');
        await expect(hinweis(page)).toBeInViewport({ ratio: 1 }); // auch weit unten im Spielplan
        await expect(page.getByText('Spiel um Platz 3').filter({ visible: true }).first()).toBeVisible(); // der Inhalt darunter bleibt
        await bild('turnierfenster');

        await page.goto(`/#/tournament/${ID}/admin/dashboard`);
        await expect(hinweis(page)).toBeVisible();
        await expect(page.getByTestId('save-failed-notice')).toHaveCount(1);
        await expect(hinweis(page)).toBeInViewport({ ratio: 1 });
        await expect(page.getByText('Fortschritt')).toBeVisible();
        await bild('admin');

        await speicher(page, false);
        await expect(hinweis(page)).toHaveCount(0, { timeout: 60_000 });
        await page.goto(`/#/tournament/${ID}/schedule`);
        await besetzt(page);
      });
    }
  }

  for (const [breite, hoehe] of [[390, 844], [1440, 900]]) {
    for (const thema of ['light', 'dark'] as const) {
      const zusatz = `${String(breite)}-${thema}`;

      test(`@TM-252 Speicher voll im Spielplan: Hinweis statt kurzer Meldung, Zahlen bleiben (${zusatz})`, async ({ page, seedIndexedDB }, testInfo) => {
        const bild = bilder(page, testInfo, zusatz);
        await page.setViewportSize({ width: breite, height: hoehe });
        await page.emulateMedia({ colorScheme: thema, reducedMotion: 'reduce' });
        await vorbereiten(page, seedIndexedDB, false);
        await page.goto(`/#/tournament/${ID}/schedule`);
        await expect(feld(page, HF1, 'home')).toBeVisible();

        await speicher(page, 'alles');
        await eintippen(page, HF1);
        await expect(hinweis(page)).toHaveText(VOLL);
        await expect(hinweis(page)).toBeInViewport({ ratio: 1 });
        await expect(feld(page, HF1, 'home')).toHaveValue('2');
        await expect(feld(page, HF1, 'away')).toHaveValue('1');
        await expect(page.getByText('Der Gerätespeicher ist voll')).toHaveCount(0); // keine zweite Meldung
        await bild('voll-turnierfenster');

        await page.goto(`/#/tournament/${ID}/admin/dashboard`);
        await expect(hinweis(page)).toHaveText(VOLL);
        await expect(page.getByText('Fortschritt')).toBeVisible(); // erst das geladene Fenster aufnehmen
        await bild('voll-admin');

        await speicher(page, false);
        await page.goto(`/#/tournament/${ID}/schedule`);
        await expect(hinweis(page)).toHaveText(VOLL); // erst ein gelungener Eintrag räumt ihn
        await eintippen(page, HF1);
        await expect(hinweis(page)).toHaveCount(0);
        await expect(karte(page, FINALE)).toContainText('FC Nord');
      });

      test(`@TM-252 Speicher voll im Cockpit: Anpfiff und Tor zeigen den Hinweis (${zusatz})`, async ({ page, seedIndexedDB }, testInfo) => {
        const bild = bilder(page, testInfo, zusatz);
        await page.setViewportSize({ width: breite, height: breite === 390 ? 664 : hoehe });
        await page.emulateMedia({ colorScheme: thema, reducedMotion: 'reduce' });
        await vorbereiten(page, seedIndexedDB, false);
        await page.goto(`/#/tournament/${ID}/live?f=1&matchId=${HF1}`);
        await expect(page.getByTestId('match-start-button')).toBeEnabled({ timeout: 20_000 });

        await speicher(page, 'alles');
        await page.getByTestId('match-start-button').click();
        await expect(hinweis(page)).toHaveText(VOLL);
        await speicher(page, false);
        await page.getByTestId('match-start-button').click();
        await expect(page.getByTestId('match-pause-button')).toBeVisible();
        await expect(hinweis(page)).toHaveCount(0);

        await speicher(page, 'alles');
        await page.getByTestId('goal-button-home').click();
        await expect(hinweis(page)).toHaveText(VOLL);
        await page.keyboard.press('Escape'); // das Blatt für die Rückennummer
        await expect(page.locator('[aria-modal="true"]')).toHaveCount(0);
        await expect(hinweis(page)).toBeInViewport({ ratio: 1 });
        await expect(page.getByText('Der Gerätespeicher ist voll')).toHaveCount(0);
        await bild('voll-cockpit');
        // Der Hinweis nimmt Höhe: die Tasten darunter bleiben trotzdem erreichbar (Probeklick rollt hin und prüft Verdeckung)
        await page.getByRole('button', { name: /Karte/ }).first().click({ trial: true });
        await page.getByTestId('match-pause-button').click({ trial: true });

        await speicher(page, false);
        await page.getByTestId('goal-button-home').click();
        await expect(hinweis(page)).toHaveCount(0);
      });
    }
  }

  test('@TM-252 Übersicht des Admin Centers am Handy: der Hinweis bleibt beim Rollen unter dem Kopf', async ({ page, seedIndexedDB }) => {
    await page.setViewportSize({ width: 390, height: 500 });
    await vorbereiten(page, seedIndexedDB, false);
    await page.goto(`/#/tournament/${ID}/schedule`);
    await expect(feld(page, HF1, 'home')).toBeVisible();
    await speicher(page, 'alles');
    await eintippen(page, HF1);
    await page.goto(`/#/tournament/${ID}/admin`);
    const kopf = page.getByRole('button', { name: /zum Turnier/i }).first();
    await expect(kopf).toBeVisible();
    await page.mouse.wheel(0, 600);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(200);
    await expect(hinweis(page)).toBeInViewport({ ratio: 1 });
    const [oben, darunter] = [await kopf.boundingBox(), await hinweis(page).boundingBox()];
    expect(darunter?.y ?? 0).toBeGreaterThanOrEqual((oben?.y ?? 0) + (oben?.height ?? 0));
  });
});
