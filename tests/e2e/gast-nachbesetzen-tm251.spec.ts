/**
 * @TM-251 / @TM-252 ohne Konto, echter Browser: fehlende Sieger stehen beim Öffnen da; ein gescheitertes Speichern auf dem
 * Gerät zeigt im Turnier-Fenster und im Admin Center einen Hinweis, der nach dem nächsten Gelingen verschwindet.
 * Lokaler Speicher, keine Produktion. Bilder nach NB_BILDER (sonst in den Ausgabeordner).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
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
  // Der Turnierspeicher lässt sich auf Wunsch zum Scheitern bringen (Einträge der Spiele liegen in einer anderen Datenbank).
  await page.addInitScript(() => {
    localStorage.setItem('hallenfussball-settings', JSON.stringify({ language: 'de' }));
    const put = Object.getOwnPropertyDescriptor(IDBObjectStore.prototype, 'put')?.value as IDBObjectStore['put'];
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
      if ((window as { speicherKaputt?: boolean }).speicherKaputt === true && this.transaction.db.name === 'hallenfussball') {
        throw new DOMException('Speicher voll', 'QuotaExceededError');
      }
      return put.call(this, value, key);
    };
  });
  await seed({ tournaments: [turnier(gespielt)] });
}

const karte = (page: Page, matchId: string) => page.getByTestId(`final-card-${matchId}`);
const hinweis = (page: Page) => page.getByTestId('save-failed-notice');
const speicher = (page: Page, kaputt: boolean) => page.evaluate((wert) => { (window as { speicherKaputt?: boolean }).speicherKaputt = wert; }, kaputt);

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
        await expect(hinweis(page)).toHaveText('Die letzte Änderung ist nicht gespeichert.');
        await expect(hinweis(page)).toHaveRole('alert');
        await expect(hinweis(page)).toBeInViewport({ ratio: 1 }); // auch weit unten im Spielplan
        await expect(page.getByText('Spiel um Platz 3').filter({ visible: true }).first()).toBeVisible(); // der Inhalt darunter bleibt
        await bild('turnierfenster');

        await page.goto(`/#/tournament/${ID}/admin/dashboard`);
        await expect(hinweis(page)).toBeVisible();
        await expect(page.getByTestId('save-failed-notice')).toHaveCount(1);
        await expect(hinweis(page)).toBeInViewport({ ratio: 1 });
        await bild('admin');

        await speicher(page, false);
        await expect(hinweis(page)).toHaveCount(0, { timeout: 60_000 });
        await page.goto(`/#/tournament/${ID}/schedule`);
        await besetzt(page);
      });
    }
  }
});
