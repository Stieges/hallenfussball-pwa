/**
 * Klassen auf den Design-Tokens im Browser (Plan Schritt 2, @GS-003, @GS-005, @GS-006 und Messschritte 2 bis 5).
 * Der Test baut das CSS der echten Eintrittsdatei mit dem Tailwind-Compiler für genau die benutzten Klassen, legt die echte
 * `global.css` danach (ungeschichtet, wie in der App) und misst die berechneten Stile in Chromium. Er braucht keinen App-Server
 * und keine Daten. Lauf: `npm run test:stilvergleich` (braucht Chromium).
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { chromium, type Browser, type Page } from '@playwright/test';
import { compile } from '@tailwindcss/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const WURZEL = resolve(__dirname, '..', '..', '..');
const eintrittPfad = resolve(WURZEL, 'src/styles/tailwind.css');
const eintritt = readFileSync(eintrittPfad, 'utf8');
const globalCss = readFileSync(resolve(WURZEL, 'src/styles/global.css'), 'utf8');
const THEMEN = ['dark', 'light', 'high-contrast'] as const;

let browser: Browser;
beforeAll(async () => { browser = await chromium.launch(); }, 120000);
afterAll(async () => { await browser?.close(); });

/** Öffnet eine leere Seite mit dem Tailwind-CSS für die Klassen und der echten global.css (ungeschichtet, danach). */
async function seite(klassen: string[], koerper: string, breite = 1000, bewegung: 'reduce' | 'no-preference' = 'reduce'): Promise<{ page: Page; schliessen: () => Promise<void> }> {
  const kompiliert = await compile(eintritt, { base: dirname(eintrittPfad), onDependency: () => undefined });
  const tailwind = kompiliert.build(klassen);
  const ctx = await browser.newContext({ viewport: { width: breite, height: 800 }, reducedMotion: bewegung });
  const page = await ctx.newPage();
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${tailwind}</style><style>${globalCss}</style>${bewegung === 'reduce' ? '<style>*,*::before,*::after{transition:none !important;animation:none !important}</style>' : ''}</head><body>${koerper}</body></html>`);
  return { page, schliessen: () => ctx.close() };
}

const setzeThema = (page: Page, thema: string): Promise<void> => page.evaluate((t) => { document.documentElement.setAttribute('data-theme', t); }, thema);
const stil = (page: Page, selektor: string, eigenschaft: string): Promise<string> =>
  page.evaluate(([s, e]) => getComputedStyle(document.querySelector(s as string) as Element).getPropertyValue(e as string), [selektor, eigenschaft]);

describe('@GS-005 Ändert sich ein Token-Wert, ändert sich die Klasse mit', () => {
  it('@GS-005 bg-primary zeigt die neue Farbe, wenn --color-primary am Wurzelelement geändert wird, ohne zweite Datei', async () => {
    const { page, schliessen } = await seite(['bg-primary'], '<div id="k" class="bg-primary">x</div><div id="ref" style="background-color: var(--color-primary)">x</div>');
    try {
      const vorher = await stil(page, '#k', 'background-color');
      expect(vorher).toBe(await stil(page, '#ref', 'background-color'));
      await page.evaluate(() => { document.documentElement.style.setProperty('--color-primary', 'rgb(1, 2, 3)'); });
      expect(await stil(page, '#k', 'background-color')).toBe('rgb(1, 2, 3)');
      expect(vorher).not.toBe('rgb(1, 2, 3)');
    } finally { await schliessen(); }
  });
});

describe('@GS-006 Die drei Themen wirken auch auf Klassen, zum Beispiel beim Schatten', () => {
  it('@GS-006 ein Kasten mit bg-surface und shadow-md hat je Thema Farb- und Schattenwert dieses Themas; hell und dunkel unterscheiden sich im Schatten', async () => {
    const { page, schliessen } = await seite(['bg-surface', 'shadow-md'],
      '<div id="k" class="bg-surface shadow-md">x</div><div id="ref" style="background-color: var(--color-surface); box-shadow: var(--shadow-md)">x</div>');
    try {
      const schatten = new Map<string, string>();
      const farbe = new Map<string, string>();
      for (const thema of THEMEN) {
        await setzeThema(page, thema);
        expect(await stil(page, '#k', 'background-color'), `${thema}: Farbe`).toBe(await stil(page, '#ref', 'background-color'));
        expect(await stil(page, '#k', 'box-shadow'), `${thema}: Schatten`).toBe(await stil(page, '#ref', 'box-shadow'));
        expect(await stil(page, '#k', 'box-shadow')).not.toBe('none');
        schatten.set(thema, await stil(page, '#k', 'box-shadow'));
        farbe.set(thema, await stil(page, '#k', 'background-color'));
      }
      expect(schatten.get('light')).not.toBe(schatten.get('dark'));
      expect(farbe.get('light')).not.toBe(farbe.get('dark'));
    } finally { await schliessen(); }
  });

  it('@GS-006 alle Schatten-Klassen (sm, md, lg, xl, ring-focus, ring-focus-error) folgen dem Thema: der Schatten ändert sich zwischen dunkel und hell', async () => {
    const namen = ['sm', 'md', 'lg', 'xl', 'ring-focus', 'ring-focus-error'];
    const { page, schliessen } = await seite(namen.map((n) => `shadow-${n}`), namen.map((n) => `<div id="k-${n}" class="shadow-${n}">x</div>`).join(''));
    try {
      for (const n of namen) {
        await setzeThema(page, 'dark');
        const dunkel = await stil(page, `#k-${n}`, 'box-shadow');
        await setzeThema(page, 'light');
        const hell = await stil(page, `#k-${n}`, 'box-shadow');
        expect(dunkel, `shadow-${n} dunkel`).not.toBe('none');
        expect(hell, `shadow-${n}: hell gleich dunkel`).not.toBe(dunkel);
      }
    } finally { await schliessen(); }
  });

  it('@GS-006 eine Themen-Variante wirkt nur im eigenen Thema (theme-light, theme-dark, theme-hc)', async () => {
    const { page, schliessen } = await seite(['theme-light:hidden', 'theme-dark:hidden', 'theme-hc:hidden'],
      '<div id="l" class="theme-light:hidden">x</div><div id="d" class="theme-dark:hidden">x</div><div id="h" class="theme-hc:hidden">x</div>');
    try {
      const erwartet: Record<string, string> = { light: 'l', dark: 'd', 'high-contrast': 'h' };
      for (const thema of THEMEN) {
        await setzeThema(page, thema);
        for (const [t, id] of Object.entries(erwartet)) {
          expect(await stil(page, `#${id}`, 'display'), `${thema}: #${id}`).toBe(t === thema ? 'none' : 'block');
        }
      }
    } finally { await schliessen(); }
  });
});

