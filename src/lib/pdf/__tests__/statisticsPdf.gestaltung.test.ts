/**
 * Gestaltung des Statistik-Berichts nach Bild-OK 22.12. (Mockup Variante B): Turnierfarbe als Akzent (@DR-069), zweispaltige
 * Listen (@DR-068, @DR-071), Fair-Play-Punktwerte in der Legende (@DR-071). Gemessen am fertigen PDF, unter beiden Zeichenschichten.
 */
import { describe, expect, it } from 'vitest';
import { printPage } from '../../../design-tokens/print';
import { printAccentDefault } from '../../../design-tokens/print-sheet';
import { NIKO, NIKO_PLACEMENT, NIKO_TEAMS, nikoEvent, nikoMatch, nikolausturnier } from '../../../core/statistics/__tests__/nikolausturnier';
import { DFBNET_PROFILE, UEFA_PROFILE, type FairPlayProfile } from '../../../core/stats/fairPlayProfiles';
import type { StatisticsChapter } from '../../../core/statistics/chapters';
import { zebraTone } from '../../color/accent';
import type { LayoutPage, LayoutRect, LayoutText } from './pdfjsLayout';
import { cellTexts, headings, sameColor, statisticsPdf } from './statisticsSupport';
import type { PdfLocale } from '../translations';

const TOL = 0.5;
const BLUE = '#1d4ed8';
const ALL: StatisticsChapter[] = ['numbers', 'placement', 'scorers', 'fairPlay', 'records', 'cleanSheets', 'shootouts'];

/** `count` verschiedene Torschützen mit je einem Tor. */
const withScorers = (count: number) => nikolausturnier({
  matches: [nikoMatch(1, NIKO.nord, NIKO.sued, count, 0, {
    events: Array.from({ length: count }, (_, i) => nikoEvent('GOAL', { teamId: NIKO.nord, playerNumber: i + 1 })),
  })],
});

const text = (page: LayoutPage, str: string): LayoutText => {
  const found = page.texts.find(t => t.str === str);
  expect(found, str).toBeDefined();
  return found!;
};
const filled = (page: LayoutPage, color: string): LayoutRect[] => page.rects.filter(r => sameColor(r.fill, color));
const horizontal = (page: LayoutPage, color: string) => page.lines.filter(l => Math.abs(l.y1 - l.y2) < 0.05 && sameColor(l.color, color));
const contentWidth = (page: LayoutPage): number => page.width - printPage.margin.left - printPage.margin.right;

describe.each([
  ['ohne Logo das Grün der App', undefined, printAccentDefault],
  ['Turnierfarbe aus dem Logo', { line: BLUE, tint: zebraTone(BLUE) }, { line: BLUE, tint: zebraTone(BLUE) }],
] as const)('@DR-069 Akzent: %s', (_name, chosen, accent) => {
  const report = () => statisticsPdf(nikolausturnier(), 'de', { chapters: ['numbers', 'scorers', 'fairPlay'], ...(chosen ? { accent: chosen } : {}) });

  it('@DR-069 getöntes Kopfband mit Akzentbalken, Turniername groß oben, „Statistik-Bericht“ darunter', async () => {
    const { pages: [page] } = await report();
    const name = text(page, 'Nikolausturnier');
    const sub = text(page, 'Statistik-Bericht');
    expect(sub.y).toBeGreaterThan(name.y);
    expect([Math.round(name.size), Math.round(sub.size)]).toEqual([18, 15]);
    const band = filled(page, accent.tint).find(r => r.y <= name.y - 3 && r.y + r.h >= sub.y && r.w >= contentWidth(page) - TOL);
    expect(band, 'Kopfband').toBeDefined();
    const bar = filled(page, accent.line).find(r => Math.abs(r.y - (band!.y + band!.h)) <= TOL && r.w >= contentWidth(page) - TOL);
    expect(bar, 'Akzentbalken').toBeDefined();
    expect(bar!.h).toBeCloseTo(2, 0);
  });

  it('@DR-069 vier getönte Kacheln mit Akzentkante', async () => {
    const { pages: [page] } = await report();
    const number = text(page, '24');
    const tiles = filled(page, accent.tint).filter(r => Math.abs(r.h - 24) <= TOL);
    expect(tiles).toHaveLength(4);
    const edges = filled(page, accent.line).filter(r => Math.abs(r.y + r.h - (tiles[0].y + 24)) <= TOL && r.h < 2);
    expect(edges).toHaveLength(4);
    expect(number.y).toBeGreaterThan(tiles[0].y);
  });

  it('@DR-069 kurzer Balken unter jeder Kapitelüberschrift', async () => {
    const { pages } = await report();
    for (const page of pages) {
      for (const heading of page.texts.filter(t => Math.round(t.size) === 16 && Math.abs(t.x - printPage.margin.left) < TOL)) {
        const bar = filled(page, accent.line).find(r => Math.abs(r.w - 14) <= TOL && r.y > heading.y && r.y - heading.y < 5);
        expect(bar, `Balken unter ${heading.str}`).toBeDefined();
      }
    }
  });

  it('@DR-069 Tabellenkopf und jede zweite Zeile hell getönt, erste Zeile weiß; Akzentlinie unter Kopf und letzter Zeile', async () => {
    const { pages: [page] } = await statisticsPdf(nikolausturnier(), 'de', { chapters: ['fairPlay'], ...(chosen ? { accent: chosen } : {}) });
    const rows = filled(page, accent.tint).filter(r => Math.abs(r.h - 8) <= TOL).sort((a, b) => a.y - b.y);
    const head = rows[0];
    expect(head.y).toBeLessThan(text(page, 'Punkte').y);
    // Kopf, dann Zeile 2, 4, 6, 8
    expect(rows.map(r => Math.round((r.y - head.y) / head.h))).toEqual([0, 2, 4, 6, 8]);
    const lines = horizontal(page, accent.line).map(l => l.y1).sort((a, b) => a - b);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBeCloseTo(head.y + head.h, 0);
    expect(lines[1]).toBeCloseTo(head.y + 9 * head.h, 0);
  });

  it('@DR-017 Text bleibt schwarz, nur der Fußzeilen-Hinweis grau', async () => {
    const { pages } = await report();
    for (const page of pages) {
      expect(page.textColors.every(c => sameColor(c, '#000000') || sameColor(c, '#595959'))).toBe(true);
    }
  });
});

