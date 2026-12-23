/**
 * @SL-290 / @SL-291 Rückfrage vor dem Anpfiff im echten Cockpit (Gast, lokaler Speicher, keine Produktion), Laptop 1440 px und Handy 390 px,
 * hell und dunkel: auf Feld 1 ist Spiel 9 noch offen (läuft oder pausiert) → „Spiel 9 läuft noch auf Feld 1“; „Spiel 9 abpfeifen“ bzw.
 * „Trotzdem anpfeifen“. Gegenbeispiel: nur auf Feld 2 wird gespielt → keine Rückfrage. Bilder nach SL290_BILDER (sonst in den
 * Ausgabeordner). Läuft nur im Projekt `desktop` (setzt die Fenstergröße selbst).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './helpers/test-fixtures';
import { animationenFertig } from './helpers/animationenFertig';
import { buildVisualTournament } from './visual/helpers';

const ID = 'sl290-anpfiff';
const TEAMS = ['00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-0000000000a3', '00000000-0000-4000-8000-0000000000a4'];
const id = (n: number): string => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;

const spiel = (nr: number, feld: number, a: number, b: number) => ({
  id: id(nr), round: nr, matchNumber: nr, field: feld, isFinal: false, phase: 'groupStage', scheduledTime: new Date(Date.now() + nr * 60_000).toISOString(), time: '10:00',
  slotA: { kind: 'team', teamId: TEAMS[a] }, slotB: { kind: 'team', teamId: TEAMS[b] }, matchStatus: 'scheduled', status: 'SCHEDULED',
});

function turnier(): Record<string, unknown> {
  const basis = buildVisualTournament({ id: ID, title: 'Hallencup Süd', extra: { numberOfFields: 2 } });
  // Turnier von heute, sonst steht auf den Bildern „überfällig“ mit Monaten an Minuten
  const heute = new Date().toLocaleDateString('sv-SE');
  return { ...basis, date: heute, startDate: heute, numberOfFields: 2, matches: [spiel(9, 1, 0, 1), spiel(10, 2, 2, 3), spiel(11, 1, 2, 3)] };
}

const GERAETE = [{ name: 'handy', width: 390, height: 844 }, { name: 'laptop', width: 1440, height: 900 }] as const;

async function bild(page: Page, outputDir: string, name: string): Promise<void> {
  await animationenFertig(page);
  const ordner = process.env.SL290_BILDER ?? outputDir;
  mkdirSync(ordner, { recursive: true });
  await page.screenshot({ path: join(ordner, `${name}.png`) });
}

const zumSpiel = async (page: Page, nr: number, feld: number): Promise<void> => {
  await page.goto(`/#/tournament/${ID}/live?f=${String(feld)}&matchId=${id(nr)}`);
  await expect(page.getByTestId('match-start-button')).toBeEnabled({ timeout: 20000 });
};

/** Anpfiff eines Spiels, das keine Rückfrage auslöst. */
const pfeifeAn = async (page: Page, nr: number, feld: number): Promise<void> => {
  await zumSpiel(page, nr, feld);
  await page.getByTestId('match-start-button').click();
  await expect(page.getByTestId('match-pause-button')).toBeVisible();
};

const rueckfrage = (page: Page) => page.getByRole('alertdialog', { name: 'Spiel 9 läuft noch auf Feld 1' });

