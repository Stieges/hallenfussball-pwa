/**
 * Statistik-Bericht hält @DR-017 (Rand ringsum ≥ 12 mm, Texte schwarz und nie weiß auf Farbe, Raster ≥ 12 %, schwarzweiß geht nichts verloren),
 * Befund C-STATISTIK-PDF-DR017. Einzige Ausnahme von „schwarz“: der graue Fußzeilen-Hinweis (@BM-058, Kontrast ≥ 4,5 : 1).
 */
import { describe, expect, it } from 'vitest';
import { printAccent, printPage } from '../../../design-tokens/print';
import { printAccentDefault } from '../../../design-tokens/print-sheet';
import { printStatistics } from '../../../design-tokens/print-statistics';
import { grayOf } from '../../color/accent';
import { hallencupTournament } from './pdfFixture';
import { pdfKartenFarben } from '../kartenFarben';
import { gewertetesSpiel, statisticsTournament } from './statisticsFixture';
import { hexOf, lineRows, sameColor, statisticsPdf } from './statisticsSupport';

const TOL = 0.3;
const manyTeams = () => {
  const teams = Array.from({ length: 60 }, (_, i) => ({ id: `t-${i}`, name: `Team ${String(i + 1).padStart(2, '0')}`, group: 'A' }));
  return hallencupTournament({ title: 'Hallencup Nord', teams, matches: gewertetesSpiel(teams) });
};

describe('@DR-017 Rand auf jeder Seite', () => {
  it('Folgeseiten: Tabelle beginnt frühestens bei 14 mm, nichts unter 297 − 12 mm', async () => {
    const { pages } = await statisticsPdf(manyTeams());
    expect(pages.length).toBeGreaterThan(1);
    for (const page of pages.slice(1)) {
      const fills = page.rects.filter(r => r.fill !== undefined);
      expect(Math.min(...fills.map(r => r.y))).toBeGreaterThanOrEqual(printPage.margin.top - TOL);
    }
    for (const page of pages) {
      expect(Math.max(...page.rects.filter(r => r.fill !== undefined).map(r => r.y + r.h))).toBeLessThanOrEqual(page.height - printPage.margin.bottom + TOL);
      expect(Math.max(...page.texts.map(t => t.y))).toBeLessThanOrEqual(page.height - printPage.margin.bottom + TOL);
    }
  });
});

describe('@DR-017 Raster', () => {
  it('Zebrastreifen im Ton des Akzents mit mindestens 12 % Schwarz, nicht heller', async () => {
    const { pages } = await statisticsPdf(statisticsTournament());
    const fills = pages[0].rects.map(r => r.fill).filter((f): f is string => f !== undefined);
    expect(fills.some(f => sameColor(f, printAccentDefault.tint))).toBe(true);
    expect(grayOf(printAccentDefault.tint)).toBeLessThanOrEqual(printAccent.zebraMaxGray);
    expect(fills.some(f => sameColor(f, '#f5f5f5'))).toBe(false);
  });
});

describe('@DR-017 Kopf „Rot“ und Kartenzeichen', () => {
  it('alle Texte schwarz (außer dem grauen Hinweis @BM-058), nie weiß auf Farbe', async () => {
    const { pages } = await statisticsPdf(statisticsTournament());
    const notice = hexOf(printStatistics.noticeInk);
    expect(pages[0].textColors.every(c => sameColor(c, '#000000') || sameColor(c, notice))).toBe(true);
    expect(pages[0].textColors.filter(c => sameColor(c, notice))).toHaveLength(1);
  });

  it('keine Kartenfarbe als Fläche im Kopf (Gegenprobe zu Weiß auf Rot)', async () => {
    const { pages } = await statisticsPdf(statisticsTournament());
    const kartenFarben = [hexOf(pdfKartenFarben.yellow), hexOf(pdfKartenFarben.red)];
    expect(pages[0].rects.filter(r => kartenFarben.some(c => sameColor(r.fill, c)))).toEqual([]);
  });
});

describe('@DR-071 Kurzköpfe mit Legende', () => {
  it.each([['de', 'G-R', 'Zeit', 'G-R = Gelb-Rot, Zeit = Zeitstrafe'], ['en', 'Y-R', 'Time', 'Y-R = Yellow-red, Time = Time penalty']] as const)(
    'Köpfe „%s“ mit Legende darunter', async (locale, yellowRed, time, legend) => {
      const { pages } = await statisticsPdf(statisticsTournament(), locale);
      const texts = lineRows(pages[0]).flat().map(t => t.str);
      expect(texts).toContain(yellowRed);
      expect(texts).toContain(time);
      expect(texts).toContain(legend);
    });
});