describe('Plan Schritt 2, Messschritt 2 (ohne eigene Kennung, Planinhalt zu @GS-006): Rahmen- und Umrissbreiten', () => {
  it('border-w-<name> und outline-w-<name> geben in allen drei Themen die Breite des Tokens aus', async () => {
    const klassen = ['thin', 'medium', 'strong'].flatMap((n) => [`border-w-${n}`, `outline-w-${n}`]);
    const koerper = ['thin', 'medium', 'strong'].map((n) => `<div id="b-${n}" class="border-w-${n} border-solid">x</div><div id="o-${n}" class="outline-w-${n}" style="outline-style: solid">x</div>`).join('');
    const { page, schliessen } = await seite([...klassen, 'border-solid'], koerper);
    try {
      for (const thema of THEMEN) {
        await setzeThema(page, thema);
        for (const n of ['thin', 'medium', 'strong']) {
          const soll = await page.evaluate((name) => getComputedStyle(document.documentElement).getPropertyValue(`--border-width-${name}`).trim(), n);
          expect(soll).toMatch(/^\d+px$/);
          expect(await stil(page, `#b-${n}`, 'border-top-width'), `${thema} border-w-${n}`).toBe(soll);
          expect(await stil(page, `#o-${n}`, 'outline-width'), `${thema} outline-w-${n}`).toBe(soll);
        }
      }
    } finally { await schliessen(); }
  });
});

