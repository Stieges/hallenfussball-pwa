/**
 * Prüfstand „Klärung offen“ (@LZ-102): echter Abschluss-Dialog, echte Ansicht „Offene Punkte“, echte Tabellen, echte Texte und Tokens;
 * fest sind nur Turnier, Abschluss-Ablehnung und die gelesene Klärung (ohne Server). Die Adresse wechselt wie in der App:
 * `/management` = Dialog, `/schedule` = Verwaltung mit „Offene Punkte“, `/standings` = Tabellen. Adresse: `?sprache=en`.
 * Nur Testumgebung. Importiert nur, was es auch vor der Änderung gab, damit Vorher-Bilder dieselben Daten zeigen.
 */
import ReactDOM from 'react-dom/client';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import i18n from '../../../src/i18n';
import '@fontsource-variable/inter';
import '../../../src/styles/global.css';
import { ThemeProvider } from '../../../src/hooks/useTheme';
import { cssVars } from '../../../src/design-tokens';
import type { Tournament } from '../../../src/types/tournament';
import { calculateStandingsPerGroup } from '../../../src/utils/calculations';
import type { FinishTournamentApi } from '../../../src/hooks/useFinishTournament';
import { FinishTournamentDialog } from '../../../src/features/tournament-finish/components/FinishTournamentDialog';
import { OffenePunkteEinstiegAnzeige } from '../../../src/features/offene-punkte/OffenePunkteEinstieg';
import { TabellenTabMitAdresse } from '../../../src/features/tournament-management/TabellenTabMitAdresse';
import { GroupCompletionContext } from '../../../src/features/tournament-management/group-completion/groupCompletionContext';
import { createMockMatch, createMockTeam, createMockTournament } from '../../../src/test/factories';
import { testUuid } from '../../../src/test/testIds';
import { teamSlot } from '../../../src/core/models/matchSlot';

void i18n.changeLanguage(new URLSearchParams(window.location.search).get('sprache') === 'en' ? 'en' : 'de');

const namen = ['FC Nord', 'SV Süd', 'TSV West', 'SG Mitte', 'DJK Berg', 'SC Ost'];
const teams = namen.map((name, i) => createMockTeam({ id: testUuid(31 + i), name, group: i < 3 ? 'A' : 'B' }));
const paarungen = [[0, 1], [3, 4], [1, 2], [4, 5], [2, 0], [5, 3]];
const matches = paarungen.map(([a, b], i) => createMockMatch({
  id: testUuid(301 + i), matchNumber: i + 1, group: i % 2 === 0 ? 'A' : 'B', matchStatus: 'finished', scoreA: (i % 3) + 1, scoreB: i % 2,
  slotA: teamSlot(teams[a].id), slotB: teamSlot(teams[b].id),
}));
const turnier: Tournament = { ...createMockTournament({ id: 'klaerung-cup', teams, matches, lifecycleStatus: 'fixed' }), status: 'published', title: 'Hallencup Nord' };

const klaerung = { id: 9, kind: 'complete_group', conflictCode: 'STALE_VERSION', groupId: 'B', createdAt: '2026-12-30T11:32:00' };
const nichts = () => undefined;
const fertig = () => Promise.resolve();
const liste = { enabled: true, online: true, standVom: null, refresh: fertig, verwerfe: nichts };
const state = {
  enabled: true,
  klaeren: { enabled: true, reviews: [], refresh: fertig },
  folgen: { ...liste, alle: [], offen: [], erledigt: [] },
  konflikte: { ...liste, alle: [klaerung] },
  zahlen: { klaeren: 0, folgen: 0, konflikte: 1, hinweise: 0, festlegen: 0, sperrend: 1, gesamt: 1 },
  neueHinweise: 0,
};
const finish: FinishTournamentApi = {
  state: { phase: 'rejected', reason: { code: 'OPEN_ITEMS', items: [{ kind: 'clarification_open', clarificationId: 9, groupId: 'B' }] } },
  start: fertig, confirm: fertig, retry: fertig, reset: nichts,
};
// wie in der App trägt jede Gruppe ihre Zustandsmarke (`group-state-<Gruppe>`), das Ziel von „Zur Tabelle“; ohne Server
const gruppen = {
  canManage: true, online: true, tournament: turnier, flow: { step: 'idle' as const }, proposals: [], staleGroups: [],
  begin: nichts, beginReopen: nichts, setReopenReason: nichts, confirmReopen: nichts, acceptDraft: nichts, dismissTie: nichts, confirm: nichts, close: nichts,
};
const seite = { padding: cssVars.spacing.md, display: 'grid', gap: cssVars.spacing.md, justifyItems: 'start' } as const;

// eslint-disable-next-line react-refresh/only-export-components -- Prüfstand, kein Teil der App
function Abschluss() {
  const navigate = useNavigate();
  return (
    <>
      <div style={seite}><h2 style={{ margin: 0 }}>Verwaltung</h2></div>
      <FinishTournamentDialog
        isOpen tournament={turnier} finish={finish} onClose={nichts} onJump={(ziel) => { void navigate(ziel); }} onReloadState={fertig}
        {...{ klaerungen: [klaerung] }}
      />
    </>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <ThemeProvider>
    <div style={{ background: cssVars.colors.background, minHeight: '100vh', color: cssVars.colors.textPrimary }}>
      <MemoryRouter initialEntries={[`/tournament/${turnier.id}/management`]}>
        <Routes>
          <Route path="/tournament/:id/management" element={<Abschluss />} />
          <Route path="/tournament/:id/schedule" element={<div style={seite}><h2 style={{ margin: 0 }}>Spielplan</h2><OffenePunkteEinstiegAnzeige tournament={turnier} state={state} /></div>} />
          <Route path="/tournament/:id/standings" element={
            <GroupCompletionContext.Provider value={gruppen}>
              <TabellenTabMitAdresse tournament={turnier} schedule={{ teams } as never} currentStandings={calculateStandingsPerGroup(turnier)} />
            </GroupCompletionContext.Provider>
          } />
        </Routes>
      </MemoryRouter>
    </div>
  </ThemeProvider>,
);