describe('@DR-069 Folgeseiten mit kleinem Kopf mittig', () => {
  it('@DR-069 Turniername und „Statistik-Bericht“ mittig über dem Inhalt, nicht auf Seite 1 doppelt', async () => {
    const { pages } = await statisticsPdf(nikolausturnier(), 'de', { chapters: ALL, placement: NIKO_PLACEMENT });
    expect(pages.length).toBeGreaterThan(1);
    for (const page of pages.slice(1)) {
      const [name, sub] = [text(page, 'Nikolausturnier'), text(page, 'Statistik-Bericht')];
      expect([Math.round(name.size), Math.round(sub.size)]).toEqual([16, 11]);
      for (const item of [name, sub]) { expect(Math.abs(item.x + item.w / 2 - page.width / 2)).toBeLessThan(TOL); }
      expect(sub.y).toBeGreaterThan(name.y);
      expect(Math.min(...page.texts.map(t => t.y))).toBe(name.y);
    }
    expect(pages[0].texts.filter(t => t.str === 'Nikolausturnier')).toHaveLength(1);
  });
});

/** Linke Kanten, an denen die Spaltenüberschrift steht. */
const headColumns = (page: LayoutPage, label: string): number[] => page.texts.filter(t => t.str === label).map(t => t.x);

describe('@DR-071 Endplatzierung und Zu-null zweispaltig', () => {
  it.each([['placement', 'Platz'], ['cleanSheets', 'Spiele']] as const)('@DR-071 %s: Plätze 1–4 links, 5–8 rechts', async (chapter, label) => {
    const { pages: [page] } = await statisticsPdf(nikolausturnier(), 'de', { chapters: [chapter], placement: NIKO_PLACEMENT });
    expect(headColumns(page, label)).toHaveLength(2);
    const teams = page.texts.filter(t => NIKO_TEAMS.some(team => team.name === t.str));
    const left = teams.filter(t => t.x < page.width / 2);
    const right = teams.filter(t => t.x >= page.width / 2);
    expect([left.length, right.length]).toEqual([4, 4]);
    expect(Math.max(...left.map(t => t.y))).toBeCloseTo(Math.max(...right.map(t => t.y)), 1);
  });
});

