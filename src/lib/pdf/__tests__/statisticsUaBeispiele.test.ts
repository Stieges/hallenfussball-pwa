/**
 * Prüfdateien des Statistik-Berichts für veraPDF und Bild-OK (@DR-063, @DR-064, @DR-069). Schreibt nur, wenn `PDF_UA_OUT`
 * gesetzt ist: `PDF_UA_OUT=<Ordner> PDF_SURFACE=pdfkit npx vitest run src/lib/pdf/__tests__/statisticsUaBeispiele.test.ts`.
 * Die Datei `gegenbeispiel-…` entsteht immer ohne Tags (jsPDF) und muss bei veraPDF durchfallen.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { gewertetesSpiel } from './statisticsFixture';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NIKO_PLACEMENT, nikoEvent, nikolausturnier, nikoMatches } from '../../../core/statistics/__tests__/nikolausturnier';
import { STATISTICS_CHAPTERS, type StatisticsChapter } from '../../../core/statistics/chapters';
import type { Match, Tournament } from '../../../types/tournament';
import { matchSideTeamId } from '../../../core/models/matchSlot';
import { buildStatisticsPdf } from '../statisticsPdf';
import type { PdfLocale } from '../translations';
import { hallencupTournament } from './pdfFixture';
import { translatorFor } from './pdfText';

const OUT = process.env['PDF_UA_OUT'];

/** Nikolausturnier, bei dem jedes Tor einen Schützen hat, damit die Torschützenliste lebensnah lang ist. */
function reich(overrides: Partial<Tournament> = {}): Tournament {
  const numbers = [9, 7, 10, 4, 11, 6];
  const matches: Match[] = nikoMatches().map((match, m) => {
    if (m < 2) {
      return match;
    }
    const goals = (['A', 'B'] as const).flatMap(side => Array.from(
      { length: side === 'A' ? match.scoreA ?? 0 : match.scoreB ?? 0 },
      (_, i) => nikoEvent('GOAL', { teamId: matchSideTeamId(match, side), playerNumber: numbers[(m + i) % numbers.length] }),
    ));
    return { ...match, events: goals };
  });
  return nikolausturnier({ matches, ...overrides });
}

const lang = (): Tournament => {
  const teams = Array.from({ length: 60 }, (_, i) => ({ id: `t-${i}`, name: `Team ${String(i + 1).padStart(2, '0')}`, group: 'A' }));
  return hallencupTournament({ title: 'Hallencup Nord', teams, matches: gewertetesSpiel(teams) });
};

const ALL: readonly StatisticsChapter[] = STATISTICS_CHAPTERS;

const FILES: Array<[string, PdfLocale, () => Tournament, readonly StatisticsChapter[] | undefined]> = [
  ['statistik-de', 'de', () => reich(), undefined],
  ['statistik-en', 'en', () => reich(), undefined],
  ['statistik-alle-de', 'de', () => reich(), ALL],
  ['statistik-alle-en', 'en', () => reich(), ALL],
  ['statistik-kind-de', 'de', () => reich({ hideScoresForPublic: true }), ALL.filter(c => c !== 'scorers')],
  ['statistik-lang-de', 'de', lang, ['fairPlay']],
];

async function write(name: string, locale: PdfLocale, tournament: Tournament, chapters?: readonly StatisticsChapter[]): Promise<void> {
  const built = await buildStatisticsPdf(tournament, undefined, {
    locale, translate: translatorFor(locale), placement: NIKO_PLACEMENT, ...(chapters === undefined ? {} : { chapters }),
  });
  expect(built).not.toBeNull();
  mkdirSync(OUT!, { recursive: true });
  writeFileSync(join(OUT!, `${name}.pdf`), built!.bytes);
}

describe.skipIf(OUT === undefined || OUT === '')('@DR-063 Prüfdateien des Statistik-Berichts', () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it.each(FILES)('@DR-063 schreibt %s', async (name, locale, tournament, chapters) => {
    await write(name, locale, tournament(), chapters);
  });

  it('schreibt das Gegenbeispiel ohne Tags', async () => {
    vi.stubEnv('PDF_SURFACE', 'jspdf');
    await write('gegenbeispiel-ohne-tags', 'de', reich(), ALL);
  });
});
