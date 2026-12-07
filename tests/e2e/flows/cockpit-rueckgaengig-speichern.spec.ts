/**
 * E2E: „Rückgängig“ wartet aufs Speichern (PR-7, Entscheidung E; @SL-260, @SL-261).
 * Das Speichern ist im Browser um 400 ms verzögert (`verzoegereSpeichern`, wie im Gherkin „im Test: Speichern um 400 Millisekunden
 * verzögert“): „Rückgängig“ wird direkt nach dem Eintrag getippt, solange er noch „wird gespeichert“ ist. Erwartet: „wird zurückgenommen …“
 * (`match-undo-pending`) steht, solange gespeichert wird, ist weg, sobald die Rücknahme fertig ist; der Eintrag ist zurückgenommen,
 * Foul von 3:00 und Anpfiff bleiben, das Spiel läuft weiter. Bilder nur, wenn RUECKGAENGIG_BILDER gesetzt ist.
 */
import type { Page } from '@playwright/test';
import { test, expect } from '../helpers/test-fixtures';

const ID = 'e2e-rueckgaengig-cup';
const TEAMS = ['f1', 'f2', 'f3', 'f4'].map((n) => `00000000-0000-4000-8000-0000000000${n}`);
const NAMEN = ['FC Nord', 'SV Süd', 'TSV Ost', 'FC West'];
const PAARE: Array<[number, number]> = [[0, 1], [2, 3]];