describe('@DR-068 die zweispaltige Torschützenliste darf auf der laufenden Seite beginnen und weiterlaufen', () => {
  it('@DR-068 beginnt unter Kacheln und Endplatzierung, links voll vor rechts, Fortsetzung mit Kopf', async () => {
    const { pages } = await statisticsPdf(withScorers(60), 'de', { chapters: ['numbers', 'placement', 'scorers'], placement: NIKO_PLACEMENT });
    expect(pages).toHaveLength(2);
    expect(headings([pages[0]])).toEqual(['Turnier in Zahlen', 'Endplatzierung', 'Torschützenliste']);
    expect(headings([pages[1]])).toEqual(['Torschützenliste – Fortsetzung']);
    for (const page of pages) { expect(headColumns(page, 'Spieler'), 'zwei Spalten mit Kopf').toHaveLength(2); }
    const numbers = (page: LayoutPage, right: boolean): number[] => page.texts
      .filter(t => /^#\d+$/.test(t.str) && (t.x >= page.width / 2) === right).map(t => Number(t.str.slice(1)));
    const order = pages.flatMap(page => [...numbers(page, false), ...numbers(page, true)]);
    expect(order).toEqual(Array.from({ length: 60 }, (_, i) => i + 1));
    // Seite 1: beide Spalten gleich voll; letzte Seite: ausgeglichen
    expect(numbers(pages[0], false)).toHaveLength(numbers(pages[0], true).length);
    expect(numbers(pages[1], false).length - numbers(pages[1], true).length).toBeLessThanOrEqual(1);
  });
});

const legendLine = (p: FairPlayProfile): string => `Punkte: Gelb ${p.yellow} · Gelb-Rot ${p.yellowRed} · Zeitstrafe ${p.timePenalty} · Rot ${p.red}`;

describe('@DR-071 die Legende nennt die Punktwerte des Fair-Play-Profils', () => {
  const report = (locale: PdfLocale, fairPlayProfile?: FairPlayProfile) =>
    statisticsPdf(nikolausturnier(), locale, { chapters: ['fairPlay'], ...(fairPlayProfile ? { fairPlayProfile } : {}) });
  const points = (page: LayoutPage, team: string): string => cellTexts(page).find(r => r[1] === team)!.at(-1)!;

  it('@DR-071 Standardprofil: Gelb 1 · Gelb-Rot 3 · Zeitstrafe 3 · Rot 5, unter der Tabelle', async () => {
    const { pages: [page] } = await report('de');
    expect(legendLine(DFBNET_PROFILE)).toBe('Punkte: Gelb 1 · Gelb-Rot 3 · Zeitstrafe 3 · Rot 5');
    const legend = text(page, legendLine(DFBNET_PROFILE));
    expect(legend.y).toBeGreaterThan(text(page, 'SG Mitte').y);
    expect(points(page, 'SG Mitte')).toBe('6');
  });

  it('@DR-071 zweites Profil: Werte und Punkte folgen dem Profil', async () => {
    const { pages: [page] } = await report('de', UEFA_PROFILE);
    text(page, legendLine(UEFA_PROFILE));
    expect(page.texts.map(t => t.str)).not.toContain(legendLine(DFBNET_PROFILE));
    expect(points(page, 'SG Mitte')).toBe('4');
  });

  it('@DR-071 @DR-060 englisch', async () => {
    const { pages: [page] } = await report('en');
    text(page, 'Points: Yellow 1 · Yellow-red 3 · Time penalty 3 · Red 5');
  });
});

describe('@DR-071 Team-Spalte fest, Zahlen direkt daneben; lange Wörter bleiben ganz (hf-7eb)', () => {
  const columns = (page: LayoutPage): number[] => page.lines.filter(l => Math.abs(l.x1 - l.x2) < 0.05).map(l => l.x1).sort((a, b) => a - b);

  it('@DR-071 Fair-Play: Rang 12 mm, Team 58 mm, Zahlenspalten gleich breit bis zum Rand', async () => {
    const { pages: [page] } = await statisticsPdf(nikolausturnier(), 'de', { chapters: ['fairPlay'] });
    const x = [printPage.margin.left, ...columns(page), page.width - printPage.margin.right];
    const widths = x.slice(1).map((v, i) => v - x[i]);
    expect(widths[0]).toBeCloseTo(12, 1);
    expect(widths[1]).toBeCloseTo(58, 1);
    for (const width of widths.slice(2)) { expect(width).toBeCloseTo(22, 1); }
  });

  const TOKEN = 'Sportgemeinschaftmusterstadtneustadt1904';
  const longNames = () => nikolausturnier({ teams: NIKO_TEAMS.map(t => (t.id === NIKO.nord ? { ...t, name: TOKEN } : t)) });
  const placement = NIKO_PLACEMENT.map(p => (p.teamName === 'FC Nord' ? { ...p, teamName: TOKEN } : p));

  it.each(['placement', 'scorers', 'fairPlay', 'records', 'cleanSheets'] as const)('@DR-071 ein 40-Zeichen-Wort bleibt ganz (%s)', async chapter => {
    const { pages } = await statisticsPdf(longNames(), 'de', { chapters: [chapter], placement });
    const all = pages.flatMap(p => p.texts).flatMap(t => t.str.split(' '));
    expect(all).toContain(TOKEN);
  });
});