test.describe('@SL-290 Rückfrage vor dem Anpfiff', () => {
  test.beforeEach(({ browserName }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop' || browserName !== 'chromium', 'setzt Fenstergröße selbst');
  });

  for (const g of GERAETE) {
    for (const thema of ['light', 'dark'] as const) {
      for (const lage of ['laeuft', 'pausiert'] as const) {
        const wahl = lage === 'laeuft' ? 'abpfeifen' : 'trotzdem';
        test(`@SL-290 · ${g.name} · ${thema} · Spiel 9 ${lage} → ${wahl}`, async ({ page, seedIndexedDB }, testInfo) => {
          await page.setViewportSize({ width: g.width, height: g.height });
          await page.emulateMedia({ colorScheme: thema });
          await page.addInitScript(() => localStorage.setItem('hallenfussball-settings', JSON.stringify({ language: 'de' })));
          await seedIndexedDB({ tournaments: [turnier()] });
          await pfeifeAn(page, 9, 1);
          await page.locator('[data-testid^="goal-button-"]').first().click(); // Spiel 9 hat einen Stand (1:0)
          await page.keyboard.press('Escape'); // das Blatt für die Rückennummer schließen
          await expect(page.locator('[aria-modal="true"]')).toHaveCount(0);
          if (lage === 'pausiert') {
            await page.getByTestId('match-pause-button').click();
            await expect(page.getByTestId('match-resume-button')).toBeVisible();
          }
          await zumSpiel(page, 11, 1);
          await page.getByTestId('match-start-button').click();
          await expect(rueckfrage(page)).toBeVisible();
          await expect(page.getByTestId('anpfiff-rueckfrage-abpfeifen')).toHaveText('Spiel 9 abpfeifen');
          await expect(page.getByTestId('anpfiff-rueckfrage-trotzdem')).toHaveText('Trotzdem anpfeifen');
          for (const [testId, mindestens] of [['anpfiff-rueckfrage-abpfeifen', 56], ['anpfiff-rueckfrage-trotzdem', 44], ['anpfiff-rueckfrage-abbrechen', 44]] as const) {
            expect((await page.getByTestId(testId).boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(mindestens);
          }
          await expect(page.getByTestId('anpfiff-rueckfrage-stand')).toHaveText('Stand: FC Nordstadt 1:0 SV Südpark');
          await bild(page, testInfo.outputDir, `rueckfrage-${lage}-${g.name}-${thema}`);

          await page.getByTestId(`anpfiff-rueckfrage-${wahl}`).click();
          await expect(rueckfrage(page)).toHaveCount(0);
          if (wahl === 'abpfeifen') {
            // Spiel 11 steht zum Anpfiff bereit und ist nicht angepfiffen
            await expect(page.getByTestId('match-start-button')).toBeEnabled();
            await expect(page.getByTestId('match-pause-button')).toHaveCount(0);
          } else {
            await expect(page.getByTestId('match-pause-button')).toBeVisible();
            await expect(page.getByText('Spiel 9 ist noch offen – beenden oder prüfen')).toBeVisible();
          }
          await bild(page, testInfo.outputDir, `danach-${wahl}-${g.name}-${thema}`);
        });
      }
    }

    test(`@SL-291 · ${g.name} · nur auf Feld 2 wird gespielt: Spiel 11 läuft ohne Rückfrage`, async ({ page, seedIndexedDB }) => {
      await page.setViewportSize({ width: g.width, height: g.height });
      await page.addInitScript(() => localStorage.setItem('hallenfussball-settings', JSON.stringify({ language: 'de' })));
      await seedIndexedDB({ tournaments: [turnier()] });
      await pfeifeAn(page, 10, 2);
      await pfeifeAn(page, 11, 1);
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
    });
  }

  test('@SL-290 @SL-194 aus dem Spielplan: erst die Frage zum Wechsel, beim Anpfiff dann die Frage zum offenen Spiel', async ({ page, seedIndexedDB }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(() => localStorage.setItem('hallenfussball-settings', JSON.stringify({ language: 'de' })));
    await seedIndexedDB({ tournaments: [turnier()] });
    await pfeifeAn(page, 9, 1);
    await page.goto(`/#/tournament/${ID}/schedule`);
    await page.locator(`[data-testid="match-name-${id(11)}-home"]:visible`).first().click();
    await page.getByTestId('match-action-kickOff').click();
    await expect(page.getByText('Spiel 9 läuft weiter. Trotzdem zu Spiel 11 wechseln?')).toBeVisible();
    await bild(page, testInfo.outputDir, 'spielplan-erste-frage');
    await page.getByTestId('confirm-dialog-confirm').click();
    await page.getByTestId('match-start-button').click();
    await expect(rueckfrage(page)).toBeVisible();
    await bild(page, testInfo.outputDir, 'spielplan-zweite-frage');
  });
});
