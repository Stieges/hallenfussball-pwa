/**
 * Monitor-Tabelle: jede Überschrift steht mittig über ihren Werten (@ZM-223; dazu @ZM-125, @ZM-129). Echte Monitor-Seite
 * (`/#/display/…`) mit der eingefrorenen Saat, die je Fall auf „Jeder gegen jeden“ mit 4, 6 oder 10 Teams umgebaut wird; die Lage
 * misst der Browser (jsdom kennt keine). Läuft am Dev-Server und im gebauten Stand. Bilder: Ordner aus TABELLENKOPF_BILDER.
 */
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect } from '@playwright/test';
// @ts-expect-error – .mjs ohne Typen; Lader der eingefrorenen Saat (scripts/visual-metrics)
import { leseSaat, installiereSaat } from '../../scripts/visual-metrics/saat/lader.mjs';

const PROFILE = [{ name: '1080', width: 1920, height: 1080 }, { name: '720', width: 1280, height: 720 }] as const;
const THEMEN = ['dark', 'light'] as const;
const FOLIEN = [
  { id: 'mon-tabelle', name: 'tabelle' },
  { id: 'mon-alle-tabellen', name: 'alle' },
] as const;
const TEAMZAHLEN = [4, 6, 10] as const;
const LANG = 'Spielgemeinschaft Oberweiler-Niederstetten Hallenteam';
const KURZ = ['Kicker Blau', 'Kicker Rot', 'Kicker Grün', 'Kicker Gelb', 'Kicker Weiß', 'Kicker Grau', 'Kicker Lila', 'Kicker Orange', 'Kicker Braun'];
/** Spalten S, U, N, Diff., Pkt. (Platz und Team stehen davor). */
const WERTSPALTEN = [2, 3, 4, 5, 6] as const;

interface Saat { datenbanken: { name: string; eintraege: Record<string, unknown> }[] }
type Daten = Record<string, unknown>;

const uuid = (n: number): string => `00000001-0000-4000-8000-${String(n).padStart(12, '0')}`;

function saatFuer(anzahl: number, thema: string): Saat {
  const saat = leseSaat('hallencup-messlauf') as Saat;
  const db = saat.datenbanken.find((d) => d.name === 'hallenfussball')!;
  const turnier = (db.eintraege.tournaments as Daten[])[0];
  const namen = [LANG, ...KURZ].slice(0, anzahl);
  const teams = namen.map((name, i) => ({ id: uuid(i + 1), name }));
  const matches: Daten[] = [];
  for (let a = 0; a < anzahl; a += 1) {
    for (let b = a + 1; b < anzahl; b += 1) {
      const nr = matches.length + 1;
      matches.push({
        id: `00000003-0000-4000-8000-${String(nr).padStart(12, '0')}`, matchNumber: nr, round: nr, field: 1, slot: nr - 1,
        slotA: { kind: 'team', teamId: teams[a].id }, slotB: { kind: 'team', teamId: teams[b].id },
        scoreA: (a * 3 + b) % 4, scoreB: (a + b * 2) % 3, isFinal: false, phase: 'groupStage', matchStatus: 'finished', decidedBy: 'regular',
        scheduledTime: new Date(Date.UTC(2026, 10, 14, 8, nr * 2)).toISOString(),
      });
    }
  }
  const monitors = (turnier.monitors as Daten[]).map((m) => ({
    ...m, theme: thema,
    slides: m.id === 'mon-tabelle' ? [{ id: 's-tab', type: 'standings', config: {}, order: 0, duration: null }] : m.slides,
  }));
  Object.assign(turnier, { teams, matches, monitors, numberOfTeams: anzahl, groupSystem: 'roundRobin', numberOfGroups: 1, groups: [], groupCompletions: [], finals: false });
  return { ...saat, datenbanken: [db] };
}

interface Messung {
  /** je Wertspalte und Zeile: Abstand Mitte Überschrift – Mitte Wert in Bildpunkten */
  abweichung: number[];
  kopfSchrift: number;
  zeilenSchrift: number;
  kopfHoehe: number;
  unten: number;
}

