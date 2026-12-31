/**
 * @ET-094 Am PC stehen in jeder Gruppentabelle alle Spalten bis zu den Punkten ganz da – im Reiter „Tabellen“ und im Spielplan.
 * Gemessen wird die gerenderte Lage: Punktezelle innerhalb der Karte, nichts seitlich zu schieben (Tabellen-Rahmen, Behälter, Seite),
 * kein Name über einer Zahl, höchstens zwei Karten nebeneinander. Saat: `helpers/gruppentabellenSaat.ts`.
 */
import type { Page } from '@playwright/test';
import { test, expect } from './helpers/test-fixtures';
import { animationenFertig } from './helpers/animationenFertig';
import { gruppenTurnier, LANGER_NAME, SAAT_ID } from './helpers/gruppentabellenSaat';

const BEISPIELE = [[2, 1280], [3, 1280], [3, 1440], [4, 1440], [8, 1280], [8, 1920]] as const;
const ANSICHTEN = { Tabellen: 'standings', Spielplan: 'schedule' } as const;

async function oeffnen(page: Page, seed: (d: Record<string, unknown>) => Promise<void>, gruppen: number, breite: number, pfad: string, siege = false): Promise<void> {
  await page.setViewportSize({ width: breite, height: 900 });
  await seed({ tournaments: [gruppenTurnier({ gruppen, siege })] });
  await page.goto(`/#/tournament/${SAAT_ID}/${pfad}`);
  await expect(page.locator('.standings-table')).toHaveCount(gruppen, { timeout: 25000 });
  await expect(page.locator('.standings-table').first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await animationenFertig(page);
}

/** Liefert je Verstoß eine Zeile Text; leer = alles ganz da. */
async function messe(page: Page): Promise<{ verstoesse: string[]; spalten: number[]; karten: number }> {
  return page.evaluate((langerName) => {
    const verstoesse: string[] = [];
    const karten = [...document.querySelectorAll<HTMLElement>('.standings-table')];
    const textRechtecke = (el: Element): DOMRect[] => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
    };
    karten.forEach((karte, k) => {
      const name = `Karte ${String(k + 1)}`;
      const rahmen = karte.querySelector<HTMLElement>('.desktop-view');
      const stil = getComputedStyle(karte);
      const box = karte.getBoundingClientRect();
      const rechts = box.right - parseFloat(stil.borderRightWidth) - parseFloat(stil.paddingRight);
      if (rahmen === null) { verstoesse.push(`${name}: keine breite Tabelle`); return; }
      if (rahmen.scrollWidth > rahmen.clientWidth) { verstoesse.push(`${name}: Tabelle ${String(rahmen.scrollWidth)} px in ${String(rahmen.clientWidth)} px`); }
      if (karte.scrollWidth > karte.clientWidth) { verstoesse.push(`${name}: Karte läuft über (${String(karte.scrollWidth)} > ${String(karte.clientWidth)})`); }
      const koepfe = rahmen.querySelectorAll('thead th');
      if (koepfe.length !== 9) { verstoesse.push(`${name}: ${String(koepfe.length)} statt 9 Spalten`); }
      if (!(karte.textContent ?? '').includes(langerName.split('/')[1])) { verstoesse.push(`${name}: langer Name fehlt`); }
      for (const zeile of rahmen.querySelectorAll('tr')) {
        const zellen = [...zeile.children];
        const punkte = zellen[zellen.length - 1].getBoundingClientRect();
        if (punkte.right > rechts + 0.5) { verstoesse.push(`${name}: Punktezelle ${String(Math.round(punkte.right - rechts))} px über dem Kartenrand`); break; }
        // Überdeckung nur in den Teamzeilen: im Kopf steckt zusätzlich die versteckte Langform der Kurzwörter
        if (zeile.parentElement?.tagName !== 'TBODY') { continue; }
        const zahlen = zellen.filter((_, i) => i !== 1).flatMap(textRechtecke);
        const namen = textRechtecke(zellen[1]);
        const deckt = namen.some((n) => zahlen.some((z) => n.left < z.right - 0.5 && z.left < n.right - 0.5 && n.top < z.bottom - 0.5 && z.top < n.bottom - 0.5));
        if (deckt) { verstoesse.push(`${name}: Name über einer Zahl (${(zellen[1].textContent ?? '').trim()})`); }
      }
    });
    // die Seite und jeder Behälter um die Karten: nichts seitlich zu schieben
    for (let el: HTMLElement | null = karten[0]?.parentElement ?? null; el !== null; el = el.parentElement) {
      if (el !== document.documentElement && getComputedStyle(el).overflowX !== 'visible' && el.scrollWidth > el.clientWidth) {
        verstoesse.push(`Behälter ${el.tagName}.${el.className} schiebbar (${String(el.scrollWidth)} > ${String(el.clientWidth)})`);
      }
    }
    const doc = document.documentElement;
    if (doc.scrollWidth > doc.clientWidth) { verstoesse.push(`Seite schiebbar (${String(doc.scrollWidth)} > ${String(doc.clientWidth)})`); }
    const spalten = [...new Set(karten.map((k) => Math.round(k.getBoundingClientRect().left)))];
    return { verstoesse, spalten, karten: karten.length };
  }, LANGER_NAME);
}

