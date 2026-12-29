/**
 * Prüfstand R3-5 (Regel T2-UI): der Endstand-Block der App (`FinalStandingsView`, Plätze mit Herkunft, Sieger, Torschützen, Kennzeichen
 * „vorläufig“) – ECHTE Komponenten, echte Design-Tokens, echte i18n, Hell/Dunkel über den echten ThemeProvider; ersetzt ist nur das
 * Lesen der gespeicherten Zeile (feste Werte), weil Konto, Server und ein abgeschlossenes Turnier offline fehlen. Nur Testumgebung,
 * nicht Teil des Builds. Beispiel wie die Mockups Runde 2 (Nikolaus-Turnier, 6 Teams). Adresse: `?szene=<id>` (`&sprache=en`);
 * ids: festgelegt (Finale festgelegt, Platz 3 geteilt, @ET-070/@ET-071), klar, ps, vor, vornetz (vorläufig, Torschützen evtl. unvollständig), lang, ko, ohnenr (nur Tore ohne Nummer), laden, nichtlesbar, fehlt, leer (Zustände ohne Liste).
 */
import ReactDOM from 'react-dom/client';
import i18n from '../../../src/i18n';
import '@fontsource-variable/inter';
import '../../../src/styles/global.css';
import { ThemeProvider } from '../../../src/hooks/useTheme';
import { BrowserRouter } from 'react-router-dom';
import { TableSortProvider } from '../../../src/hooks/TableSortProvider';
import { cssVars } from '../../../src/design-tokens';
import type { Tournament } from '../../../src/types/tournament';
import type { FinalStandingRow, ScorerRow } from '../../../src/core/standings/finalStandings';
import { computeFinalStandings } from '../../../src/core/standings/finalStandings';
import { decisionBasis } from '../../../src/core/standings/decisions';
import { tableInput } from '../../../src/core/standings/tournamentTable';
import { gleichstandUmPlatz1, nikolausFertig } from '../../../src/core/services/__tests__/finishKit';
import { NK } from '../../../src/core/standings/__tests__/groupCompletionKit';
import { completeGroup } from '../../../src/core/standings/finalStandings/__tests__/finalStandingsKit';
import { FinalStandingsStatus, type FinalStandingsStatusKind } from '../../../src/features/tournament-finish/components/FinalStandingsStatus';
import { FinalStandingsView } from '../../../src/features/tournament-finish/components/FinalStandingsView';

const query = new URLSearchParams(window.location.search);
const szene = query.get('szene') ?? 'klar';
void i18n.changeLanguage(query.get('sprache') === 'en' ? 'en' : 'de');

const NAMEN: Record<string, string> = {
  [NK.kammer]: 'FC Nord', [NK.waging1]: 'SV Süd', [NK.otting]: 'TSV West', [NK.petting]: 'SG Mitte', [NK.fridolfing]: 'SC Ost', [NK.waging2]: 'FC Berg',
};
const LANG: Record<string, string> = {
  [NK.kammer]: 'Sportgemeinschaft Rot-Weiß Musterstadt Nord 1904 I',
  [NK.waging1]: 'Spielvereinigung Grün-Gelb Kleinstadt-Neudorf 1921',
};
const lang = szene === 'lang';
const shootout = szene === 'ps' || szene === 'lang';
// Strafstoßschießen um Platz 1 gibt es nur bei echtem Gleichstand (Review #397 m-7): eigenes Turnier mit Kammer = Waging 1
const basis = shootout ? { ...gleichstandUmPlatz1(false), status: 'published' as const, lifecycleStatus: 'fixed' as const } : await nikolausFertig();
const turnier: Tournament = {
  ...basis,
  teams: basis.teams.map((team) => ({ ...team, name: (lang ? LANG[team.id] : undefined) ?? NAMEN[team.id] ?? team.name })),
};
const anzeige: Tournament = shootout ? completeGroup({
  ...turnier,
  standingDecisions: [...(turnier.standingDecisions ?? []), {
    id: 'ps1', groupId: '', teamIds: [NK.kammer, NK.waging1].sort(), order: [NK.kammer, NK.waging1], kind: 'shootout', shootout: { winner: 4, loser: 3 },
    basis: decisionBasis(tableInput(turnier.teams, turnier.matches, turnier, ''), [NK.kammer, NK.waging1]),
  }],
}) : turnier;

