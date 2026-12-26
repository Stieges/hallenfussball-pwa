/**
 * E2E (offline, Gast): @OB-095 – wer direkt nach dem Schließen eines Dialogs die Seite wechselt, bleibt auf der neuen Seite.
 * „Das Gerät ist langsam“: `history.back()` wird verzögert, und die Taste „← Zurück“ wird in genau dieser Zeit ausgelöst
 * (aus der Seite heraus, damit der Zeitpunkt nicht vom Rechner abhängt).
 */
import type { Page } from '@playwright/test';
import { test, expect } from '../helpers/test-fixtures';
import { wartePicker } from '../helpers/cockpitNeu';
import { abpfiffHalten } from '../helpers/abpfiff';

const ID = 'e2e-dialog-seitenwechsel';
const NORD = '00000000-0000-4000-8000-0000000000c1';
const OST = '00000000-0000-4000-8000-0000000000c2';

function turnier(): Record<string, unknown> {
  const date = new Date(Date.now() + 86_400_000).toISOString().split('T')[0];
  return {
    id: ID, status: 'published', publishedAt: new Date().toISOString(), sport: 'football', sportId: 'football-indoor', tournamentType: 'classic', mode: 'classic',
    numberOfFields: 1, numberOfTeams: 2, numberOfGroups: 1, groupSystem: 'roundRobin', groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2,
    gameDuration: 10, breakDuration: 2, gamePeriods: 1, placementLogic: ['points', 'goalDifference', 'goalsFor'], matchCockpitSettings: {},
    isKidsTournament: false, hideScoresForPublic: false, hideRankingsForPublic: false, resultMode: 'goals', pointSystem: { win: 3, draw: 1, loss: 0 },
    title: 'Wechsel-Cup', ageClass: 'U12', date, timeSlot: '10:00 - 12:00', startDate: date, startTime: '10:00', location: { name: 'Halle Nord' },
    teams: [{ id: NORD, name: 'FC Nord' }, { id: OST, name: 'SC Ost' }],
    matches: [{
      id: '00000000-0000-4000-8000-0000000027b1', matchNumber: 1, round: 1, field: 1, teamA: NORD, teamB: OST, slotA: { kind: 'team', teamId: NORD }, slotB: { kind: 'team', teamId: OST }, matchStatus: 'scheduled',
      scheduledTime: `${date}T10:00:00.000Z`, time: '10:00',
    }],
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
}

/** Spielt 2:1 am Feld und füllt die Korrektur auf 3:1 bis zum Grund-Dialog aus. */
async function bisZumSpeichern(page: Page): Promise<void> {
  await page.goto(`/#/tournament/${ID}/schedule`);
  await page.goto(`/#/tournament/${ID}/live`);
  await page.getByTestId('match-start-button').click({ timeout: 15_000 });
  await expect(page.getByTestId('match-pause-button')).toBeVisible();
  for (const seite of ['home', 'away', 'home'] as const) {
    await page.getByTestId(`goal-button-${seite}`).click();
    await wartePicker(page);
    await page.keyboard.press('Escape');
  }
  await abpfiffHalten(page);
  await page.getByTestId('match-correct-button').click();
  await page.getByTestId('cockpit-korrektur-home').fill('3');
  await page.getByTestId('cockpit-korrektur-weiter').click();
  await page.getByTestId('result-entry-reason').selectOption('input_error');
}

const idx = (page: Page): Promise<string> => page.evaluate(() => typeof (window.history.state as { idx?: unknown } | null)?.idx);

test.describe('Seitenwechsel direkt nach dem Schließen eines Dialogs', () => {
  for (const [wann, sofort] of [['im selben Schritt', true], ['einen Takt später', false]] as const) {
    test(`@OB-095 @OB-090 ohne Verzögerung, „← Zurück“ ${wann} nach dem back(): Spielplan bleibt, Rückweg Cockpit, dann davor`, async ({ page, seedIndexedDB }, testInfo) => {
      test.skip(!testInfo.project.name.startsWith('desktop'), 'Gerätebreite spielt keine Rolle');
      await seedIndexedDB({ tournaments: [turnier()] });
      await page.goto('/#/');
      await bisZumSpeichern(page);

      await page.evaluate((gleich) => {
        const zurueck = window.history.back.bind(window.history);
        window.history.back = () => {
          window.history.back = zurueck;
          zurueck(); // das echte back(), unverzögert
          const tippe = () => {
            document.querySelector<HTMLButtonElement>('[data-testid="cockpit-zurueck"]')?.click();
            document.body.dataset.getippt = 'ja';
          };
          if (gleich) { tippe(); } else { setTimeout(tippe, 0); }
        };
      }, sofort);
      await page.getByTestId('result-entry-save').click();

      await expect(page.locator('body')).toHaveAttribute('data-getippt', 'ja');
      await expect(page).toHaveURL(/\/schedule$/);
      await expect(page.getByTestId('cockpit-slim-header')).toHaveCount(0);
      expect(await idx(page), 'der Router zählt weiter').toBe('number');

      await page.goBack();
      await expect(page).toHaveURL(/\/live$/);
      await expect(page.getByTestId('cockpit-slim-header')).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.goBack();
      await expect(page).toHaveURL(/\/schedule$/);
      await page.goBack();
      await expect(page).toHaveURL(/\/#\/$/);
    });
  }

  test('@OB-095 langsames Gerät: „← Zurück“ direkt nach dem Speichern bleibt im Spielplan, die Zurück-Taste führt ins Cockpit', async ({ page, seedIndexedDB }, testInfo) => {
    test.skip(!testInfo.project.name.startsWith('desktop'), 'Gerätebreite spielt keine Rolle');
    await seedIndexedDB({ tournaments: [turnier()] });
    await bisZumSpeichern(page);

    await page.evaluate(() => {
      const zurueck = window.history.back.bind(window.history);
      window.history.back = () => {
        window.history.back = zurueck; // nur das back() des schließenden Dialogs ist langsam
        setTimeout(() => {
          const taste = document.querySelector<HTMLButtonElement>('[data-testid="cockpit-zurueck"]');
          taste?.click();
          setTimeout(() => {
            // Der Spielplan steht schon; erscheint das Cockpit ab hier noch einmal, ist es aufgeblitzt.
            new MutationObserver(() => {
              if (document.querySelector('[data-testid="cockpit-slim-header"]')) { document.body.dataset.cockpitWieder = 'ja'; }
            }).observe(document.body, { childList: true, subtree: true });
            window.addEventListener('popstate', () => { document.body.dataset.backAngekommen = taste ? 'ja' : 'ohne-taste'; }, { once: true });
            zurueck();
          }, 300);
        }, 0);
      };
    });
    await page.getByTestId('result-entry-save').click();

    await expect(page.locator('body')).toHaveAttribute('data-back-angekommen', 'ja');
    await expect(page).toHaveURL(/\/schedule$/);
    await expect(page.getByTestId('cockpit-slim-header')).toHaveCount(0);
    await expect(page.getByTestId('result-entry-reason-dialog')).toHaveCount(0);
    await expect(page.locator('body')).not.toHaveAttribute('data-cockpit-wieder', 'ja');

    await page.goBack();
    await expect(page).toHaveURL(/\/live$/);
    await expect(page.getByTestId('cockpit-slim-header')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('alertdialog')).toHaveCount(0);

    await page.goBack(); // kein Geister-Eintrag: die nächste Zurück-Taste verlässt das Cockpit
    await expect(page).toHaveURL(/\/schedule$/);
  });
});
