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

/** Bilder nur mit RUECKGAENGIG_BILDER: Projekt mobile-md = Handy 390, Projekt desktop = Laptop 1440 (Fenster dafür gesetzt). */
async function bild(page: Page, zustand: string, projekt: string): Promise<void> {
  const ordner = process.env.RUECKGAENGIG_BILDER;
  if (!ordner) { return; }
  const art = projekt.includes('mobile') ? 'handy-390' : 'laptop-1440';
  await page.screenshot({ path: `${ordner}/v2-${zustand}-${art}.png` });
}

/**
 * Hält das Speichern im Browser an, bis der Test `window.__freigeben()` ruft (frühestens 400 ms nach dem Tipp): das `get` der
 * Lese-Schreib-Transaktion meldet sein Ergebnis erst dann; die Transaktion bleibt über Leseanfragen offen. Die Verzögerung hängt
 * an keiner Uhr und nicht an der Rechnerlast: der Test prüft den Wartezustand, solange er gehalten wird, und gibt dann frei.
 */
const VERZOEGERUNG_SKRIPT = `(() => {
  const echteZeit = performance.now.bind(performance);
  const urspruenglich = IDBObjectStore.prototype.get;
  window.__halteSpeichern = false;
  window.__freigeben = () => { window.__halteSpeichern = false; };
  IDBObjectStore.prototype.get = function (schluessel) {
    const anfrage = urspruenglich.call(this, schluessel);
    if (!window.__halteSpeichern || this.transaction.mode !== 'readwrite') { return anfrage; }
    let behandler = null;
    Object.defineProperty(anfrage, 'onsuccess', { configurable: true, get() { return behandler; }, set(h) { behandler = h; } });
    const speicher = this;
    const start = echteZeit();
    anfrage.addEventListener('success', (ereignis) => {
      const warte = () => {
        if (!window.__halteSpeichern && echteZeit() - start >= 400) { if (behandler) { behandler.call(anfrage, ereignis); } return; }
        const leer = urspruenglich.call(speicher, '__warten__');
        leer.onsuccess = warte;
      };
      warte();
    });
    return anfrage;
  };
})();`;

type MitSchalter = { __halteSpeichern: boolean; __freigeben: () => void };
const halteSpeichern = (page: Page) => page.evaluate(() => { (window as unknown as MitSchalter).__halteSpeichern = true; });
const gibFrei = (page: Page) => page.evaluate(() => { (window as unknown as MitSchalter).__freigeben(); });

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
    if (process.env.RUECKGAENGIG_BILDER && !testInfo.project.name.includes('mobile')) { await page.setViewportSize({ width: 1440, height: 900 }); }
    await page.clock.install();
    await seedIndexedDB({ tournaments: [cup()] });
  });

  test('@SL-260 Tor wird gespeichert (gehalten, mind. 400 ms), sofort Rückgängig: „wird zurückgenommen …“ steht bei 0:0, nach der Freigabe weg und 0:0, Foul und Anpfiff bleiben', async ({ page }, testInfo) => {
    await anpfiff(page);
    await page.clock.fastForward(180_000);
    await foulGespeichert(page); // Foul von 3:00, gespeichert
    await halteSpeichern(page);
    await page.getByTestId('goal-button-home').click(); // das Tor wird gespeichert (gehalten) -- die Anzeige kennt es noch nicht
    await page.keyboard.press('Escape'); // Nummernauswahl schließen
    await page.getByTestId('match-undo-button').click();
    await expect(page.getByTestId('match-undo-pending')).toHaveText('wird zurückgenommen …');
    await expect(page.getByTestId('scoreboard-score')).toHaveText('0:0'); // Eintrag noch nicht gespeichert
    await expect(page.getByTestId('match-undo-button')).not.toHaveAttribute('aria-label', /Foul/); // Ziel ist nicht das Foul
    await bild(page, 'wird-zurueckgenommen', testInfo.project.name);
    await gibFrei(page);
    await expect(page.getByTestId('match-undo-pending')).toHaveCount(0); // weg, sobald die Rücknahme fertig ist
    await expect(page.getByText('Tor zurückgenommen').first()).toBeVisible(); // die Erledigt-Meldung
    await expect(page.getByTestId('scoreboard-score')).toHaveText('0:0');
    await expect(page.getByTestId('foul-button-away')).toContainText('1'); // das Foul von 3:00 zählt weiter
    await expect(page.getByTestId('scoreboard-state')).toContainText('Live');
    await expect(page.getByTestId('match-pause-button')).toBeVisible();
    await bild(page, 'zurueckgenommen', testInfo.project.name);
  });

  test('@SL-261 Anpfiff vor 10 Sekunden, Foul wird gespeichert (gehalten), sofort Rückgängig: nach der Freigabe ist das Foul zurückgenommen, nie der Anpfiff', async ({ page }) => {
    await anpfiff(page);
    await page.clock.fastForward(10_000);
    await halteSpeichern(page);
    await page.getByTestId('foul-button-away').click(); // wird gespeichert (gehalten)
    await page.getByTestId('match-undo-button').click();
    await expect(page.getByTestId('match-undo-pending')).toBeVisible();
    await expect(page.getByTestId('foul-button-away')).toContainText('0'); // noch nicht gespeichert
    await gibFrei(page);
    await expect(page.getByTestId('match-undo-pending')).toHaveCount(0);
    await expect(page.getByText('Foul zurückgenommen').first()).toBeVisible(); // die Erledigt-Meldung
    await expect(page.getByTestId('foul-button-away')).toContainText('0'); // Foul zurückgenommen
    await expect(page.getByTestId('scoreboard-state')).toContainText('Live');
    await expect(page.getByTestId('match-start-button')).toHaveCount(0); // nicht wieder zum Anpfiff bereit
    await expect(page.getByTestId('match-pause-button')).toBeVisible();
  });
});
