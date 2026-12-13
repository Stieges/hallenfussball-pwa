/**
 * @ZM-188 (Zuschauer-Seite, Handy 360 px): Ein Bindestrich-Wort, das allein breiter ist als die Zeile („Oberweiler-Niederstetten“),
 * bricht am Bindestrich und läuft nicht unter den Ergebniskasten (@OB-021 „kein Element überlappt ein anderes“, @ZM-160 „kein Text
 * liegt über einer Ziffer“). Passt das Wort in eine eigene Zeile, bleibt es ganz (kein Bruch mitten im Wort).
 * Saat `hallencup-messlauf`; läuft nur im Projekt `desktop` (setzt die Fenstergröße selbst).
 */
import type { Page } from '@playwright/test';
import { test, expect } from '../helpers/test-fixtures';
// @ts-expect-error – .mjs ohne Typen; derselbe Lader wie bei `npm run visual:metrics --saat`
import { installiereSaat, leseSaat } from '../../../scripts/visual-metrics/saat/lader.mjs';

interface Befund { namen: number; ueberlappt: string[]; zeilenDesLangenWorts: number[]; mitteBruch: string[] }

async function messe(page: Page): Promise<Befund> {
  return page.evaluate(() => {
    const out: Befund = { namen: 0, ueberlappt: [], zeilenDesLangenWorts: [], mitteBruch: [] };
    const tops = (rects: DOMRect[]): number => new Set(rects.map((r) => Math.round(r.top))).size;
    for (const name of Array.from(document.querySelectorAll<HTMLElement>('[data-testid^="match-name-"]'))) {
      const id = (name.getAttribute('data-testid') ?? '').replace('match-name-', '');
      const kasten = document.querySelector<HTMLElement>(`[data-testid="match-box-${id}"]`);
      const rg = document.createRange();
      rg.selectNodeContents(name);
      const stuecke = Array.from(rg.getClientRects()).filter((r) => r.width > 0.5);
      if (stuecke.length === 0) { continue; }
      out.namen += 1;
      if (kasten) {
        const k = kasten.getBoundingClientRect();
        const schneidet = stuecke.some((r) => r.left < k.right - 0.5 && r.right > k.left + 0.5 && r.top < k.bottom - 0.5 && r.bottom > k.top + 0.5);
        if (schneidet) { out.ueberlappt.push(id); }
      }
      const text = name.textContent ?? '';
      const lang = /Oberweiler-Niederstetten/.exec(text);
      if (lang) {
        const w = document.createTreeWalker(name, NodeFilter.SHOW_TEXT);
        let n: Node | null;
        let pos = 0;
        const rw = document.createRange();
        let start = false;
        while ((n = w.nextNode())) {
          const t = n.textContent ?? '';
          if (!start && pos + t.length > lang.index) { rw.setStart(n, lang.index - pos); start = true; }
          if (start && pos + t.length >= lang.index + lang[0].length) { rw.setEnd(n, lang.index + lang[0].length - pos); break; }
          pos += t.length;
        }
        out.zeilenDesLangenWorts.push(tops(Array.from(rw.getClientRects()).filter((r) => r.width > 0.5)));
      }
      for (const kurz of text.split(/\s+/).filter((x) => /^[^-]+-[^-]+$/.test(x) && x !== 'Oberweiler-Niederstetten')) {
        const i = text.indexOf(kurz);
        const w = document.createTreeWalker(name, NodeFilter.SHOW_TEXT);
        let n: Node | null;
        let pos = 0;
        const rw = document.createRange();
        let start = false;
        while ((n = w.nextNode())) {
          const t = n.textContent ?? '';
          if (!start && pos + t.length > i) { rw.setStart(n, i - pos); start = true; }
          if (start && pos + t.length >= i + kurz.length) { rw.setEnd(n, i + kurz.length - pos); break; }
          pos += t.length;
        }
        if (tops(Array.from(rw.getClientRects()).filter((r) => r.width > 0.5)) > 1 && kurz.length < 14) { out.mitteBruch.push(kurz); }
      }
    }
    return out;
  });
}

test.describe('@ZM-188 Bindestrich-Wort auf der Zuschauer-Seite bei 360 px', () => {
  test('@ZM-188 Zeile „Oberweiler-Niederstetten“ [Ende-zu-Ende]: das zu lange Wort bricht am Bindestrich und kein Name liegt über einem Ergebniskasten', async ({ page }) => {
    test.skip(test.info().project.name !== 'desktop', 'setzt die Fenstergröße selbst, ein Projekt genügt');
    await page.setViewportSize({ width: 360, height: 780 });
    await installiereSaat(page.context(), leseSaat('hallencup-messlauf'));
    await page.goto('/#/live/MESS26');
    await expect(page.locator('[data-testid^="match-name-"]').first()).toBeAttached({ timeout: 25000 });
    const b = await messe(page);
    expect(b.namen).toBeGreaterThan(8);
    expect(b.zeilenDesLangenWorts.length).toBeGreaterThan(0);
    expect(b.zeilenDesLangenWorts.every((z) => z === 2)).toBe(true);
    expect(b.ueberlappt).toEqual([]);
    expect(b.mitteBruch).toEqual([]);
  });
});
