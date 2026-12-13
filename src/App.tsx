import { useState, useEffect, Suspense, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from 'i18next';
import { useNavigate, useLocation } from 'react-router-dom';
import { ScrollToTop } from './components/ScrollToTop';
import { useTournaments } from './hooks/useTournaments';
import { Tournament } from './types/tournament';
import { useCopyTournament } from './hooks/useCopyTournament';
import { cssVars } from './design-tokens';
import { useToast } from './components/ui/Toast';
import { CopyTournamentDialog } from './components/dialogs/CopyTournamentDialog';
import { ConfirmDialog, useConfirmDialog } from './components/ui/ConfirmDialog';
import { useSyncOnReconnect } from './hooks/useSyncOnReconnect';
import { useAuthTimeoutToast } from './hooks/useAuthTimeoutToast';
import { useSwAutoReload } from './hooks/useSwAutoReload';
import { useMatchProtectionNotices } from './hooks/useMatchProtectionNotices';
import { useGuestTournamentNotices } from './hooks/useGuestTournamentNotices';
import { useRouteMatch } from './hooks/useRouteMatch';
import { useBackOrHome } from './hooks/useBackOrHome';
import { istVorbereitenAdresse, matchRoute } from './core/routing';
import { AuthProvider } from './features/auth/context/AuthContext';
import { useAuth } from './features/auth/hooks/useAuth';
import { ThemeProvider } from './hooks/useTheme';
import {
  GuestBanner,
  LoginRoute,
  RegisterScreen,
  UserProfileScreen,
  AuthCallback,
  AuthConfirmPage,
  SetPasswordScreen,
  AuthGuard,
} from './features/auth/components';
import { AppFooter } from './components/layout/AppFooter';
import { useRahmenWurzelStil } from './components/live-cockpit/frame/cockpitFrame';
import { captureFeatureError } from './lib/sentry';
import { useDashboardActions } from './hooks/useDashboardActions';
import { AppChrome, SwUpdateNoticeSlot } from './components/AppChrome';
import { lazyWithRetry } from './lib/lazyWithRetry';
import { isTournamentClosed } from './core/services/lifecycle';
import { ClosedTournamentEditNotice } from './screens/ClosedTournamentEditNotice';
import { WizardOpeningNotice, WizardOfflineHint } from './screens/WizardOpeningNotice';
import { useWizardTournament } from './hooks/useWizardTournament';
import { HelperStartGate } from './features/helpers/components/HelperStartGate'; // A-17c: Wiedereinstieg @HE-096

// Prüfseite „Gestaltung“ (Tailwind-Paket Schritt 3): gibt es nur im Entwicklungs-Build; im Produktions-Bau entfällt der Import samt Block
const GestaltungPruefseite = import.meta.env.DEV
  ? lazyWithRetry(
    () => import('./dev/gestaltung/GestaltungPruefseite').then(m => ({ default: m.GestaltungPruefseite })),
    'GestaltungPruefseite'
  )
  : null;

// Lazy load screens for better initial load performance
const DashboardScreen = lazyWithRetry(
  () => import('./screens/DashboardScreen').then(m => ({ default: m.DashboardScreen })),
  'DashboardScreen'
);
const TournamentCreationScreen = lazyWithRetry(
  () => import('./screens/TournamentCreationScreen').then(m => ({ default: m.TournamentCreationScreen })),
  'TournamentCreationScreen'
);
const TournamentManagementScreen = lazyWithRetry(
  () => import('./screens/GuardedTournamentManagementScreen').then(m => ({ default: m.GuardedTournamentManagementScreen })),
  'TournamentManagementScreen'
);
// Arbeitsplatz (erste sichtbare Scheibe, nur ansehen): Seite „Turniertag“ (Route in `routeRegistry.ts`), Plan 2026-12-05
const ArbeitsplatzScreen = lazyWithRetry(() => import('./screens/ArbeitsplatzScreen').then(m => ({ default: m.ArbeitsplatzScreen })), 'ArbeitsplatzScreen');
// Vorbereiten V1: Seite „Was fehlt noch“ (Route hinter dem Schalter `VORBEREITEN_ROUTE_AN` in `routeRegistry.ts`)
const WasFehltNochScreen = lazyWithRetry(() => import('./screens/WasFehltNochScreen').then(m => ({ default: m.WasFehltNochScreen })), 'WasFehltNochScreen');
const LiveViewScreen = lazyWithRetry(
  () => import('./screens/LiveViewScreen').then(m => ({ default: m.LiveViewScreen })),
  'LiveViewScreen'
);
// A-17c: Auswahl bei mehreren Helfer-Zugängen (/helfer, @HE-099)
const HelperChooserScreen = lazyWithRetry(
  () => import('./features/helpers/components/HelperTournamentChooser').then(m => ({ default: m.HelperTournamentChooser })),
  'HelperChooserScreen'
);
// A-17b: Beitritt per Helfer-QR-Code (/join/:code) und Hinweis für alte Einladungslinks (/invite)
const JoinScreen = lazyWithRetry(
  () => import('./screens/JoinScreen').then(m => ({ default: m.JoinScreen })),
  'JoinScreen'
);
const LegacyInviteScreen = lazyWithRetry(
  () => import('./screens/JoinScreen').then(m => ({ default: m.LegacyInviteScreen })),
  'LegacyInviteScreen'
);
const ImpressumScreen = lazyWithRetry(
  () => import('./screens/ImpressumScreen').then(m => ({ default: m.ImpressumScreen })),
  'ImpressumScreen'
);
const DatenschutzScreen = lazyWithRetry(
  () => import('./screens/DatenschutzScreen').then(m => ({ default: m.DatenschutzScreen })),
  'DatenschutzScreen'
);
const SettingsScreen = lazyWithRetry(
  () => import('./screens/SettingsScreen').then(m => ({ default: m.SettingsScreen })),
  'SettingsScreen'
);

// MON-KONF-01: Monitor Display für TVs/Beamer
const MonitorDisplayPage = lazyWithRetry(
  () => import('./features/monitor-display').then(m => ({ default: m.MonitorDisplayPage })),
  'MonitorDisplayPage'
);

// Tournament Admin Center
const TournamentAdminCenter = lazyWithRetry(
  () => import('./features/tournament-admin').then(m => ({ default: m.TournamentAdminCenter })),
  'TournamentAdminCenter'
);

// Loading fallback component
const ScreenLoader = () => {
  const { t } = useTranslation('common');
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        minHeight: 'var(--min-h-screen)',
        background: cssVars.colors.background,
        color: cssVars.colors.textPrimary,
      }}
    >
      <div style={{ textAlign: 'center' }}>
        <div
          style={{
            width: 40,
            height: 40,
            border: `3px solid ${cssVars.colors.border}`,
            borderTopColor: cssVars.colors.primary,
            borderRadius: '50%',
            animation: 'spin 1s linear infinite',
            margin: '0 auto 16px',
          }}
        />
        <div>{t('loading.generic')}</div>
        <style>{`
          @keyframes spin {
            to { transform: rotate(360deg); }
          }
        `}</style>
      </div>
    </div>
  );
};

