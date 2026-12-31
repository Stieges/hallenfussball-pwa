/**
 * Kapitel des Statistik-Berichts (@DR-066): je Kapitel Überschrift und Inhalt (Tabelle oder Kacheln). Ein leeres Kapitel
 * gibt es nicht (@DR-067: ohne Überschrift, ohne „keine Daten“). Rein, ohne PDF-Bibliothek.
 */
import type { StatisticsChapter } from '../../core/statistics/chapters';
import { records, shootouts, tournamentNumbers, type RecordMatch } from '../../core/statistics/figures';
import { cleanSheets, fairPlayHasContent, fairPlayRanking, placementRows, type PlacementRow } from '../../core/statistics/rankings';
import type { ScorerRow } from '../../core/standings/finalStandings/types';
import type { FairPlayProfile } from '../../core/stats/fairPlayProfiles';
import { printStatistics } from '../../design-tokens/print-statistics';
import type { Tournament } from '../../types/tournament';
import type { EngineEventsById } from '../../utils/calculations';
import type { StatTable } from './render/statisticsTables';
import type { StatTile } from './render/statisticsTiles';
import { scorerCells, scorerRows } from './statisticsScorers';
import type { StatisticsTexts } from './statisticsTexts';
import type { PdfLocale, PdfTranslator } from './translations';

export type ChapterBody = { kind: 'tiles'; tiles: StatTile[] } | { kind: 'table'; table: StatTable; intro?: string };

export interface ChapterBlock {
  heading: string;
  continuedHeading: string;
  body: ChapterBody;
}

export interface ChapterContext {
  tournament: Tournament;
  events: EngineEventsById | undefined;
  placement: ReadonlyArray<PlacementRow>;
  /** Gespeicherte Torschützenliste eines abgeschlossenen Turniers (@ET-045). */
  scorers?: ReadonlyArray<ScorerRow>;
  texts: StatisticsTexts;
  translate: PdfTranslator;
  locale: PdfLocale;
  fairPlayProfile: FairPlayProfile;
}

export function chapterHasContent(
  chapter: StatisticsChapter, tournament: Tournament, events?: EngineEventsById, placement: ReadonlyArray<PlacementRow> = [],
  scorers?: ReadonlyArray<ScorerRow>,
): boolean {
  switch (chapter) {
    case 'numbers': return tournamentNumbers(tournament, events).matches > 0;
    case 'placement': return placement.length > 0;
    case 'scorers': return scorerRows(tournament, events, scorers).length > 0;
    case 'fairPlay': return fairPlayHasContent(tournament, events);
    case 'records': { const r = records(tournament); return r.biggestWin.length + r.mostGoals.length > 0; }
    case 'cleanSheets': return cleanSheets(tournament).length > 0;
    case 'shootouts': return shootouts(tournament).length > 0;
  }
}

const pairing = (m: { nameA: string; nameB: string }): string => `${m.nameA} – ${m.nameB}`;

function numbersBody({ tournament, events, texts, locale }: ChapterContext): ChapterBody {
  const n = tournamentNumbers(tournament, events);
  const perMatch = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n.goalsPerMatch ?? 0);
  return {
    kind: 'tiles',
    tiles: [
      { value: String(n.matches), label: texts.s('numbers.matches') },
      { value: String(n.goals), label: texts.s('numbers.goals') },
      { value: perMatch, label: texts.s('numbers.goalsPerMatch') },
      { value: String(n.cards), label: texts.s('numbers.cards') },
    ],
  };
}

const { rankWidth, scorerRankWidth, placeWidth, playerWidth, teamWidth, goalsWidth, recordWidth } = printStatistics;

function placementTable({ placement, texts }: ChapterContext): StatTable {
  return {
    columns: [{ label: texts.s('columns.place'), kind: 'rank', width: placeWidth }, { label: texts.s('columns.team'), kind: 'name' }],
    rows: placementRows(placement).map(p => [String(p.place), p.teamName]),
    twoColumn: true,
  };
}

const rankColumn = (texts: StatisticsTexts) => ({ label: texts.rankShort, kind: 'rank' as const, spoken: texts.s('a11y.rank'), width: rankWidth });