function cup() {
  const date = new Date(Date.now() + 86_400_000).toISOString().split('T')[0];
  return {
    id: ID, status: 'published', publishedAt: new Date().toISOString(), sport: 'football', sportId: 'football-indoor',
    tournamentType: 'classic', mode: 'classic', numberOfFields: 1, numberOfTeams: 4, numberOfGroups: 1, groupSystem: 'roundRobin',
    groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, gameDuration: 10, breakDuration: 2, gamePeriods: 1,
    placementLogic: ['points', 'goalDifference', 'goalsFor'], finals: { enabled: false }, isKidsTournament: false,
    hideScoresForPublic: false, hideRankingsForPublic: false, resultMode: 'goals', pointSystem: { win: 3, draw: 1, loss: 0 },
    title: 'Rückgängig-Cup', ageClass: 'U12', date, timeSlot: '10:00 - 14:00', startDate: date, startTime: '10:00',
    location: { name: 'Test-Halle' },
    teams: TEAMS.map((id, i) => ({ id, name: NAMEN[i], group: 'A' })),
    matches: PAARE.map(([a, b], i) => ({
      id: `00000000-0000-4000-8000-0000000009${i + 10}`, matchNumber: i + 1, round: i + 1, field: 1, group: 'A', phase: 'groupStage',
      slotA: { kind: 'team', teamId: TEAMS[a] }, slotB: { kind: 'team', teamId: TEAMS[b] }, matchStatus: 'scheduled',
      scheduledTime: `${date}T10:${String(i * 12).padStart(2, '0')}:00.000Z`,
    })),
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
}

async function bild(page: Page, name: string, projekt: string, breite?: { width: number; height: number }): Promise<void> {
  const ordner = process.env.RUECKGAENGIG_BILDER;
  if (!ordner) { return; }
  if (breite) { await page.setViewportSize(breite); }
  await page.screenshot({ path: `${ordner}/${name}-${projekt}.png` });
}

/**
 * Verzögert Lese-Schreib-Zugriffe auf IndexedDB um 400 ms, solange `window.__langsamSpeichern` gesetzt ist: das `get` der
 * Lese-Schreib-Transaktion meldet sein Ergebnis erst nach 400 ms Echtzeit; die Transaktion bleibt über Leseanfragen offen.
 */
const VERZOEGERUNG_SKRIPT = `(() => {
  const echteZeit = performance.now.bind(performance);
  const urspruenglich = IDBObjectStore.prototype.get;
  IDBObjectStore.prototype.get = function (schluessel) {
    const anfrage = urspruenglich.call(this, schluessel);
    if (!window.__langsamSpeichern || this.transaction.mode !== 'readwrite') { return anfrage; }
    let behandler = null;
    Object.defineProperty(anfrage, 'onsuccess', { configurable: true, get() { return behandler; }, set(h) { behandler = h; } });
    const speicher = this;
    const start = echteZeit();
    anfrage.addEventListener('success', (ereignis) => {
      const warte = () => {
        if (echteZeit() - start >= 400) { if (behandler) { behandler.call(anfrage, ereignis); } return; }
        const leer = urspruenglich.call(speicher, '__warten__');
        leer.onsuccess = warte;
      };
      warte();
    });
    return anfrage;
  };
})();`;

const verzoegereSpeichern = (page: Page, an: boolean) => page.evaluate((v) => { (window as unknown as { __langsamSpeichern: boolean }).__langsamSpeichern = v; }, an);

async function anpfiff(page: Page): Promise<void> {
  await page.goto(`/#/tournament/${ID}/live`);
  await page.getByTestId('match-start-button').click({ timeout: 15000 });
  await expect(page.getByTestId('match-pause-button')).toBeVisible();
}

async function foulGespeichert(page: Page): Promise<void> {
  await page.getByTestId('foul-button-away').click();
  await expect(page.getByTestId('match-undo-button')).toBeEnabled();
  await expect(page.getByTestId('foul-button-away')).toContainText('1');
}

test.describe('Cockpit: Rückgängig wartet aufs Speichern (PR-7)', () => {
  test.beforeEach(async ({ page, seedIndexedDB }, testInfo) => {
    test.skip(testInfo.project.name.includes('iPhone'), 'Safe-Area-Emulation verdeckt Tasten (wie live-cockpit.spec.ts)');
    await page.addInitScript(VERZOEGERUNG_SKRIPT); // vor `clock.install`: nimmt die echte Uhr
    await page.clock.install();
    await seedIndexedDB({ tournaments: [cup()] });
  });

  test('@SL-260 Tor wird gespeichert (400 ms), sofort Rückgängig: „wird zurückgenommen …“ steht, danach 0:0, Foul und Anpfiff bleiben, Spiel läuft weiter', async ({ page }, testInfo) => {
    await anpfiff(page);
    await page.clock.fastForward(180_000);
    await foulGespeichert(page); // Foul von 3:00, gespeichert
    await verzoegereSpeichern(page, true);
    await page.getByTestId('goal-button-home').click(); // das Tor wird gespeichert (400 ms) -- die Anzeige kennt es noch nicht
    await page.keyboard.press('Escape'); // Nummernauswahl schließen
    await page.getByTestId('match-undo-button').click();
    await verzoegereSpeichern(page, false);
    await expect(page.getByTestId('match-undo-pending')).toHaveText('wird zurückgenommen …');
    await expect(page.getByTestId('scoreboard-score')).toHaveText('0:0'); // Eintrag noch nicht gespeichert
    await expect(page.getByTestId('match-undo-button')).not.toHaveAttribute('aria-label', /Foul/); // Ziel ist nicht das Foul
    await bild(page, 'v2-wird-zurueckgenommen', testInfo.project.name);
    await bild(page, 'v2-wird-zurueckgenommen-1440', testInfo.project.name, { width: 1440, height: 900 });
    await expect(page.getByTestId('match-undo-pending')).toHaveCount(0, { timeout: 5000 }); // weg, sobald die Rücknahme fertig ist
    await expect(page.getByTestId('scoreboard-score')).toHaveText('0:0');
    await expect(page.getByTestId('foul-button-away')).toContainText('1'); // das Foul von 3:00 zählt weiter
    await expect(page.getByTestId('scoreboard-state')).toContainText('Live');
    await expect(page.getByTestId('match-pause-button')).toBeVisible();
    await bild(page, 'v2-zurueckgenommen', testInfo.project.name);
    await bild(page, 'v2-zurueckgenommen-1440', testInfo.project.name, { width: 1440, height: 900 });
  });

  test('@SL-261 Anpfiff vor 10 Sekunden, Foul wird gespeichert, sofort Rückgängig: das Foul ist zurückgenommen, nie der Anpfiff', async ({ page }) => {
    await anpfiff(page);
    await page.clock.fastForward(10_000);
    await verzoegereSpeichern(page, true);
    await page.getByTestId('foul-button-away').click(); // wird gespeichert (400 ms)
    await page.getByTestId('match-undo-button').click();
    await verzoegereSpeichern(page, false);
    await expect(page.getByTestId('match-undo-pending')).toBeVisible();
    await expect(page.getByTestId('match-undo-pending')).toHaveCount(0, { timeout: 5000 });
    await expect(page.getByTestId('foul-button-away')).toContainText('0'); // Foul zurückgenommen
    await expect(page.getByTestId('scoreboard-state')).toContainText('Live');
    await expect(page.getByTestId('match-start-button')).toHaveCount(0); // nicht wieder zum Anpfiff bereit
    await expect(page.getByTestId('match-pause-button')).toBeVisible();
  });
});