type ScreenType = 'dashboard' | 'create' | 'view' | 'live' | 'login' | 'register' | 'profile' | 'settings' | 'invite' | 'join' | 'helper-chooser' | 'impressum' | 'datenschutz' | 'monitor-display' | 'auth-callback' | 'auth-confirm' | 'set-password' | 'gestaltung' | 'not-found';

function AppContent() {
  const { t } = useTranslation('common');
  const { t: tTournament } = useTranslation('tournament');
  const { showError } = useToast();
  const { isGuest, isAnonymous } = useAuth();
  const navigate = useNavigate();
  const backOrHome = useBackOrHome(); // Zurück bleibt in der App (@RE-005, @OB-090): Impressum, Datenschutz, Registrieren, Profil, Einstellungen
  const location = useLocation();

  // QW-002: Show toast if auth initialization timed out
  useAuthTimeoutToast();

  // Sub-Spec 1 C1 + C3b-2d (G8): service worker with "new version available →
  // persistenter Hinweis; automatisch nur im Leerlauf neu laden" semantics so
  // users never linger on a stale precached bundle (root cause of the
  // 2026-05-24 login-bug).
  const { updateNow } = useSwAutoReload();

  // A6 (task-A6-review.md, I2/Ruling AN): toast when save() kept a protected match instead of
  // silently deleting it -- see core/services/matchProtectionNotices.ts for why this can't just
  // be a return value or thrown error.
  useMatchProtectionNotices();

  // C3b-2c (G7): einmaliger Hinweis für im Konto ausgeblendete Gast-Turniere
  useGuestTournamentNotices();

  // Central route match — replaces the individual pathname matchers (render blocks stay untouched).
  const route = useRouteMatch();
  const rahmenStil = useRahmenWurzelStil(); // Cockpit-Rahmen (@SL-140, K3)

  const isDashboardPath = route?.name === 'dashboard' || route?.name === 'archive' || route?.name === 'trash';

  // Check if current path is a legal page path
  const isLegalPath = route?.name === 'impressum' || route?.name === 'datenschutz';

  // Check if current path is an admin center path (e.g., /tournament/:id/admin or /tournament/:id/admin/:category)
  const isAdminPath = route?.name === 'admin';
  const adminTournamentId = route?.name === 'admin' ? route.params.tournamentId ?? null : null;
  const adminCategory = route?.name === 'admin' ? route.params.category : undefined;

  // Check if current path is a tournament path (e.g., /tournament/:id or /tournament/:id/:tab)
  // NOTE: the exclusion cascade that used to live here (former App.tsx:160,
  // `!location.pathname.includes('/new') && !location.pathname.endsWith('/edit') && !isAdminPath`)
  // is guaranteed by the registry through a mix of first-match-wins ordering
  // (wizardEdit/admin are matched before tournament, covering the '/edit' and
  // isAdminPath clauses for every path with 3+ segments) and an explicit guard
  // on the tournament RouteDef that reproduces the remaining '/new'-substring
  // and '/edit'-suffix clauses — the latter needed because the two-segment
  // /tournament/edit ends with '/edit' but doesn't match wizardEdit's
  // three-segment pattern, so ordering alone doesn't cover it. See
  // src/core/routing/routeRegistry.ts for the full guard and its rationale.
  const isTournamentPath = route?.name === 'tournament';
  const tournamentIdFromUrl = route?.name === 'tournament' ? route.params.tournamentId ?? null : null;
  // Arbeitsplatz: eigene Route, Zweig, Ladesperre und Fußzeile hängen allein an diesem Namen (4.7 des Plans)
  const arbeitsplatzTournamentId = route?.name === 'arbeitsplatz' ? route.params.tournamentId ?? null : null;

  // Check if current path is a public live view path (/live/:shareCode)
  const isPublicLivePath = route?.name === 'publicLive';

  // Check if current path is a monitor display path (/display/:tournamentId/:monitorId)
  const isMonitorDisplayPath = route?.name === 'monitorDisplay';
  // Both capture groups on the monitorDisplay RouteDef are mandatory (no
  // optional segment), so route.params.tournamentId/.monitorId are always
  // defined whenever route.name === 'monitorDisplay' — but RouteMatch.params
  // types every value as `string | undefined` (see routeRegistry.ts), so the
  // truthiness check below is what keeps this object's shape honestly
  // non-optional without a non-null assertion. It never actually falls
  // through to null for a real match; behavior is unchanged.
  const monitorDisplayParamsFromUrl = route?.name === 'monitorDisplay' && route.params.tournamentId && route.params.monitorId
    ? { tournamentId: route.params.tournamentId, monitorId: route.params.monitorId }
    : null;

  // Check if current path is a wizard path (/tournament/new or /tournament/:id/edit)
  const isNewWizardPath = route?.name === 'wizardNew';
  const isEditWizardPath = route?.name === 'wizardEdit';
  const isWizardPath = isNewWizardPath || isEditWizardPath;
  // @HE-113: eine Gerätesitzung ohne Konto (anonym) legt kein Turnier an -- die Adresse zum Anlegen führt auf die Startseite
  const blockNewWizard = isNewWizardPath && isAnonymous;
  useEffect(() => {
    if (blockNewWizard) { void navigate('/', { replace: true }); }
  }, [blockNewWizard, navigate]);
  const editingTournamentId = route?.name === 'wizardEdit' ? route.params.tournamentId ?? null : null;
  const {
    tournaments,
    loading,
    saveTournament,
    deleteTournament: _deleteTournament, // Legacy - use softDeleteTournament instead
    softDeleteTournament,
    restoreTournament,
    permanentDeleteTournament,
    emptyTrash,
  } = useTournaments();
  const copyTournament = useCopyTournament(saveTournament);
  // @W5-028: Name der Kopie vor dem Speichern bestätigen
  const [copySource, setCopySource] = useState<Tournament | null>(null);

  // ============================================================================
  // CONFIRM DIALOG HOOKS (must be called unconditionally before any returns)
  // ============================================================================

  // Soft Delete Confirmation (move to trash)
  const softDeleteDialog = useConfirmDialog({
    title: t('tournament.softDelete.title'),
    message: t('tournament.softDelete.message'),
    variant: 'warning',
    confirmText: t('tournament.softDelete.confirm'),
    cancelText: t('actions.cancel'),
  });

  // Permanent Delete Confirmation
  const permanentDeleteDialog = useConfirmDialog({
    title: t('tournament.permanentDelete.title'),
    message: t('tournament.permanentDelete.message'),
    variant: 'danger',
    confirmText: t('tournament.permanentDelete.confirm'),
    cancelText: t('actions.cancel'),
  });

  // ============================================================================
  // SOFT DELETE HANDLERS (with Confirm Dialogs)
  // ============================================================================

  const handleSoftDelete = useCallback(async (id: string, title: string) => {
    const confirmed = await softDeleteDialog.confirm({
      message: t('tournament.softDelete.messageWithTitle', { title }),
    });

    if (confirmed) {
      try {
        await softDeleteTournament(id);
      } catch (error) {
        if (error instanceof Error && error.message === 'TOURNAMENT_CLOSED') {
          showError(tTournament('rights.closedHint')); // R3-3: eigener Text, kein Fehler für Sentry
          return;
        }
        console.error('[App] Failed to soft delete tournament:', error);
        if (error instanceof Error) { captureFeatureError(error, 'tournament', 'softDelete', { tournamentId: id }); }
        showError(t('errors.deleteTournament'));
      }
    }
  }, [softDeleteDialog, softDeleteTournament, showError, t, tTournament]);

  const handleRestore = useCallback(async (id: string, title: string) => {
    try {
      await restoreTournament(id);
      // Optionally show success toast
    } catch (error) {
      console.error('[App] Failed to restore tournament:', error);
      if (error instanceof Error) { captureFeatureError(error, 'tournament', 'restore', { tournamentId: id }); }
      showError(t('errors.restoreTournament', { title }));
    }
  }, [restoreTournament, showError, t]);

  const handlePermanentDelete = useCallback(async (id: string, title: string) => {
    const confirmed = await permanentDeleteDialog.confirm({
      message: t('tournament.permanentDelete.messageWithTitle', { title }),
    });

    if (confirmed) {
      try {
        await permanentDeleteTournament(id);
      } catch (error) {
        console.error('[App] Failed to permanently delete tournament:', error);
        if (error instanceof Error) { captureFeatureError(error, 'tournament', 'permanentDelete', { tournamentId: id }); }
        showError(t('errors.deleteTournament'));
      }
    }
  }, [permanentDeleteDialog, permanentDeleteTournament, showError, t]);
  // @LZ-094 (Papierkorb leeren) und @W1-041 (Import): Aktionen der Startseite, siehe useDashboardActions
  const dashboardActions = useDashboardActions({ saveTournament, emptyTrash });
  const [screen, setScreen] = useState<ScreenType>('dashboard');
  // @W5-039: der Assistent bekommt nur das vollständig geladene Turnier, nie den Listen-Eintrag der Startseite
  const wizardLoad = useWizardTournament(isEditWizardPath ? editingTournamentId : null, null);
  const wizardTournament = wizardLoad.status === 'ready' ? wizardLoad.tournament : undefined;
  const [liveShareCode, setLiveShareCode] = useState<string | null>(null);
  const [quickEditMode, setQuickEditMode] = useState(false); // Für schnelles Bearbeiten & Zurück
  // Wer den Assistenten verlässt (auch per Browser-Zurück), lässt keinen gehaltenen Stand zurück: sonst schriebe ein späteres
  // „Abbrechen“ eines anderen Assistenten den Stand vom ersten Öffnen als Voll-Ersatz zurück
  useEffect(() => {
    if (!isEditWizardPath) { setQuickEditMode(false); }
  }, [isEditWizardPath]);

  // MON-KONF-01: Monitor Display Route params (now using URL-based detection above)
  // Removed monitorDisplayParams state in favor of monitorDisplayParamsFromUrl

  // Parse URL on mount to detect public tournament view, invite, or monitor display
  // IMPORTANT: Use location.pathname from useLocation() hook, NOT window.location.pathname
  // because HashRouter puts routes in the hash fragment, not pathname
  useEffect(() => {
    const path = location.pathname; // Use React Router's parsed pathname
    // Local, effect-scoped route match (derived purely from `path`, which is
    // already a dependency below) — deliberately NOT the render-scope `route`
    // from useRouteMatch() above, so this effect doesn't need `route` itself in
    // its dependency array (matchRoute() returns a fresh object identity on
    // every call, which would otherwise make this effect re-run on every
    // unrelated re-render instead of only on real pathname/search changes).
    const matchedRoute = matchRoute(path);
    // INTENTIONALLY NOT registry-derived: this is a stricter, case-insensitive,
    // exactly-6-char variant of the publicLive pattern (historically App.tsx:276),
    // semantically different from the registry's publicLive route (which mirrors
    // the unbounded, case-sensitive App.tsx:164 variant used for isPublicLivePath
    // above). Converting this to `matchedRoute?.name === 'publicLive'` would change
    // behavior for share codes that aren't exactly 6 case-insensitive alphanumeric
    // chars, so it stays a raw regex match. See Task 2 report for details.
    const liveMatch = path.match(/^\/live\/([A-Z0-9]{6})$/i);

    if (matchedRoute?.name === 'monitorDisplay') {
      // Monitor Display route (for TVs/Beamer)
      // Note: Using URL-based detection (monitorDisplayParamsFromUrl) for rendering
      setScreen('monitor-display');
    } else if (liveMatch) {
      // Live View via share code (e.g., /live/ABC123)
      setLiveShareCode(liveMatch[1].toUpperCase());
      setScreen('live');
    } else if (matchedRoute?.name === 'join') {
      // A-17b: Helfer-QR-Code; der Bildschirm liest den Code aus der Adresse (siehe Render unten)
      setScreen('join');
    } else if (matchedRoute?.name === 'helperChooser') {
      setScreen('helper-chooser'); // A-17c (@HE-099)
    } else if (matchedRoute?.name === 'invite') {
      // A-17b (@HE-063): alte Einladungslinks (/invite?token=…) führen zum Hinweis, nie zu einer Anfrage
      setScreen('invite');
    } else if (matchedRoute?.name === 'authCallback') {
      // Handle OAuth/Magic Link callback
      setScreen('auth-callback');
    } else if (matchedRoute?.name === 'authConfirm') {
      // Handle email confirmation with button click (defeats email scanners)
      setScreen('auth-confirm');
    } else if (matchedRoute?.name === 'settings') {
      setScreen('settings');
    } else if (matchedRoute?.name === 'profile') {
      setScreen('profile');
    } else if (matchedRoute?.name === 'register') {
      setScreen('register');
    } else if (matchedRoute?.name === 'login') {
      setScreen('login');
    } else if (matchedRoute?.name === 'setPassword') {
      setScreen('set-password');
    } else if (matchedRoute?.name === 'gestaltungPruefseite') {
      setScreen('gestaltung'); // nur im Entwicklungs-Build registriert (DEV_ONLY_ROUTES)
    } else if (matchedRoute?.name === 'impressum') {
      setScreen('impressum');
    } else if (matchedRoute?.name === 'datenschutz') {
      setScreen('datenschutz');
    } else if (matchedRoute?.name === 'dashboard' || matchedRoute?.name === 'archive' || matchedRoute?.name === 'trash') {
      setScreen('dashboard');
    } else if (path.startsWith('/tournament/') && !(matchedRoute === null && istVorbereitenAdresse(path))) {
      // Tournament sub-routes handled by TournamentManagementScreen/Wizard.
      // Don't override screen here. INTENTIONALLY NOT registry-derived: unlike
      // the exact-pattern branches above, this is a broad prefix check that also
      // covers malformed/edge-case paths (e.g. bare "/tournament/", ids with
      // disallowed characters, extra segments) that don't match any registry
      // RouteDef. Replacing it with a route-name check (wizardNew/wizardEdit/
      // admin/tournament) would send those edge cases to the 'not-found' branch
      // instead of leaving screen untouched — a behavior change. See Task 2 report.
    } else {
      setScreen('not-found');
    }
  }, [location.pathname, location.search]); // Depend on location to react to URL changes

  // Don't block public/display screens with global loading state
  // These screens have their own data loading logic
  // IMPORTANT: Use URL-based detection (defined above) to avoid timing issues with state
  const isPublicScreenByPath = isMonitorDisplayPath || isPublicLivePath || route?.name === 'join' || route?.name === 'helperChooser' || route?.name === 'invite' || route?.name === 'gestaltungPruefseite' || location.pathname === '/test-live';

  // Auth screens should not be blocked by tournament loading
  const isAuthScreen = ['login', 'register', 'auth-callback', 'auth-confirm', 'set-password'].includes(screen);

  // Der Arbeitsplatz hat seinen eigenen Ladezustand (@AB-046): kein „Turniere werden geladen“ davor
  if (loading && !isPublicScreenByPath && !isAuthScreen && arbeitsplatzTournamentId === null) {
    return (
      <div
        style={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          minHeight: 'var(--min-h-screen)',
          background: cssVars.colors.background,
          color: cssVars.colors.textPrimary,
        }}
      >
        <div>{t('loading.tournaments')}</div>
      </div>
    );
  }

  const handleTournamentClick = (tournament: Tournament) => {
    // If tournament is a draft, open in edit mode via URL
    if (tournament.status === 'draft') {
      void navigate(`/tournament/${tournament.id}/edit`);
    } else {
      // Published tournaments open in view/management mode via URL
      void navigate(`/tournament/${tournament.id}`);
    }
  };

  // Legacy delete handler (for backwards compatibility)
  const handleDeleteTournament = async (id: string, title: string) => {
    await handleSoftDelete(id, title);
  };

  // Handler for copying/duplicating a tournament
  const handleCopyTournament = async (tournament: Tournament, title: string, startDate: string) => {
    try {
      // Eine gemeinsame Kopierlogik mit dem Admin Center (core/models/tournamentCopy, Paket KP)
      await copyTournament(tournament, title, startDate);
      // Stay on dashboard - user can see the new tournament
    } catch (error) {
      console.error('[App] Failed to copy tournament:', error);
      if (error instanceof Error) { captureFeatureError(error, 'tournament', 'copy'); }
      showError(t('errors.copyTournament'));
    }
  };

  // Handler for editing a published tournament in the wizard
  const handleEditInWizard = (tournament: Tournament, targetStep?: number) => {
    if (isTournamentClosed(tournament)) {
      showError(tTournament('rights.closedHint')); // R3-3: zweite Linie, die Verwaltung bietet den Einstieg nicht an
      return;
    }
    // @W5-039: Öffnen speichert nichts. Der Assistent lädt das Turnier selbst frisch (useWizardTournament); die Kopie der
    // Verwaltung geht nicht an ihn (sie kann älter sein als der Server). Der Zielschritt steht nur in der Adresse.
    setQuickEditMode(true);
    const stepParam = targetStep ? `?step=${targetStep}` : '';
    void navigate(`/tournament/${tournament.id}/edit${stepParam}`);
  };

  return (
    <div
      style={{
        minHeight: 'var(--min-h-screen)',
        ...rahmenStil,
        background: cssVars.colors.background,
        color: cssVars.colors.textPrimary,
        fontFamily: cssVars.fontFamilies.body,
      }}
    >
      {/* Scroll to top on route changes */}
      <ScrollToTop />

      {/* C3b-2d (G8): persistenter Update-Hinweis, bleibt bis zum Neuladen stehen */}
      <SwUpdateNoticeSlot updateNow={updateNow} />

      {/* Guest Banner - shows registration prompt for guests */}
      {isGuest && isDashboardPath && (
        <GuestBanner
          dismissible
          onDismiss={() => { /* stays dismissed */ }}
          onRegisterClick={() => void navigate('/register')}
        />
      )}

      <Suspense fallback={<ScreenLoader />}>
        {/* Auth Screens */}
        {screen === 'login' && (
          <LoginRoute />
        )}

        {screen === 'register' && (
          <RegisterScreen
            onSuccess={() => void navigate('/')}
            onNavigateToLogin={() => void navigate('/login')}
            onBack={backOrHome}
            onNavigateToLegal={(path) => void navigate(path)}
          />
        )}

        {screen === 'auth-callback' && <AuthCallback />}

        {screen === 'auth-confirm' && <AuthConfirmPage />}

        {screen === 'set-password' && <SetPasswordScreen />}

        {screen === 'gestaltung' && GestaltungPruefseite && <GestaltungPruefseite />}

        {screen === 'profile' && (
          <AuthGuard
            allowGuest={false}
            onUnauthenticated={() => setScreen('login')}
          >
            <UserProfileScreen
              onBack={backOrHome}
              onOpenSettings={() => void navigate('/settings')}
            />
          </AuthGuard>
        )}

        {screen === 'settings' && (
          <SettingsScreen
            onBack={backOrHome}
          />
        )}

        {/* A-17b: Helfer-QR-Code (Adresse trägt den Code) und Hinweis für alte Einladungslinks */}
        {route?.name === 'join' && route.params.code && <JoinScreen key={route.params.code} code={route.params.code} />}
        {route?.name === 'invite' && <LegacyInviteScreen />}
        {route?.name === 'helperChooser' && <HelperChooserScreen tournaments={tournaments} />}

        {/* Main App Screens */}
        {isDashboardPath && (
          <HelperStartGate active={route?.name === 'dashboard'} tournaments={tournaments}>
          <DashboardScreen
            tournaments={tournaments}
            onCreateNew={() => void navigate('/tournament/new')}
            onTournamentClick={handleTournamentClick}
            onDeleteTournament={(id, title) => void handleDeleteTournament(id, title)}
            onImportTournament={dashboardActions.importTournament}
            onContinueImport={dashboardActions.continueImport}
            onSoftDelete={(id, title) => void handleSoftDelete(id, title)}
            onRestore={(id, title) => void handleRestore(id, title)}
            onPermanentDelete={(id, title) => void handlePermanentDelete(id, title)}
            onEmptyTrash={() => void dashboardActions.emptyTrashWithReport()}
            onCopyTournament={setCopySource}
            onNavigateToLogin={() => void navigate('/login')}
            onNavigateToRegister={() => void navigate('/register')}
            onNavigateToProfile={() => void navigate('/profile')}
            onNavigateToSettings={() => void navigate('/settings')}
          />
          </HelperStartGate>
        )}

        {/* R3-3 (@LZ-036): ein abgeschlossenes Turnier wird nicht mehr neu geplant -- der Wizard (alle 5 Schritte) öffnet nicht */}
        {isEditWizardPath && wizardTournament !== undefined && isTournamentClosed(wizardTournament) && (
          <ClosedTournamentEditNotice onBack={() => void navigate(`/tournament/${wizardTournament.id}`)} />
        )}
        {isEditWizardPath && wizardLoad.status === 'ready' && wizardLoad.offline === true && <WizardOfflineHint />}
        {isEditWizardPath && wizardLoad.status !== 'ready' && (
          <WizardOpeningNotice status={wizardLoad.status} onBack={() => void navigate('/')} />
        )}
        {(isWizardPath || screen === 'create') && !blockNewWizard && wizardLoad.status === 'ready' && !(isEditWizardPath && wizardTournament !== undefined && isTournamentClosed(wizardTournament)) && (
          <TournamentCreationScreen
            onBack={() => {
              // Abbrechen im Wizard-Bearbeiten stellt den Stand von vorher wieder her – mit dem Zustand von vorher
              // (C-ENTWURF-KIPPT-BEIM-ABBRECHEN: ein Entwurf wurde sonst „festgelegt“ gespeichert)
              if (quickEditMode && wizardTournament?.id === editingTournamentId) {
                const restoredTournament: Tournament = {
                  ...wizardTournament,
                  updatedAt: new Date().toISOString(),
                };
                // Fire-and-forget: Don't await, just trigger the save
                saveTournament(restoredTournament)
                  .catch((err: unknown) => {
                    console.error('[App] Failed to restore tournament status:', err);
                    if (err instanceof Error) { captureFeatureError(err, 'tournament', 'restoreStatus'); }
                  });
              }
              setQuickEditMode(false); // Reset quick edit mode
              void navigate('/');
            }}
            onSave={async (tournament) => {
              await saveTournament(tournament);
              setQuickEditMode(false); // Reset quick edit mode
              // Small delay to ensure state updates propagate
              await new Promise(resolve => setTimeout(resolve, 200));
              // If published/created, go to tournament dashboard. If draft, go to main dashboard.
              if (tournament.status !== 'draft') {
                void navigate(`/tournament/${tournament.id}`);
              } else {
                void navigate('/');
              }
            }}
            existingTournament={wizardTournament}
            quickEditMode={quickEditMode}
            onNavigateToLogin={() => void navigate('/login')}
            onNavigateToRegister={() => void navigate('/register')}
            onNavigateToProfile={() => void navigate('/profile')}
            onNavigateToSettings={() => void navigate('/settings')}
          />
        )}

        {/* Tournament Admin Center */}
        {isAdminPath && adminTournamentId && (
          <TournamentAdminCenter
            tournamentId={adminTournamentId}
            initialCategory={adminCategory}
            onBackToTournament={() => void navigate(`/tournament/${adminTournamentId}`)}
          />
        )}

        {isTournamentPath && tournamentIdFromUrl && (
          <TournamentManagementScreen
            tournamentId={tournamentIdFromUrl}
            onBack={() => void navigate('/')}
            onEditInWizard={handleEditInWizard}
            onNavigateToLogin={() => void navigate('/login')}
            onNavigateToRegister={() => void navigate('/register')}
            onNavigateToProfile={() => void navigate('/profile')}
            onNavigateToSettings={() => void navigate('/settings')}
          />
        )}

        {/* Arbeitsplatz: nur ansehen (Plan „erste sichtbare Scheibe“) */}
        {arbeitsplatzTournamentId && <ArbeitsplatzScreen key={arbeitsplatzTournamentId} tournamentId={arbeitsplatzTournamentId} />}
        {route?.name === 'vorbereitenWasFehltNoch' && route.params.tournamentId && <WasFehltNochScreen key={route.params.tournamentId} tournamentId={route.params.tournamentId} />}

        {/* Live View via Share Code (e.g., /live/ABC123) */}
        {screen === 'live' && liveShareCode && (
          <LiveViewScreen key={liveShareCode} shareCode={liveShareCode} />
        )}

        {/* MON-KONF-01: Monitor Display (fullscreen for TVs/Beamer) */}
        {/* Use URL-based detection for immediate rendering without waiting for useEffect */}
        {isMonitorDisplayPath && monitorDisplayParamsFromUrl && (
          <MonitorDisplayPage
            tournamentId={monitorDisplayParamsFromUrl.tournamentId}
            monitorId={monitorDisplayParamsFromUrl.monitorId}
          />
        )}

        {/* Legal Screens */}
        {(screen === 'impressum' || isLegalPath && location.pathname === '/impressum') && (
          <ImpressumScreen onBack={backOrHome} />
        )}

        {(screen === 'datenschutz' || isLegalPath && location.pathname === '/datenschutz') && (
          <DatenschutzScreen onBack={backOrHome} />
        )}

        {/* 404 Not Found */}
        {screen === 'not-found' && (
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: '60vh',
            padding: cssVars.spacing.xl,
            textAlign: 'center',
          }}>
            <h1 style={{ fontSize: cssVars.fontSizes.xxl, marginBottom: cssVars.spacing.md, color: cssVars.colors.textPrimary }}>404</h1>
            <p style={{ fontSize: cssVars.fontSizes.md, color: cssVars.colors.textSecondary, marginBottom: cssVars.spacing.lg }}>
              {t('notFound', 'Diese Seite wurde nicht gefunden.')}
            </p>
            <button
              type="button"
              onClick={() => void navigate('/')}
              style={{
                padding: `${cssVars.spacing.sm} ${cssVars.spacing.lg}`,
                fontSize: cssVars.fontSizes.md,
                backgroundColor: cssVars.colors.primary,
                color: cssVars.colors.onPrimary,
                border: 'none',
                borderRadius: cssVars.borderRadius.md,
                cursor: 'pointer',
              }}
            >
              {t('backToDashboard', 'Zurück zum Dashboard')}
            </button>
          </div>
        )}
      </Suspense>

      {/* Fußzeile mit Impressum und Datenschutz auf jeder Seite ohne Anmeldung (@RE-001): Zuschauer, Helfer-Einstieg, Anmeldung,
          Verwaltung. Nicht auf Monitor/Kiosk (@ME-003) und nicht auf den Rechtstexten selbst; im Cockpit-Rahmen blendet AppFooter sie aus. */}
      {!isMonitorDisplayPath && !isLegalPath && (
        <AppFooter untereLeiste={isDashboardPath || isTournamentPath} untereLeisteJederBreite={isPublicLivePath} />
      )}

      {/* Confirm Dialogs */}
      <CopyTournamentDialog
        tournament={copySource}
        onCancel={() => setCopySource(null)}
        onConfirm={(title, startDate) => {
          const source = copySource;
          setCopySource(null);
          if (source) { void handleCopyTournament(source, title, startDate); }
        }}
      />
      <ConfirmDialog {...softDeleteDialog.dialogProps} />
      <ConfirmDialog {...permanentDeleteDialog.dialogProps} />
    </div>
  );
}