function scorerTable({ tournament, events, scorers, texts, translate }: ChapterContext): StatTable {
  return {
    columns: [
      { ...rankColumn(texts), width: scorerRankWidth }, { label: texts.s('columns.player'), kind: 'rank', width: playerWidth },
      { label: texts.s('columns.team'), kind: 'name' }, { label: texts.s('columns.goals'), kind: 'result', width: goalsWidth },
    ],
    rows: scorerCells(scorerRows(tournament, events, scorers), translate),
    twoColumn: true,
    mayStartMidPage: true,
  };
}

/** Kürzel und Punktwerte des Profils, mit denen auch gerechnet wird (@DR-071). */
const fairPlayLegend = (texts: StatisticsTexts, profile: FairPlayProfile): string[] => [
  texts.s('legend.fairPlay'),
  texts.s('legend.fairPlayPoints', {
    yellow: profile.yellow, yellowRed: profile.yellowRed, time: profile.timePenalty, red: profile.red,
  }),
];

function fairPlayTable({ tournament, events, texts, fairPlayProfile }: ChapterContext): StatTable {
  return {
    columns: [
      rankColumn(texts),
      { label: texts.s('columns.team'), kind: 'name', width: teamWidth },
      { label: texts.s('columns.yellow'), kind: 'number' },
      { label: texts.s('columns.yellowRed'), kind: 'number', spoken: texts.s('a11y.yellowRed') },
      { label: texts.s('columns.time'), kind: 'number', spoken: texts.s('a11y.time') },
      { label: texts.s('columns.red'), kind: 'number' },
      { label: texts.s('columns.points'), kind: 'result' },
    ],
    rows: fairPlayRanking(tournament, events, fairPlayProfile).map(f => [
      String(f.rank), f.teamName, String(f.yellowCards), String(f.yellowRedCards), String(f.timePenalties), String(f.redCards), String(f.points),
    ]),
    legend: fairPlayLegend(texts, fairPlayProfile),
  };
}

function recordsTable({ tournament, texts }: ChapterContext): StatTable {
  const { biggestWin, mostGoals } = records(tournament);
  const rows = (label: string, matches: RecordMatch[]): string[][] => matches.map(m => [label, pairing(m), `${m.goalsA}:${m.goalsB}`]);
  return {
    columns: [
      { label: texts.s('columns.record'), kind: 'text', width: recordWidth }, { label: texts.s('columns.match'), kind: 'name', width: teamWidth },
      { label: texts.s('columns.result'), kind: 'result' },
    ],
    rows: [...rows(texts.s('record.biggestWin'), biggestWin), ...rows(texts.s('record.mostGoals'), mostGoals)],
  };
}

function cleanSheetTable({ tournament, texts }: ChapterContext): StatTable {
  return {
    columns: [rankColumn(texts), { label: texts.s('columns.team'), kind: 'name', width: teamWidth }, { label: texts.s('columns.games'), kind: 'result' }],
    rows: cleanSheets(tournament).map(r => [String(r.rank), r.teamName, String(r.value)]),
    legend: [texts.s('legend.cleanSheets')],
    twoColumn: true,
  };
}

function shootoutBody({ tournament, texts }: ChapterContext): ChapterBody {
  const rows = shootouts(tournament);
  return {
    kind: 'table',
    intro: texts.s('shootoutCount', { count: rows.length }),
    table: {
      columns: [{ label: texts.s('columns.match'), kind: 'name', width: teamWidth }, { label: texts.s('columns.result'), kind: 'result' }],
      rows: rows.map(r => [pairing(r), `${r.a}:${r.b}`]),
    },
  };
}

const TABLES: Record<Exclude<StatisticsChapter, 'numbers' | 'shootouts'>, (ctx: ChapterContext) => StatTable> = {
  placement: placementTable,
  scorers: scorerTable,
  fairPlay: fairPlayTable,
  records: recordsTable,
  cleanSheets: cleanSheetTable,
};

/** Überschrift und Inhalt des Kapitels, `null`, wenn es nichts zu zeigen gibt. */
export function buildChapter(chapter: StatisticsChapter, ctx: ChapterContext): ChapterBlock | null {
  if (!chapterHasContent(chapter, ctx.tournament, ctx.events, ctx.placement, ctx.scorers)) {
    return null;
  }
  const heading = ctx.texts.heading(chapter);
  const body: ChapterBody = chapter === 'numbers' ? numbersBody(ctx)
    : chapter === 'shootouts' ? shootoutBody(ctx)
      : { kind: 'table', table: TABLES[chapter](ctx) };
  return { heading, continuedHeading: ctx.texts.continued(heading), body };
}
