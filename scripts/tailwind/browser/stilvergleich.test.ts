/**
 * @GS-002 Gegenbeispiel-Test des Stil-Vergleichs im echten Browser (Plan Schritt 1b, Review 2 N5): Das Werkzeug muss
 * eine absichtlich geänderte Regel finden, sonst prüft sein erster Einsatz das Werkzeug und nicht den Bestand.
 * Lauf: `npm run test:stilvergleich` (braucht Chromium; nicht im Unit-Job, wie der Härtetest der visuellen Messung).
 */
import { chromium, type Browser, type Page } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error -- ESM-Hilfsmodul ohne Typen
import { erfasseStile } from '../stilvergleich-seite.mjs';
// @ts-expect-error -- ESM-Hilfsmodul ohne Typen
import { vergleicheErfassung } from '../stilvergleich-kern.mjs';

type Erfassung = { k: string; h: string }[];
interface AusschlussElement { ansichten: string[]; pfad?: string; eigenschaften: string[] }
interface Optionen { ausschluss?: { eigenschaften?: { name: string }[]; elemente?: AusschlussElement[] }; voll?: boolean; ansicht?: string }
const seite = erfasseStile as (o: Optionen) => { elemente: Erfassung };
const vergleiche = vergleicheErfassung as (a: Erfassung, b: Erfassung) => { abweichend: string[]; nurBasis: string[]; nurZweig: string[] };

let browser: Browser;
let page: Page;
beforeAll(async () => {
  browser = await chromium.launch();
  page = await (await browser.newContext({ viewport: { width: 800, height: 600 } })).newPage();
});
afterAll(async () => {
  await browser.close();
});

const KOERPER = '<div class="k" id="a">Text</div><button class="b">Knopf</button>';
async function erfasse(css: string, html: string = KOERPER, optionen: Optionen = {}, tab = false): Promise<Erfassung> {
  await page.setContent(`<!doctype html><html><head><style>${css}</style></head><body>${html}</body></html>`);
  if (tab) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(50);
  }
  return (await page.evaluate(seite, optionen)).elemente;
}

const BASIS_CSS = '.k{padding:8px;color:#111}.b{border:1px solid #222}';

