/**
 * E2E: die Zeile zu „Spiel fortsetzen“, während die Datenbank nicht geantwortet oder es abgewiesen hat (@SL-147 Schlusszeilen 28.12.2026, @SL-258),
 * am Handy (390 × 844) und Laptop (1440 × 900), auch nach dem Neuladen; dazu der Uhrstand nach der Annahme. Das Gerät ohne Konto ist das der Turnierleitung.
 * Ohne Server: der Test legt nach dem Abpfiff das Fortsetzen selbst als wartend bzw. abgewiesen in die Spielkopie des Geräts (der Abpfiff steht dort schon
 * als bestätigt) und lädt neu. Den echten Weg ohne Netz → Netz mit der Antwort des Servers prüft `cloud/fortsetzen-pruefung.cloud.spec.ts`.
 * Bilder nur, wenn FORTSETZEN_PRUEFUNG_BILDER gesetzt ist.
 */
import type { Page } from '@playwright/test';
import { test, expect } from '../helpers/test-fixtures';
import { wartePicker } from '../helpers/cockpitNeu';
import { abpfiffHalten } from '../helpers/abpfiff';
import { neuLaden } from '../helpers/neuLaden';

const ID = 'e2e-fortsetzen-pruefung-cup';
const TEAMS = ['f1', 'f2', 'f3', 'f4'].map((n) => `00000000-0000-4000-8000-0000000000${n}`);
const NAMEN = ['FC Nord', 'SV Süd', 'TSV Ost', 'FC West'];
const PAARE: Array<[number, number]> = [[0, 1], [2, 3]];

/** Ein Abschnitt zu 6 Minuten: der Abpfiff von Hand nach 1:00 liegt weit vor dem Ablauf. */
function cup() {
  const date = new Date(Date.now() + 86_400_000).toISOString().split('T')[0];
  return {
    id: ID, status: 'published', publishedAt: new Date().toISOString(), sport: 'football', sportId: 'football-indoor',
    tournamentType: 'classic', mode: 'classic', numberOfFields: 1, numberOfTeams: 4, numberOfGroups: 1, groupSystem: 'roundRobin',
    groupPhaseGameDuration: 6, groupPhaseBreakDuration: 2, gameDuration: 6, breakDuration: 2, gamePeriods: 1,
    placementLogic: ['points', 'goalDifference', 'goalsFor'], finals: { enabled: false }, isKidsTournament: false,
    hideScoresForPublic: false, hideRankingsForPublic: false, resultMode: 'goals', pointSystem: { win: 3, draw: 1, loss: 0 },
    title: 'Prüfung-Cup', ageClass: 'U12', date, timeSlot: '10:00 - 14:00', startDate: date, startTime: '10:00',
    location: { name: 'Test-Halle' },
    teams: TEAMS.map((id, i) => ({ id, name: NAMEN[i], group: 'A' })),
    matches: PAARE.map(([a, b], i) => ({
      id: `00000000-0000-4000-8000-0000000009${i + 10}`, matchNumber: i + 1, round: i + 1, field: 1, group: 'A', phase: 'groupStage',
      slotA: { kind: 'team', teamId: TEAMS[a] }, slotB: { kind: 'team', teamId: TEAMS[b] }, matchStatus: 'scheduled',
      scheduledTime: `${date}T10:${String(i * 8).padStart(2, '0')}:00.000Z`,
    })),
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
}

const GROESSEN = [{ name: 'handy-390', width: 390, height: 844 }, { name: 'laptop-1440', width: 1440, height: 900 }] as const;

async function bild(page: Page, name: string, groesse: string): Promise<void> {
  const ordner = process.env.FORTSETZEN_PRUEFUNG_BILDER;
  if (!ordner) { return; }
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
    .map((a) => a.finished.catch(() => undefined))));
  await page.screenshot({ path: `${ordner}/${name}-${groesse}.png` });
}

/** Spiel 1 anpfeifen, ein Tor für FC Nord, eine Minute spielen und von Hand abpfeifen. */
async function vonHandAbgepfiffen(page: Page): Promise<void> {
  await page.goto(`/#/tournament/${ID}/live`);
  await page.getByTestId('match-start-button').click({ timeout: 15000 });
  await expect(page.getByTestId('match-pause-button')).toBeVisible();
  await page.getByTestId('goal-button-home').click();
  await expect(page.getByTestId('scoreboard-box-links')).toHaveText('1');
  await wartePicker(page);
  await page.keyboard.press('Escape');
  await page.clock.fastForward(60_000);
  await abpfiffHalten(page);
  await expect(page.getByTestId('scoreboard-state')).toContainText('Ende', { timeout: 10_000 });
}