describe('@AP-018 @GS-003 Umriss-Abstand: outline-offset-<name> aus --outline-offset-*', () => {
  it('[Werkzeug] outline-offset-thin gibt in allen drei Themen den Wert des Tokens aus, gleich --border-width-medium', async () => {
    const { page, schliessen } = await seite(['outline-offset-thin', 'outline-dashed'], '<div id="o" class="outline-offset-thin outline-dashed">x</div>');
    try {
      for (const thema of THEMEN) {
        await setzeThema(page, thema);
        const soll = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--border-width-medium').trim());
        expect(soll).toMatch(/^\d+px$/);
        expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--outline-offset-thin').trim()), `${thema} Token`).toBe(soll);
        expect(await stil(page, '#o', 'outline-offset'), `${thema} outline-offset-thin`).toBe(soll);
      }
    } finally { await schliessen(); }
  });
});

describe('Plan Schritt 2, Messschritt 3 und 4 (ohne eigene Kennung, Planinhalt zu @GS-003): Klassen ohne Preflight', () => {
  it('Messschritt 3: border und outline ohne Preflight (Ergebnis siehe PR-Text)', async () => {
    const { page, schliessen } = await seite(['border', 'border-solid', 'outline', 'outline-solid'],
      '<div id="a" class="border">x</div><div id="b" class="border border-solid">x</div><div id="c" class="outline">x</div><div id="d" class="outline outline-solid">x</div>');
    try {
      // Messwert: `border` und `outline` zeigen auch ohne Preflight eine Linie (Anfangswert von --tw-border-style und --tw-outline-style ist solid)
      for (const id of ['a', 'b']) {
        expect(await stil(page, `#${id}`, 'border-top-style'), `#${id} border`).toBe('solid');
        expect(await stil(page, `#${id}`, 'border-top-width'), `#${id} border`).toBe('1px');
      }
      for (const id of ['c', 'd']) {
        expect(await stil(page, `#${id}`, 'outline-style'), `#${id} outline`).toBe('solid');
        expect(await stil(page, `#${id}`, 'outline-width'), `#${id} outline`).toBe('1px');
      }
    } finally { await schliessen(); }
  });

  it('Messschritt 4: transition und Schriftfamilie bei --*: initial (Ergebnis siehe PR-Text)', async () => {
    const { page, schliessen } = await seite(['transition', 'transition-colors', 'font-sans'],
      '<div id="a" class="transition">x</div><div id="b" class="transition-colors">x</div><div id="c" class="font-sans">x</div>', 1000, 'no-preference');
    try {
      expect(await stil(page, '#a', 'transition-duration')).toBe('0s');
      expect(await stil(page, '#b', 'transition-duration')).toBe('0s');
      expect(await stil(page, '#c', 'font-family')).toBe(await stil(page, 'body', 'font-family'));
    } finally { await schliessen(); }
  });
});

describe('Plan Schritt 2, Messschritt 5 (ohne eigene Kennung, Planinhalt zu @GS-005): Breakpoints in Bildpunkten', () => {
  it('tablet:block und desktop:block greifen bei 767, 768 und 769 sowie 1023, 1024 und 1025 Bildpunkten genau ab ihrer Breite', async () => {
    const erwartung: [number, string, string][] = [
      [767, 'none', 'none'], [768, 'block', 'none'], [769, 'block', 'none'], [1023, 'block', 'none'], [1024, 'block', 'block'], [1025, 'block', 'block'],
    ];
    for (const [breite, tablet, desktop] of erwartung) {
      const { page, schliessen } = await seite(['hidden', 'tablet:block', 'desktop:block'],
        '<div id="t" class="hidden tablet:block">x</div><div id="d" class="hidden desktop:block">x</div>', breite);
      try {
        expect(await stil(page, '#t', 'display'), `tablet bei ${breite}`).toBe(tablet === 'block' ? 'block' : 'none');
        expect(await stil(page, '#d', 'display'), `desktop bei ${breite}`).toBe(desktop === 'block' ? 'block' : 'none');
      } finally { await schliessen(); }
    }
  });
});