describe('@GS-002 Stil-Vergleich im Browser: Gegenbeispiele', () => {
  it('@GS-002 der Stil-Vergleich findet eine absichtlich geänderte Regel', async () => {
    const a = await erfasse(BASIS_CSS);
    const b = await erfasse('.k{padding:9px;color:#111}.b{border:1px solid #222}');
    // das Element selbst und alle, deren Maße davon abhängen (Eltern, Nachbarn), weichen ab: mindestens eines
    expect(vergleiche(a, b).abweichend.length).toBeGreaterThanOrEqual(1);
  });

  it('@GS-002 der Stil-Vergleich meldet nichts bei zwei gleichen Läufen', async () => {
    const a = await erfasse(BASIS_CSS);
    const b = await erfasse(BASIS_CSS);
    expect(vergleiche(a, b)).toEqual({ abweichend: [], nurBasis: [], nurZweig: [] });
  });

  it('@GS-002 Eigenschaften mit --tw- werden ausgeklammert', async () => {
    const registriert = '@property --tw-ring{syntax:"*";inherits:false;initial-value:0}@property --eigen{syntax:"*";inherits:false;initial-value:0}';
    const a = await erfasse(`${registriert}.k{--tw-ring:1;--eigen:1}`);
    const b = await erfasse(`${registriert}.k{--tw-ring:2;--eigen:1}`);
    expect(vergleiche(a, b).abweichend).toEqual([]);
    // Gegenprobe: dieselbe Änderung an einer Eigenschaft ohne --tw- wird gefunden (die Eigenschaften werden also gelesen)
    const c = await erfasse(`${registriert}.k{--tw-ring:1;--eigen:2}`);
    expect(vergleiche(a, c).abweichend).toHaveLength(1);
  });

  it('@GS-002 ein Element auf der Ausschlussliste wird nicht gemeldet', async () => {
    // eine Eigenschaft ohne Folgen für andere (`color` zieht Rahmenfarbe mit, Maße ziehen Eltern mit)
    const aus = { eigenschaften: [{ name: 'cursor' }] };
    const a = await erfasse('.k{cursor:pointer}', KOERPER, { ausschluss: aus });
    const b = await erfasse('.k{cursor:help}', KOERPER, { ausschluss: aus });
    expect(vergleiche(a, b).abweichend).toEqual([]);
    const c = await erfasse('.k{cursor:pointer}');
    const d = await erfasse('.k{cursor:help}');
    expect(vergleiche(c, d).abweichend).toHaveLength(1);
  });

  it('@GS-002 ein Element auf der Ausschlussliste (Ansicht + Pfad + Eigenschaft) wird nicht gemeldet, in anderer Ansicht oder an anderem Pfad schon', async () => {
    const eintrag: AusschlussElement = { ansichten: ['ansicht-a'], pfad: 'html>body[1]>div[1]', eigenschaften: ['cursor'] };
    const optA = { ausschluss: { elemente: [eintrag] }, ansicht: 'ansicht-a' };
    const a = await erfasse('.k{cursor:pointer}', KOERPER, optA);
    const b = await erfasse('.k{cursor:help}', KOERPER, optA);
    expect(vergleiche(a, b).abweichend).toEqual([]);
    // andere Ansicht: derselbe Eintrag gilt nicht
    const optB = { ausschluss: { elemente: [eintrag] }, ansicht: 'ansicht-b' };
    expect(vergleiche(await erfasse('.k{cursor:pointer}', KOERPER, optB), await erfasse('.k{cursor:help}', KOERPER, optB)).abweichend).toHaveLength(1);
    // anderer Pfad: gilt nicht
    const optPfad = { ausschluss: { elemente: [{ ...eintrag, pfad: 'html>body[1]>button[1]' }] }, ansicht: 'ansicht-a' };
    expect(vergleiche(await erfasse('.k{cursor:pointer}', KOERPER, optPfad), await erfasse('.k{cursor:help}', KOERPER, optPfad)).abweichend).toHaveLength(1);
    // ohne Pfad: gilt für alle Elemente der Ansicht
    const optAlle = { ausschluss: { elemente: [{ ansichten: ['ansicht-a'], eigenschaften: ['cursor'] }] }, ansicht: 'ansicht-a' };
    expect(vergleiche(await erfasse('.k{cursor:pointer}', KOERPER, optAlle), await erfasse('.k{cursor:help}', KOERPER, optAlle)).abweichend).toEqual([]);
  });

  it('@GS-002 eine Änderung an ::before wird gefunden', async () => {
    const a = await erfasse('.k::before{content:"x";color:#111}');
    const b = await erfasse('.k::before{content:"x";color:#222}');
    expect(vergleiche(a, b).abweichend).toHaveLength(1);
    // ein Pseudoelement ohne Inhalt zählt nicht
    expect(await erfasse('.k::before{color:#111}')).toHaveLength((await erfasse('')).length);
  });

  it('@GS-002 der Fokusring (Tab auf das erste Bedienelement) wird verglichen', async () => {
    const a = await erfasse(`${BASIS_CSS}.b:focus-visible{outline:2px solid #0f0}`, KOERPER, {}, true);
    const b = await erfasse(`${BASIS_CSS}.b:focus-visible{outline:3px solid #0f0}`, KOERPER, {}, true);
    expect(vergleiche(a, b).abweichend).toHaveLength(1);
    // ohne Tab bleibt der Unterschied unsichtbar: genau deshalb gibt es die Fokus-Messung
    const c = await erfasse(`${BASIS_CSS}.b:focus-visible{outline:2px solid #0f0}`);
    const d = await erfasse(`${BASIS_CSS}.b:focus-visible{outline:3px solid #0f0}`);
    expect(vergleiche(c, d).abweichend).toEqual([]);
  });

  it('@GS-002 ein zusätzliches Element wird als neu gemeldet', async () => {
    const a = await erfasse(BASIS_CSS);
    const b = await erfasse(BASIS_CSS, `${KOERPER}<p>neu</p>`);
    expect(vergleiche(a, b).nurZweig).toHaveLength(1);
  });

  it('@GS-002 die vollständige Erfassung nennt Pfad und Eigenschaften', async () => {
    const r = (await (async () => {
      await page.setContent(`<!doctype html><html><body><div class="k">x</div></body></html>`);
      return page.evaluate(seite, { voll: true });
    })()) as unknown as { elemente: { pfad: string; eigenschaften: Record<string, string> }[] };
    expect(r.elemente.map((e) => e.pfad)).toContain('html>body[1]>div[1]');
    expect(Object.keys(r.elemente[0]?.eigenschaften ?? {}).length).toBeGreaterThan(100);
  });
});