/** „Spiel fortsetzen“ 20 Sekunden nach dem Abpfiff in die Spielkopie schreiben: wartend, abgewiesen oder angenommen (mit Uhr-Korrektur, wie sie der Sender bucht). */
async function fortsetzenInDieKopie(page: Page, antwort: 'wartet' | 'zuSpaet' | 'angenommen'): Promise<void> {
  await page.evaluate((art) => new Promise<void>((fertig, fehler) => {
    const offen = indexedDB.open('hallenfussball-matches');
    offen.onerror = () => fehler(new Error(String(offen.error)));
    offen.onsuccess = () => {
      const db = offen.result;
      const tx = db.transaction('matches', 'readwrite');
      const lesen = tx.objectStore('matches').openCursor();
      lesen.onsuccess = () => {
        const zeiger = lesen.result;
        if (!zeiger) { return; }
        type Eintrag = { type: string; at: number; section: number | null; clockMs: number | null };
        const satz = zeiger.value as { value: { confirmed: Eintrag[]; acked: unknown[]; pending: unknown[]; rejected: unknown[] } };
        const ende = satz.value.confirmed.find((e) => e.type === 'MATCH_END');
        if (ende) {
          const event = { id: '00000000-0000-4000-8000-00000000f0f0', type: 'REOPEN', at: ende.at + 20_000, actor: 'leitung', section: ende.section, clockMs: ende.clockMs, teamId: null, targetId: null, payload: {} };
          if (art === 'angenommen') {
            satz.value.acked.push(event, { ...event, id: '00000000-0000-4000-8000-00000000f0f1', type: 'CLOCK_ADJUST', at: Date.now(), payload: { reason: 'continueWait' } });
          } else if (art === 'wartet') { satz.value.pending.push(event); } else { satz.value.rejected.push({ event, code: 'FORBIDDEN_ACTOR', detail: { reason: 'CONTINUE_WINDOW_EXPIRED' }, rejectedAt: event.at }); }
          zeiger.update(satz);
        }
        zeiger.continue();
      };
      tx.oncomplete = () => { db.close(); fertig(); };
      tx.onerror = () => fehler(new Error(String(tx.error)));
    };
  }), antwort);
  await neuLaden(page);
}

test.describe('Cockpit: „Spiel fortsetzen“ wartet auf die Datenbank (@SL-147)', () => {
  test.beforeEach(async ({ page, seedIndexedDB }, testInfo) => {
    test.skip(testInfo.project.name.includes('iPhone'), 'Safe-Area-Emulation verdeckt Tasten (wie live-cockpit.spec.ts)');
    await page.clock.install();
    await seedIndexedDB({ tournaments: [cup()] });
  });

  for (const g of GROESSEN) {
    test(`[E2E] @SL-147 ${g.name}: nach dem Neuladen steht „Wartet auf Prüfung“, das Spiel bleibt beendet`, async ({ page, context }) => {
      await page.setViewportSize({ width: g.width, height: g.height });
      await vonHandAbgepfiffen(page);
      await page.clock.fastForward(20_000);
      await fortsetzenInDieKopie(page, 'wartet');
      await expect(page.getByTestId('scoreboard-score')).toHaveText('1:0', { timeout: 15_000 });
      await context.setOffline(true);
      await page.clock.fastForward(30_000);
      const zeile = page.getByTestId('fortsetzen-pruefung');
      await bild(page, 'wartet', g.name);
      await expect(zeile).toContainText('Spiel 1: Wartet auf Prüfung');
      await expect(zeile).toContainText('Kein Netz');
      await expect(zeile).toBeInViewport();
      await expect(page.getByTestId('scoreboard-state')).toContainText('Ende');
      await expect(page.getByTestId('match-continue-button')).toHaveCount(0);
      await expect(page.getByTestId('goal-button-home')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Wieder öffnen' })).toHaveCount(0);
      await expect(page.getByTestId('match-correct-button')).toHaveCount(0);
      await context.setOffline(false);
    });

    test(`[E2E] @SL-147 ${g.name}: angenommen nach 60 s, die Uhr läuft mit dem gezeigten Stand weiter`, async ({ page }) => {
      await page.setViewportSize({ width: g.width, height: g.height });
      await vonHandAbgepfiffen(page);
      await page.clock.fastForward(80_000);
      await fortsetzenInDieKopie(page, 'angenommen');
      await expect(page.getByTestId('scoreboard-state')).toContainText('Live', { timeout: 15_000 });
      // abgepfiffen bei rund 1:00 von 6:00: ohne die Korrektur stünden rund 60 s weniger da
      const [min, sek] = (await page.getByTestId('scoreboard-clock-rest').innerText()).split(':').map(Number);
      expect(min * 60 + sek).toBeGreaterThan(280);
      await bild(page, 'angenommen', g.name);
    });

    test(`[E2E] @SL-147 ${g.name}: abgewiesen, das Gerät nennt Grund und Weg, „Verstanden“ räumt die Zeile ab`, async ({ page }) => {
      await page.setViewportSize({ width: g.width, height: g.height });
      await vonHandAbgepfiffen(page);
      await page.clock.fastForward(20_000);
      await fortsetzenInDieKopie(page, 'zuSpaet');
      const zeile = page.getByTestId('fortsetzen-pruefung');
      await expect(zeile).toContainText('Spiel 1 bleibt beendet', { timeout: 15_000 });
      await expect(zeile).toContainText('zu spät angekommen. Mit „Wieder öffnen“ geht es weiter.');
      await bild(page, 'abgewiesen', g.name);
      const taste = page.getByTestId('fortsetzen-pruefung-verstanden');
      expect((await taste.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      await taste.click();
      await expect(zeile).toHaveCount(0);
    });
  }
});
