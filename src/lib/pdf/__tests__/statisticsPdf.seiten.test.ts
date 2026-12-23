/**
 * Seitenfluss des Statistik-Berichts (@DR-068). Ohne Annahme über genaue Umbruchstellen (die Zeichenschichten messen
 * verschieden): geprüft wird, wo eine Überschrift steht und dass nichts verloren geht.
 */
import { describe, expect, it } from 'vitest';
import { NIKO, NIKO_TEAMS, nikoEvent, nikoMatch, nikolausturnier } from '../../../core/statistics/__tests__/nikolausturnier';
import { hallencupTournament } from './pdfFixture';
import { gewertetesSpiel } from './statisticsFixture';
import { cellTexts, headings, statisticsPdf } from './statisticsSupport';

/** `count` verschiedene Torschützen, damit die Torschützenliste eine Seite großteils füllt. */
/* Zweispaltig braucht die Liste doppelt so viele Zeilen, um die Seite zu füllen. */
const withScorers = (count: number) => nikolausturnier({
  matches: [nikoMatch(1, NIKO.nord, NIKO.sued, count, 0, {
    events: Array.from({ length: count }, (_, i) => nikoEvent('GOAL', { teamId: NIKO.nord, playerNumber: i + 1 })),
  })],
});

describe('@DR-068 ein Kapitel, das auf eine Seite passt, wird nicht getrennt', () => {
  it('@DR-068 Fair-Play mit 8 Teams beginnt oben auf der nächsten Seite, wenn der Rest nicht reicht', async () => {
    const { pages } = await statisticsPdf(withScorers(44), 'de', { chapters: ['scorers', 'fairPlay'] });
    expect(pages).toHaveLength(2);
    expect(headings([pages[0]])).toEqual(['Torschützenliste']);
    expect(headings([pages[1]])).toEqual(['Fair-Play-Tabelle']);
    expect(pages[1].texts.find(t => t.str === 'Fair-Play-Tabelle')!.y).toBeLessThan(45);
    const texts = cellTexts(pages[1]).flat();
    for (const team of NIKO_TEAMS) { expect(texts).toContain(team.name); }
  });

  it('Gegenbeispiel: reicht der Rest, bleibt Fair-Play auf der Seite', async () => {
    const { pages } = await statisticsPdf(withScorers(4), 'de', { chapters: ['scorers', 'fairPlay'] });
    expect(pages).toHaveLength(1);
    expect(headings(pages)).toEqual(['Torschützenliste', 'Fair-Play-Tabelle']);
  });

  it.each([['de', 'Fair-Play-Tabelle', 'Fortsetzung', 'Punkte'], ['en', 'Fair play table', 'continued', 'Points']] as const)(
    '@DR-068 ein langes Kapitel läuft weiter, Tabellenkopf und „– %s“ auf jeder Folgeseite', async (locale, name, suffix, points) => {
      const teams = Array.from({ length: 80 }, (_, i) => ({ id: `t-${i}`, name: `Team ${String(i + 1).padStart(2, '0')}`, group: 'A' }));
      const { pages } = await statisticsPdf(hallencupTournament({ title: 'Hallencup Nord', teams, matches: gewertetesSpiel(teams) }), locale, { chapters: ['fairPlay'] });
      expect(pages.length).toBeGreaterThan(2);
      pages.forEach((page, i) => {
        expect(headings([page])).toEqual([i === 0 ? name : `${name} – ${suffix}`]);
        expect(cellTexts(page).some(r => r.includes(points)), `Kopf auf Seite ${i + 1}`).toBe(true);
      });
      const names = pages.flatMap(cellTexts).flat().filter(t => t.startsWith('Team '));
      expect(names.sort()).toEqual(teams.map(t => t.name));
    });
});