test.describe('@ET-094 Gruppentabellen am PC', () => {
  test.beforeEach(({ page: _page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'setzt das Fenster selbst');
  });

  for (const [ansicht, pfad] of Object.entries(ANSICHTEN)) {
    for (const [gruppen, breite] of BEISPIELE) {
      test(`@ET-094 ${ansicht}: ${String(gruppen)} Gruppen bei ${String(breite)} Pixeln – alle Spalten ganz da`, async ({ page, seedIndexedDB }) => {
        await oeffnen(page, seedIndexedDB, gruppen, breite, pfad);
        const { verstoesse, spalten } = await messe(page);
        console.info(`ET094 ${ansicht} ${String(gruppen)}x${String(breite)} spalten=${String(spalten.length)} ${verstoesse.join(' | ') || 'ok'}`);
        expect(verstoesse).toEqual([]);
        expect(spalten.length, 'höchstens zwei Karten nebeneinander').toBeLessThanOrEqual(2);
      });
    }
  }
});

test.describe('@ET-094 Gegenbeispiele', () => {
  test.beforeEach(({ page: _page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'setzt das Fenster selbst');
  });

  // Platz für zwei Karten reicht nicht: untereinander statt abgeschnitten. Der Spielplan (ohne Sortierköpfe) kommt mit weniger Breite aus.
  for (const [pfad, breite] of [['standings', 1200], ['schedule', 1150]] as const) {
    test(`@ET-094 ${pfad}: bei ${String(breite)} Pixeln stehen 3 Gruppen untereinander`, async ({ page, seedIndexedDB }) => {
      await oeffnen(page, seedIndexedDB, 3, breite, pfad);
      const { verstoesse, spalten } = await messe(page);
      expect(verstoesse).toEqual([]);
      expect(spalten).toHaveLength(1);
    });
  }

  test('@ET-094 eine Gruppe nutzt die ganze Breite', async ({ page, seedIndexedDB }) => {
    await oeffnen(page, seedIndexedDB, 1, 1440, 'standings');
    const raster = await page.locator('.group-tables-container > div').first().boundingBox();
    const karte = await page.locator('.standings-table').boundingBox();
    expect(karte?.width).toBe(raster?.width);
  });
});

test.describe('@ET-094 zwei Karten nebeneinander, solange beide ganz passen', () => {
  test.beforeEach(({ page: _page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'setzt das Fenster selbst');
  });

  // 1270 = Fenster 1280 mit 10-px-Rollleiste der App, 1263 = mit 17-px-Rollleiste (das Testfenster hat keine)
  const ZWEI = [['standings', 2, 1270], ['standings', 2, 1280], ['standings', 2, 1440], ['standings', 3, 1280], ['schedule', 2, 1263], ['schedule', 2, 1280], ['schedule', 2, 1440], ['schedule', 3, 1263]] as const;
  for (const [pfad, gruppen, breite] of ZWEI) {
    test(`@ET-094 ${pfad}: ${String(gruppen)} Gruppen bei ${String(breite)} Pixeln stehen zwei Karten nebeneinander`, async ({ page, seedIndexedDB }) => {
      await oeffnen(page, seedIndexedDB, gruppen, breite, pfad);
      const { verstoesse, spalten } = await messe(page);
      expect(verstoesse).toEqual([]);
      expect(spalten).toHaveLength(2);
    });
  }

  // Die App-Schrift „Klein“ schrumpft rem, Abstände und Logos in Pixeln bleiben
  test('@ET-094 App-Schrift „Klein“ bei 1120 Pixeln: keine Spalte angeschnitten', async ({ page, seedIndexedDB }) => {
    await oeffnen(page, seedIndexedDB, 3, 1120, 'standings');
    await page.evaluate(() => { document.documentElement.setAttribute('data-font-size', 'small'); });
    await animationenFertig(page);
    expect((await messe(page)).verstoesse).toEqual([]);
  });

  test('@ET-094 nach Gegentoren sortiert, Wertung mit „Siege“, bei 1250 Pixeln: keine Spalte angeschnitten', async ({ page, seedIndexedDB }) => {
    await oeffnen(page, seedIndexedDB, 2, 1250, 'standings', true);
    const tore = page.getByTestId('sort-head-gA-tore');
    for (let i = 0; i < 3; i++) { await tore.click(); }
    await expect(page.locator('[data-testid="sort-reset-gA"]')).toBeVisible();
    await animationenFertig(page);
    expect((await messe(page)).verstoesse).toEqual([]);
  });
});