async function messe(page: Page): Promise<Messung> {
  return page.evaluate((spalten) => {
    const mitte = (zelle: Element): number => {
      // Im Kopf steht neben der sichtbaren Kurzform der Begriff nur zum Vorlesen (`ShortLabel`, @OB-075): gemessen wird das Sichtbare
      const range = document.createRange();
      range.selectNodeContents(zelle.querySelector('[aria-hidden="true"]') ?? zelle);
      const r = range.getBoundingClientRect();
      return r.left + r.width / 2;
    };
    const zeilen = [...document.querySelectorAll('[data-testid="standings-row"]')];
    const kopf = zeilen[0].previousElementSibling as HTMLElement;
    return {
      abweichung: zeilen.flatMap((z) => spalten.map((i) => Math.abs(mitte(kopf.children[i]) - mitte(z.children[i])))),
      kopfSchrift: Math.min(...[...kopf.children].map((c) => parseFloat(getComputedStyle(c).fontSize))),
      zeilenSchrift: parseFloat(getComputedStyle(zeilen[0]).fontSize),
      kopfHoehe: kopf.getBoundingClientRect().height,
      unten: kopf.parentElement!.getBoundingClientRect().bottom,
    };
  }, [...WERTSPALTEN]);
}

test.describe('@ZM-223 Monitor-Tabelle: Überschriften mittig über den Werten', () => {
  test.beforeEach(({ browserName: _b }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Monitor 1920×1080 und 1280×720: ein Projekt genügt');
  });

  for (const folie of FOLIEN) {
    for (const anzahl of TEAMZAHLEN) {
      for (const p of PROFILE) {
        for (const thema of THEMEN) {
          test(`@ZM-223 ${folie.name}, ${String(anzahl)} Teams, ${p.name}, ${thema}: S, U, N, Diff., Pkt. höchstens 2 px neben ihren Werten`, async ({ context, page }, testInfo) => {
            await installiereSaat(context, saatFuer(anzahl, thema));
            await page.setViewportSize({ width: p.width, height: p.height });
            await page.goto(`/#/display/hallencup-messlauf/${folie.id}`);
            await expect(page.getByTestId('standings-row')).toHaveCount(anzahl);
            await expect(page.getByTestId('standings-row').filter({ hasText: 'Niederstetten' })).toHaveCount(1);
            await page.evaluate(() => document.fonts.ready.then(() => new Promise((res) => { requestAnimationFrame(() => { requestAnimationFrame(res); }); })));
            const ordner = process.env.TABELLENKOPF_BILDER;
            if (ordner) {
              mkdirSync(ordner, { recursive: true });
              await page.screenshot({ path: join(ordner, `${folie.name}-${String(anzahl)}-${p.name}-${thema}.png`), animations: 'disabled' });
            }
            const m = await messe(page);
            testInfo.annotations.push({ type: 'messwert', description: `max ${Math.max(...m.abweichung).toFixed(1)} px, Zeile ${m.zeilenSchrift.toFixed(1)} px, Kopf ${m.kopfSchrift.toFixed(1)} px hoch ${m.kopfHoehe.toFixed(1)} px, unten ${m.unten.toFixed(0)} px` });
            console.info(`MESSWERT ${folie.name} ${String(anzahl)} ${p.name} ${thema}: ${testInfo.annotations.at(-1)?.description ?? ''}`);
            expect(Math.max(...m.abweichung), 'größter Abstand Mitte Überschrift – Mitte Wert (px)').toBeLessThanOrEqual(2);
            // @ZM-125: der Kopf bleibt mindestens 3 % der Bildhöhe; @ZM-129: die Tabelle bleibt über dem Bildrand (5 %)
            expect(m.kopfSchrift).toBeGreaterThanOrEqual(p.height * 0.03 - 0.1);
            expect(m.unten).toBeLessThanOrEqual(p.height * 0.95 + 1);
            // Höhenmodell (`standingsFit.ts`) und Zeichnung stimmen überein: Kopfschrift × Zeilenhöhe + 2 × 0,25 em der Zeile + Linie
            const modell = Math.max(p.height * 0.03, 0.84 * m.zeilenSchrift) * 1.2 + 0.5 * m.zeilenSchrift + 1;
            expect(Math.abs(m.kopfHoehe - modell), 'gezeichnete Kopfhöhe gegen das Höhenmodell (px)').toBeLessThanOrEqual(2);
          });
        }
      }
    }
  }
});