const name = (id: string): string => turnier.teams.find((team) => team.id === id)?.name ?? id;
const scorer = (rank: number, id: string, number: number, goals: number): ScorerRow => ({ kind: 'player', rank, teamId: id as never, teamName: name(id), number, goals });
const ohneNummer: ScorerRow[] = [
  { kind: 'noNumber', rank: null, teamId: NK.kammer as never, teamName: name(NK.kammer), goals: 3 },
  { kind: 'ownGoals', rank: null, teamId: NK.otting as never, teamName: name(NK.otting), goals: 1 },
];
const scorers: ScorerRow[] = [
  scorer(1, NK.kammer, 9, 5), scorer(2, NK.waging1, 7, 4), scorer(3, NK.kammer, 10, 3), scorer(3, NK.waging1, 4, 3), scorer(3, NK.otting, 11, 3),
  scorer(6, NK.petting, 2, 2), { kind: 'noNumber', rank: null, teamId: NK.kammer as never, teamName: name(NK.kammer), goals: 2 },
];

const ranking: FinalStandingRow[] = szene === 'ko' || szene === 'festgelegt'
  ? [
    { place: 1, teamId: NK.kammer as never, teamName: name(NK.kammer), origin: { kind: 'placementGame', finalType: 'final', role: 'winner' } },
    { place: 2, teamId: NK.waging1 as never, teamName: name(NK.waging1), origin: { kind: 'placementGame', finalType: 'final', role: 'loser' } },
    { place: 3, teamId: NK.otting as never, teamName: name(NK.otting), origin: { kind: 'placementGame', finalType: 'thirdPlace', role: 'winner' } },
    { place: 4, teamId: NK.petting as never, teamName: name(NK.petting), origin: { kind: 'placementGame', finalType: 'thirdPlace', role: 'loser' } },
    { place: 5, teamId: NK.fridolfing as never, teamName: name(NK.fridolfing), origin: { kind: 'groupPlace', group: 'A', place: 3 }, tableValues: { games: 3, goalsFor: 5, goalsAgainst: 4, goalDiff: 1, points: 4 } },
    { place: 5, teamId: NK.waging2 as never, teamName: name(NK.waging2), origin: { kind: 'groupPlace', group: 'B', place: 3 }, tableValues: { games: 3, goalsFor: 2, goalsAgainst: 5, goalDiff: -3, points: 3 } },
  ]
  : computeFinalStandings(anzeige).ranking;

// „festgelegt“: im Finale und im Spiel um Platz 3 fehlten beide Teams; Finale festgelegt, Platz 3 geteilt
const beide = (id: string, finalType: 'final' | 'thirdPlace', a: string, b: string, zusatz: object): Tournament['matches'][number] => ({
  id, round: 9, field: 1, isFinal: true, finalType, slotA: { kind: 'team', teamId: a as never }, slotB: { kind: 'team', teamId: b as never },
  matchStatus: 'finished', scoreA: 0, scoreB: 0, decidedBy: 'forfeit', forfeitAbsent: 'both', ...zusatz,
});
const festgelegt = szene === 'festgelegt';
const gewertet: Tournament = !festgelegt ? anzeige : {
  ...anzeige,
  matches: [...anzeige.matches,
    beide('endspiel', 'final', NK.kammer, NK.waging1, { advanceTeamId: NK.kammer }),
    beide('platz3', 'thirdPlace', NK.otting, NK.petting, { advanceShared: true })],
};
const gezeigterEndstand: FinalStandingRow[] = festgelegt
  ? ranking.map((row) => (row.teamId === (NK.petting as never) ? { ...row, place: 3 } : row))
  : ranking;

const ZUSTAENDE: Record<string, FinalStandingsStatusKind> = { laden: 'loading', nichtlesbar: 'unavailable', fehlt: 'missing', leer: 'empty' };
const zustand = ZUSTAENDE[szene];
const vorlaeufig = szene === 'vor' || szene === 'vornetz';
const gezeigteTore = vorlaeufig ? scorers.slice(0, 3) : szene === 'ohnenr' ? ohneNummer : scorers;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <BrowserRouter><TableSortProvider><ThemeProvider>
    <div style={{ background: cssVars.colors.background, minHeight: '100vh', color: cssVars.colors.textPrimary }}>
      <div style={{ padding: cssVars.spacing.md, maxWidth: '720px', margin: '0 auto', display: 'grid', gap: cssVars.spacing.md }}>
        <h2 style={{ margin: 0 }}>Nikolaus-Turnier 2026</h2>
        {zustand !== undefined ? <FinalStandingsStatus kind={zustand} onRetry={() => undefined} /> : (
          <FinalStandingsView
            tournament={gewertet} ranking={gezeigterEndstand} scorers={gezeigteTore}
            provisional={vorlaeufig} scorersIncomplete={szene === 'vornetz'} finishedAt={vorlaeufig ? undefined : '2026-11-28T13:10:00+01:00'}
          />
        )}
      </div>
    </div>
  </ThemeProvider></TableSortProvider></BrowserRouter>,
);
