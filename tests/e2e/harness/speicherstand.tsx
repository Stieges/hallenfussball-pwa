/**
 * Prüfstand „Speicherstand im Kopf“ (@FU-126, @FU-157, @FU-158): echte Turnierverwaltung, echtes `OfflineRepository` mit
 * echter Warteschlange und echten Texten; nachgebaut ist nur der Server (Versionsstand im Speicher). Nur Testumgebung.
 * Adresse: `?reiter=settings|schedule|tabellen|monitor|teams`, `?fall=ok|konflikt|anmeldung|konto-los|gemischt|server-stand`, `?name=lang`.
 * Die Warteschlange läuft ohne Kontoangabe: die Konto-Wache vor dem Senden bräuchte eine echte Anmeldung.
 * Importiert nur, was es auch vor der Änderung gab, damit Vorher-Bilder dieselben Daten zeigen.
 */
import type { ContextType } from 'react';
import ReactDOM from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../../../src/i18n';
import '@fontsource-variable/inter';
import '../../../src/styles/global.css';
import { ThemeProvider } from '../../../src/hooks/useTheme';
import { AuthContext } from '../../../src/features/auth/context/authContextInstance';
import type { AuthContextValue } from '../../../src/features/auth/context/authContextValue';
import { ToastProvider } from '../../../src/components/ui/Toast';
import { RepositoryContext } from '../../../src/core/contexts/RepositoryContext';
import { OfflineRepository } from '../../../src/core/repositories/OfflineRepository';
import { LocalStorageRepository } from '../../../src/core/repositories/LocalStorageRepository';
import { LocalStorageLiveMatchRepository } from '../../../src/core/repositories/LocalStorageLiveMatchRepository';
import type { SupabaseRepository } from '../../../src/core/repositories/SupabaseRepository';
import { AuthenticationError, OptimisticLockError } from '../../../src/core/errors';
import { TournamentManagementScreen } from '../../../src/screens/TournamentManagementScreen';
import { createMockMatch, createMockTeam, createMockTournament } from '../../../src/test/factories';
import { testUuid } from '../../../src/test/testIds';
import { teamSlot } from '../../../src/core/models/matchSlot';
import type { Tournament } from '../../../src/types/tournament';

const query = new URLSearchParams(window.location.search);
const fall = query.get('fall') ?? 'ok';
const reiter = query.get('reiter') ?? 'settings';
void i18n.changeLanguage(query.get('sprache') === 'en' ? 'en' : 'de');

const ID = 'speicher-cup';
const namen = ['FC Nord', 'SV Süd', 'TSV West', 'SG Mitte'];
const teams = namen.map((name, i) => createMockTeam({ id: testUuid(31 + i), name, group: 'A' }));
const matches = [[0, 1], [2, 3], [0, 2], [1, 3]].map(([a, b], i) => createMockMatch({
  id: testUuid(301 + i), matchNumber: i + 1, round: i + 1, field: 1, slotA: teamSlot(teams[a].id), slotB: teamSlot(teams[b].id),
}));
const start = {
  ...createMockTournament({ id: ID, teams, matches, numberOfGroups: 1, numberOfFields: 1, lifecycleStatus: 'fixed' }),
  status: 'published', date: '2027-02-06', startDate: '2027-02-06', startTime: '09:00', ageClass: 'E-Jugend',
  title: query.get('name') === 'lang' ? 'Internationales Nachwuchs-Hallenfußballturnier um den Wanderpokal der Gemeinde' : 'Live-Cup',
  location: { name: 'Sporthalle Nord' }, sportId: 'football-indoor', version: 1, serverVersion: 1,
  createdAt: '2027-01-01T08:00:00.000Z', updatedAt: '2027-01-01T08:00:00.000Z',
} as Tournament;

/** Der nachgebaute Server: ein Stand mit Version; `fall` legt fest, wie er auf das Speichern antwortet. */
let server: Tournament = structuredClone(start);
let abgelehnt = false;
const schreiben: Record<string, (...args: never[]) => Promise<unknown>> = {
  get: () => Promise.resolve(structuredClone(server)),
  getWithMatchRevisions: () => fall === 'server-stand' && abgelehnt
    ? new Promise<never>(() => undefined) // der Server-Stand nach „Verwerfen“ kommt nicht an
    : Promise.resolve({ tournament: structuredClone(server), matchRevisions: new Map<string, number>() }),
  save: async (t: Tournament) => {
    await Promise.resolve();
    if (fall === 'konflikt' || fall === 'gemischt' || fall === 'server-stand') {
      abgelehnt = true;
      server = { ...server, location: { name: 'Marias Halle' }, version: 2, serverVersion: 2 };
      throw new OptimisticLockError('save_tournament: conflict');
    }
    if (fall === 'anmeldung') { throw new AuthenticationError('Sitzung beendet'); }
    const version = (server.version ?? 1) + 1;
    server = { ...structuredClone(t), version, serverVersion: version };
    return version;
  },
};
const cloud = new Proxy(schreiben, {
  get: (ziel, name: string) => ziel[name] ?? (() => Promise.resolve(name.startsWith('list') ? [] : null)),
}) as unknown as SupabaseRepository;

const lokal = new LocalStorageRepository();

/**
 * Angemeldet als Olli bzw. (`fall=konto-los`) Gast; ohne Server, deshalb fest statt über `AuthProvider`. Ohne Server gibt es
 * keine Mitgliedschaft: nur für die Rollen-Frage gilt Olli als lokaler Nutzer (= Eigentümer), die Kopfzeile zeigt ihn angemeldet.
 */
const fuerDieRolle = (): boolean => (new Error().stack ?? '').includes('useEffectiveTournamentRole');
const anmeldung = (fall === 'konto-los'
  ? { user: null, isAuthenticated: false, isGuest: true, isLoading: false, connectionState: 'connected' }
  : {
    user: { id: 'olli', name: 'Olli Berg', email: 'olli@example.org', globalRole: 'user' },
    get isAuthenticated() { return !fuerDieRolle(); }, isGuest: false, isLoading: false, connectionState: 'connected',
  }
) as unknown as AuthContextValue;

async function zeigen(): Promise<void> {
  window.localStorage.clear();
  await lokal.save(start);
  const konto = fall !== 'konto-los';
  const repositories = {
    tournamentRepository: konto ? new OfflineRepository(lokal, cloud) : lokal,
    liveMatchRepository: new LocalStorageLiveMatchRepository(),
    isRealtimeEnabled: false, supabaseLiveMatchRepo: null, publicLiveMatchRepo: null,
  } as unknown as ContextType<typeof RepositoryContext>;
  const nichts = () => undefined;
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <MemoryRouter initialEntries={[`/tournament/${ID}/${reiter}`]}>
      <AuthContext.Provider value={anmeldung}><ThemeProvider><ToastProvider><RepositoryContext.Provider value={repositories}>
        <TournamentManagementScreen tournamentId={ID} onBack={nichts} onNavigateToLogin={nichts} onNavigateToRegister={nichts} onNavigateToProfile={nichts} />
      </RepositoryContext.Provider></ToastProvider></ThemeProvider></AuthContext.Provider>
    </MemoryRouter>,
  );
}
void zeigen();