// Providers
import { RepositoryProvider, useRepositories } from './core/contexts/RepositoryContext';
import { MatchEngineProvider } from './features/match-engine/MatchEngineProvider';
import { OfflineRepository } from './core/repositories/OfflineRepository';
import { HallLautsprecherLaufzeit } from './features/hallenton/HallLautsprecherLaufzeit';
import { HallGeraetStreifen } from './features/hallenton/ui/HallGeraetStreifen';

/**
 * SyncManager - Background component that syncs local data to cloud
 * Triggers sync when:
 * - User reconnects after being offline
 * - App starts while online
 */
function SyncManager(): null {
  useSyncOnReconnect();
  return null;
}

/**
 * PendingChangesWarning - Warns user before closing tab with unsaved changes
 * Shows browser confirmation dialog when:
 * - There are pending mutations in the queue
 */
function PendingChangesWarning(): null {
  const { tournamentRepository: repository } = useRepositories();

  useEffect(() => {
    // Check if repository has mutationQueue
    if (!('mutationQueue' in repository)) {
      return;
    }

    const offlineRepo = repository as OfflineRepository;
    const mutationQueue = offlineRepo.mutationQueue;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const pendingCount = mutationQueue.getPendingCount();
      if (pendingCount > 0) {
        // Standard way to show browser confirmation
        e.preventDefault();
        // Some browsers require returnValue to be set
        const message = i18n.t('common:unsavedChanges');
        // eslint-disable-next-line @typescript-eslint/no-deprecated -- Required for cross-browser compatibility
        e.returnValue = message;
        return message;
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [repository]);

  return null;
}

/**
 * Bridge between AuthProvider and RepositoryProvider.
 * Passes auth user as prop to avoid core→feature dependency.
 */
function AuthRepositoryBridge({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  return (
    <RepositoryProvider user={user}>
      {/* C3a-1 (1.2): unterhalb von Auth/Repository (braucht useAuth()/useRepositories()) --
          Lesepfad in useEngineMatches/useMatchExecution, Schreibweg folgt in C3a-2a. */}
      <MatchEngineProvider>{children}</MatchEngineProvider>
    </RepositoryProvider>
  );
}

function App() {
  return (
    <ThemeProvider defaultTheme="system">
      <AuthProvider>
        <AuthRepositoryBridge>
          <SyncManager />
          {/* H3b-2b: Hallen-Lautsprecher – unsichtbar, startet nur auf einem eingeschalteten Lautsprecher-Gerät */}
          <HallLautsprecherLaufzeit />
          {/* H4-5 (@HT-012): „Ton nicht aktiv – hier klicken“ in jeder Ansicht, solange keine Kopfzeile mit Statuszeile da ist */}
          <HallGeraetStreifen />
          <PendingChangesWarning />
          <AppChrome>
            <AppContent />
          </AppChrome>
        </AuthRepositoryBridge>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
