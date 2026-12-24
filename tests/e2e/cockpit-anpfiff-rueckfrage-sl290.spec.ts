/**
 * @SL-290 / @SL-291 Rückfrage vor dem Anpfiff im echten Cockpit (Gast, lokaler Speicher, keine Produktion), Laptop 1440 px und Handy 390 px,
 * hell und dunkel: auf Feld 1 ist Spiel 9 noch offen (läuft oder pausiert) → „Spiel 9 läuft noch auf Feld 1“; „Spiel 9 abpfeifen“ bzw.
 * „Trotzdem anpfeifen“. Gegenbeispiel: nur auf Feld 2 wird gespielt → keine Rückfrage. Bilder nach SL290_BILDER (sonst in den
 * Ausgabeordner). Läuft nur im Projekt `desktop` (setzt die Fenstergröße selbst).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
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

const GERAETE = [{ name: 'handy', width: 390, height: 844 }, { name: 'tablet', width: 768, height: 1024 }, { name: 'laptop', width: 1440, height: 900 }] as const;

/** Ganzer Bildschirm, oder nur `ausschnitt` in voller Größe (lesbar ohne Vergrößern). */
async function bild(page: Page, outputDir: string, name: string, ausschnitt?: Locator): Promise<void> {
  await animationenFertig(page);
  const ordner = process.env.SL290_BILDER ?? outputDir;
  mkdirSync(ordner, { recursive: true });
  await (ausschnitt ?? page).screenshot({ path: join(ordner, `${name}.png`) });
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

/** Die eben geöffnete Frage nimmt noch keine Taste an (@SL-289): erst nach Ablauf der Sperre antworten. */
const antworte = async (page: Page, testId: string): Promise<void> => {
  await expect(page.getByTestId('anpfiff-rueckfrage')).toBeVisible();
  await page.waitForTimeout(1100);
  await page.getByTestId(testId).click();
};

interface Eintrag { type: string; clockMs: number; at: number }

/** Die Einträge eines Spiels aus dem lokalen Speicher der Engine. */
const eintraege = (page: Page, nr: number): Promise<Eintrag[]> => page.evaluate(async (spielId) => {
  const gefunden: unknown[] = [];
  const sammle = (wert: unknown): void => {
    if (Array.isArray(wert)) { wert.forEach(sammle); return; }
    if (wert === null || typeof wert !== 'object') { return; }
    if ('type' in wert && 'clockMs' in wert && 'at' in wert) { gefunden.push(wert); return; }
    Object.values(wert).forEach(sammle);
  };
  for (const { name } of await indexedDB.databases()) {
    const db = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open(name ?? ''); r.onsuccess = () => { ok(r.result); }; });
    if (db.objectStoreNames.contains('matches')) {
      const speicher = db.transaction('matches').objectStore('matches');
      const [keys, werte] = await Promise.all([speicher.getAllKeys(), speicher.getAll()].map((r) => new Promise<unknown[]>((ok) => { r.onsuccess = () => { ok(r.result as unknown[]); }; })));
      werte?.forEach((w, i) => { if (String(keys?.[i]).endsWith(spielId)) { sammle(w); } });
    }
    db.close();
  }
  return gefunden as Eintrag[];
}, id(nr));
const arten = async (page: Page, nr: number): Promise<string[]> => (await eintraege(page, nr)).map((e) => e.type);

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

          await antworte(page, `anpfiff-rueckfrage-${wahl}`);
          await expect(rueckfrage(page)).toHaveCount(0);
          if (wahl === 'abpfeifen') {
            // Spiel 11 steht zum Anpfiff bereit und ist nicht angepfiffen
            await expect(page.getByTestId('match-start-button')).toBeEnabled();
            await expect(page.getByTestId('match-pause-button')).toHaveCount(0);
            // Spiel 9 ist beendet: oben steht die Zeile zum Fortsetzen (erst dann ist das Bild fertig)
            await expect(page.getByRole('button', { name: 'Spiel 9 fortsetzen' })).toBeVisible();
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
    await bild(page, testInfo.outputDir, 'spielplan-erste-frage', page.locator('[aria-modal="true"]'));
    await page.getByTestId('confirm-dialog-confirm').click();
    await page.getByTestId('match-start-button').click();
    await expect(rueckfrage(page)).toBeVisible();
    await bild(page, testInfo.outputDir, 'spielplan-zweite-frage', page.getByTestId('anpfiff-rueckfrage'));
  });

  for (const abstand of [50, 150, 300]) {
    test(`@SL-290 @SL-289 · handy · Doppeltipp auf „Anpfiff“ (${String(abstand)} ms): die Frage bleibt offen, nichts ist gesendet`, async ({ page, seedIndexedDB }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.addInitScript(() => localStorage.setItem('hallenfussball-settings', JSON.stringify({ language: 'de' })));
      await seedIndexedDB({ tournaments: [turnier()] });
      await pfeifeAn(page, 9, 1);
      await zumSpiel(page, 11, 1);
      const box = await page.getByTestId('match-start-button').boundingBox();
      if (!box) { throw new Error('Taste „Anpfiff“ ohne Maße'); }
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      await page.mouse.click(x, y);
      await page.waitForTimeout(abstand);
      await page.mouse.click(x, y);
      await page.waitForTimeout(800); // ein ausgelöster Befehl wäre jetzt gespeichert
      await expect(rueckfrage(page)).toBeVisible();
      expect(await arten(page, 9)).toContain('MATCH_START'); // Anker: der Speicher wird gelesen
      expect(await arten(page, 9)).not.toContain('MATCH_END');
      expect(await arten(page, 11)).not.toContain('MATCH_START');
    });
  }

  for (const g of GERAETE) {
    test(`@SL-290 · ${g.name} · Abpfiff vergessen, Spielzeit abgelaufen: Spiel 9 endet bei 10:00, Meldung mit Stand`, async ({ page, seedIndexedDB }, testInfo) => {
      await page.clock.install();
      await page.setViewportSize({ width: g.width, height: g.height });
      await page.addInitScript(() => localStorage.setItem('hallenfussball-settings', JSON.stringify({ language: 'de' })));
      await seedIndexedDB({ tournaments: [turnier()] });
      await pfeifeAn(page, 9, 1);
      await page.locator('[data-testid^="goal-button-"]').first().click();
      await page.keyboard.press('Escape');
      await expect(page.locator('[aria-modal="true"]')).toHaveCount(0);
      await zumSpiel(page, 11, 1);
      await page.clock.fastForward('25:00');
      await page.getByTestId('match-start-button').click();
      await expect(rueckfrage(page)).toBeVisible();
      await page.clock.runFor(1100);
      await page.getByTestId('anpfiff-rueckfrage-abpfeifen').click();
      await expect(page.getByText('Spiel 9 beendet, 1:0')).toBeVisible();
      const vor = await eintraege(page, 9);
      const anpfiff = vor.find((e) => e.type === 'MATCH_START');
      const ende = vor.find((e) => e.type === 'MATCH_END');
      expect(ende?.clockMs).toBe(600_000);
      // Zeitpunkt = Ablauf der Spielzeit, nicht 25 Minuten später
      expect((ende?.at ?? 0) - (anpfiff?.at ?? 0)).toBeGreaterThanOrEqual(599_000);
      expect((ende?.at ?? 0) - (anpfiff?.at ?? 0)).toBeLessThan(660_000);
      expect(await arten(page, 11)).not.toContain('MATCH_START');
      await bild(page, testInfo.outputDir, `danach-abgelaufen-${g.name}-light`);
    });
  }

  test('@SL-290 · handy · Spiel 9 in der Halbzeit: „abpfeifen“ öffnet Spiel 9 mit Hinweis', async ({ page, seedIndexedDB }, testInfo) => {
    await page.clock.install();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => localStorage.setItem('hallenfussball-settings', JSON.stringify({ language: 'de' })));
    await seedIndexedDB({ tournaments: [{ ...turnier(), gamePeriods: 2, halftimeBreak: 1 }] });
    await pfeifeAn(page, 9, 1);
    await page.clock.fastForward('10:30'); // die erste Halbzeit endet von selbst
    await expect(page.getByTestId('match-wiederanpfiff-button')).toBeVisible();
    await zumSpiel(page, 11, 1);
    await page.getByTestId('match-start-button').click();
    await expect(rueckfrage(page)).toBeVisible();
    await page.clock.runFor(1100);
    await page.getByTestId('anpfiff-rueckfrage-abpfeifen').click();
    await expect(page.getByText('Spiel 9 ist in der Halbzeit und lässt sich noch nicht abpfeifen. Es ist jetzt im Cockpit offen.')).toBeVisible();
    await expect(page.getByTestId('match-wiederanpfiff-button')).toBeVisible();
    await bild(page, testInfo.outputDir, 'halbzeit-hinweis-handy-light');
  });

  test('@SL-290 · handy · Englisch: „Match 9 is still running on Field 1“', async ({ page, seedIndexedDB }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => localStorage.setItem('hallenfussball-settings', JSON.stringify({ language: 'en' })));
    await seedIndexedDB({ tournaments: [turnier()] });
    await pfeifeAn(page, 9, 1);
    await zumSpiel(page, 11, 1);
    await page.getByTestId('match-start-button').click();
    await expect(page.getByRole('alertdialog', { name: /Match 9 is still running/ })).toBeVisible();
    await expect(page.getByTestId('anpfiff-rueckfrage-abpfeifen')).toHaveText('End match 9');
    await bild(page, testInfo.outputDir, 'rueckfrage-englisch-handy-light');
  });
});
