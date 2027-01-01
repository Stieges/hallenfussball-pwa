/**
 * @TM-017 / @TM-250 ohne Konto, echter Browser: Der Sieger rückt nach dem Abpfiff im Cockpit weiter, und die Besetzung
 * übersteht das Neuladen direkt nach dem Eintragen. Handy 390 px, lokaler Speicher, keine Produktion.
 * Bilder nach TM250_BILDER (sonst in den Ausgabeordner).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './helpers/test-fixtures';
import { abpfiffHalten } from './helpers/abpfiff';
import { animationenFertig } from './helpers/animationenFertig';
import { neuLaden } from './helpers/neuLaden';
import { buildVisualTournament } from './visual/helpers';

const ID = 'tm250-weiter';
const uuid = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [NORD, SUED, WEST, BERG] = [uuid(0xa1), uuid(0xa2), uuid(0xa3), uuid(0xa4)];
const [HF1, HF2, PLATZ3, FINALE] = [uuid(701), uuid(702), uuid(703), uuid(704)];

const team = (teamId: string) => ({ kind: 'team', teamId });
const aus = (matchId: string, role: 'winner' | 'loser') => ({ kind: 'pending', source: { kind: 'matchResult', matchId, role } });
const spiel = (id: string, matchNumber: number, time: string, label: string, phase: string, slotA: unknown, slotB: unknown, extra: Record<string, unknown> = {}) => ({
  id, round: matchNumber, matchNumber, field: 1, label, isFinal: true, phase, slotA, slotB,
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
      spiel(HF1, 7, '14:00', '1. Halbfinale', 'semifinal', team(NORD), team(BERG)),
      spiel(HF2, 8, '14:15', '2. Halbfinale', 'semifinal', team(SUED), team(WEST)),
      spiel(PLATZ3, 9, '14:30', 'Spiel um Platz 3', 'thirdPlace', aus(HF1, 'loser'), aus(HF2, 'loser'), { finalType: 'thirdPlace' }),
      spiel(FINALE, 10, '14:45', 'Finale', 'final', aus(HF1, 'winner'), aus(HF2, 'winner'), { finalType: 'final' }),
    ],
  };
}

async function vorbereiten(page: Page, seed: (d: Record<string, unknown>) => Promise<void>): Promise<void> {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('hallenfussball-settings', JSON.stringify({ language: 'de' })));
  await seed({ tournaments: [turnier()] });
}

const karte = (page: Page, matchId: string) => page.getByTestId(`final-card-${matchId}`);

async function besetzt(page: Page): Promise<void> {
  await expect(karte(page, FINALE)).toContainText('FC Nord');
  await expect(karte(page, FINALE)).toContainText('SV Süd');
  await expect(karte(page, PLATZ3)).toContainText('DJK Berg');
  await expect(karte(page, PLATZ3)).toContainText('TSV West');
}

/** Im gezeigten Cockpit anpfeifen, ein Heimtor, Abpfiff von Hand. */
async function spieleImCockpit(page: Page): Promise<void> {
  await expect(page.getByTestId('match-start-button')).toBeEnabled({ timeout: 20000 });
  await page.getByTestId('match-start-button').click();
  await expect(page.getByTestId('match-pause-button')).toBeVisible();
  await page.getByTestId('goal-button-home').click();
  await page.keyboard.press('Escape'); // das Blatt für die Rückennummer
  await expect(page.locator('[aria-modal="true"]')).toHaveCount(0);
  await abpfiffHalten(page);
  await expect(page.getByTestId('match-pause-button')).toHaveCount(0);
}

async function ergebnis(page: Page, matchId: string): Promise<void> {
  const feld = (seite: 'home' | 'away') => page.locator(`[data-testid="final-score-input-${matchId}-${seite}"]:visible, [data-testid="match-score-input-${matchId}-${seite}"]:visible`);
  await feld('home').first().fill('2');
  await feld('away').first().fill('1');
  await page.locator(`[data-testid="final-score-save-${matchId}"]:visible, [data-testid="match-score-save-${matchId}"]:visible`).first().click();
  await expect(feld('home')).toHaveCount(0); // das Ergebnis ist zu sehen
}

test.describe('Weiterrücken ohne Konto', () => {
  test.beforeEach(({ browserName }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt Fenstergröße selbst');
  });

  test('@TM-017 Abpfiff im Cockpit: Sieger und Verlierer rücken weiter', async ({ page, seedIndexedDB }, testInfo) => {
    await vorbereiten(page, seedIndexedDB);
    await page.goto(`/#/tournament/${ID}/live?f=1&matchId=${HF1}`);
    await spieleImCockpit(page);
    // weiter wie am Turniertag; ein Adresswechsel im Endstand wird nicht zuverlässig übernommen
    await page.getByTestId('match-next-button').click();
    await spieleImCockpit(page);
    await page.goto(`/#/tournament/${ID}/schedule`);
    await besetzt(page);
    await neuLaden(page);
    await besetzt(page);
    const ordner = process.env.TM250_BILDER ?? testInfo.outputDir;
    mkdirSync(ordner, { recursive: true });
    await karte(page, FINALE).scrollIntoViewIfNeeded();
    await animationenFertig(page);
    await page.screenshot({ path: join(ordner, 'finale-nach-abpfiff.png') });
  });

  // Das Fenster ist auf schnellen Rechnern nur Millisekunden breit: gedrosselt und mehrfach.
  for (const lauf of [1, 2, 3, 4, 5]) {
    test(`@TM-250 Direkteintrag, sofort neu laden: Finale besetzt (Lauf ${String(lauf)})`, async ({ page, seedIndexedDB }) => {
      await vorbereiten(page, seedIndexedDB);
      await page.goto(`/#/tournament/${ID}/schedule`);
      await ergebnis(page, HF1);
      await expect(karte(page, FINALE)).toContainText('FC Nord');
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 20 });
      await ergebnis(page, HF2);
      await neuLaden(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      await besetzt(page);
    });
  }
});
