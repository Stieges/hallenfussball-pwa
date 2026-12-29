import { useState, useEffect, useCallback, useRef, useContext } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useLocation } from 'react-router-dom';
import { Button, Icons } from '../components/ui';
import { ProgressBar } from '../components/ProgressBar';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { ConfirmDialog, useConfirmDialog } from '../components/ui/ConfirmDialog';
import { TournamentPreview } from '../features/tournament-creation/TournamentPreview';
import { ReplanPanel } from '../features/tournament-creation/components/ReplanPanel';
import { finalsErrorText } from '../features/tournament-creation/utils/finalsErrorText';
import { groupAssignmentErrorText } from '../features/tournament-creation/utils/groupAssignmentText';
import { ScheduleErrorNotice } from '../features/tournament-creation/components/ScheduleErrorNotice';
import { usePublishedSaveLock } from '../features/tournament-creation/hooks/usePublishedSaveLock';
import { PendingReplanNotice } from '../features/tournament-creation/components/PendingReplanNotice';
import { assertGroupAssignment, GroupAssignmentError } from '../core/models/groupAssignment';
import { PublishErrorNotice } from '../features/tournament-creation/components/PublishErrorNotice';
import type { ReplanSession } from '../features/tournament-creation/utils/replan';
import { useGuardedReplan } from '../features/tournament-creation/hooks/useGuardedReplan';
import { useTournamentStartState } from '../hooks/useTournamentStartState';
import { Step5_Overview as Step5_OverviewDirect } from '../features/tournament-creation/Step5_Overview';
import {
  Step1_SportAndType, Step2_ModeAndSystem, Step3_Metadata, Step4_Teams, Step_GroupsAndFields,
  parseStepParam, buildWizardStepPath, type WizardStep,
} from '../features/tournament-creation';
import { Tournament } from '../types/tournament';
import { useTournaments } from '../hooks/useTournaments';
import { useTournamentWizard } from '../hooks/useTournamentWizard';
import { useIsMobile } from '../hooks/useIsMobile';
import { generateFullSchedule } from '../core/generators';
import { withEffectiveFinals } from '../core/generators/finalsChoice';
import { IncompleteScheduleError } from '../core/generators/incompleteScheduleError';
import { cssVars } from '../design-tokens'
import { BALKEN_HOEHE } from '../components/offlineBalken';
import { useToast } from '../components/ui/Toast';
import { useRepository } from '../hooks/useRepository';
import { useIsOnline } from '../hooks/useOnlineStatus';
import { AuthContext } from '../features/auth/context/authContextInstance';
import { isSupabaseConfigured } from '../lib/supabase';
import { usesCloudRepository } from '../core/repositories/usesCloudRepository';
import { visibilityAfterPublish } from '../core/services/TournamentCreationService';
import { shareAfterFirstRelease } from '../core/services/shareAfterFirstRelease';
import { publishSharesByLink } from '../features/tournament-creation/utils/publishNotice';
import { AuthSection } from '../components/layout/AuthSection';
import { hasStructuralChanges } from '../features/tournament-creation/utils/structuralChanges';

interface TournamentCreationScreenProps {
  onBack: () => void;
  onSave?: (tournament: Tournament) => void | Promise<void>;
  existingTournament?: Tournament;
  quickEditMode?: boolean; // Schnellbearbeitung: Zeigt prominenten Speichern-Button
  // Auth Navigation
  onNavigateToLogin: () => void;
  onNavigateToRegister: () => void;
  onNavigateToProfile: () => void;
  onNavigateToSettings?: () => void;
}

export const TournamentCreationScreen: React.FC<TournamentCreationScreenProps> = ({
  onBack,
  onSave,
  existingTournament,
  quickEditMode = false,
  onNavigateToLogin,
  onNavigateToRegister,
  onNavigateToProfile,
  onNavigateToSettings,
}) => {
  const { showSuccess, showWarning } = useToast();
  const { t } = useTranslation('wizard');
  const { t: tCommon } = useTranslation('common');
  const repository = useRepository();
  const authUser = useContext(AuthContext)?.user ?? null;
  const isOnline = useIsOnline();
  const { saveTournament: defaultSaveTournament } = useTournaments();
  // B-02: Anpfiff-Sperre für die Neuplanung (Live-Signal über den gemeinsamen Hook)
  const { state: matchStartState, recheck } = useTournamentStartState(
    existingTournament ?? { id: '', matches: [], status: 'draft', publishedAt: undefined },
    { enabled: Boolean(existingTournament) }
  );
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const location = useLocation();

  // @OB-017: Rückfragen des Assistenten (Turniertyp wechseln, Turnier zurücksetzen) im Dialog der App
  const wizardConfirm = useConfirmDialog({ title: '', message: '' });

  // ============================================================================
  // WIZARD HOOK - All wizard state and actions from useTournamentWizard
  // ============================================================================
  const {
    // State
    step,
    formData,
    visitedSteps,
    stepErrors,
    scheduleError,
    hasResults,
    lastSavedDataRef,
    // Actions
    setFormData,
    setScheduleError,
    updateForm,
    handleStepChange: wizardHandleStepChange,
    handleNavigateToStep: wizardHandleNavigateToStep,
    canGoNext,
    // Team Actions
    addTeam,
    removeTeam,
    updateTeam,
    // Placement Actions
    movePlacementLogic,
    togglePlacementLogic,
    reorderPlacementLogic,
    // Tournament Type Actions
    handleTournamentTypeChange,
    handleResetTournament,
    // Draft Creation
    createDraftTournament,
    // Persistence
    saveDraft,
    publishTournament,
  } = useTournamentWizard(existingTournament, wizardConfirm.confirm);

  // @OB-029 / @OB-030: Der Schritt steht in der Adresse (`?step=`). Beim Direktaufruf und bei jeder Änderung der
  // Adresse gilt der Wunsch aus der Adresse -- auch gegen den zuletzt besuchten Schritt des Entwurfs (F-321).
  // Fehlende Pflichtangaben meldet die App wie bisher beim Weiter und beim Festlegen, nicht durch Zurückspringen.
  // Fehlt der Parameter oder ist der Wert unbekannt, bleibt der Schritt des Entwurfs.
  useEffect(() => {
    const wanted = parseStepParam(new URLSearchParams(location.search));
    if (wanted !== null && wanted !== step) {
      wizardHandleStepChange(wanted);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- nur auf Adressänderungen reagieren; der Schritt steht beim Lesen aktuell da
  }, [location.search]);

  // ============================================================================
  // SCREEN-SPECIFIC STATE (not in hook)
  // ============================================================================
  const [generatedSchedule, setGeneratedSchedule] = useState<ReturnType<typeof generateFullSchedule> | null>(null);
  const [replanSession, setReplanSession] = useState<ReplanSession | null>(null);
  const startReplan = useGuardedReplan(setReplanSession); // A-08f3e4 (@FU-090): mit Einträgen keine Neuplanung
  const [showSaveNotification, setShowSaveNotification] = useState(false);
  // @W1-023: Festlegen mit Ladezustand; Sperre verhindert zweites Turnier bei Doppelklick.
  const [isPublishing, setIsPublishing] = useState(false);
  const publishLockRef = useRef(false);
  // @OB-087: die Angaben des letzten Veröffentlichens (z. B. neu geplante Spiele), damit „Erneut versuchen“ genau dasselbe wiederholt
  const lastPublishOverrideRef = useRef<Partial<Tournament> | undefined>(undefined);
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [slideDirection, setSlideDirection] = useState<'left' | 'right' | null>(null);
  // Timer-Handles: beim Unmount löschen, sonst feuert setState nach Ende der Umgebung (CI: "window is not defined").
  const slideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (slideTimerRef.current) { clearTimeout(slideTimerRef.current); }
    if (saveNoticeTimerRef.current) { clearTimeout(saveNoticeTimerRef.current); }
  }, []);

  // Use provided onSave or fallback to default saveTournament
  const saveTournament = onSave ?? defaultSaveTournament;

  // Helper function to check if data has changed
  const hasUnsavedChanges = useCallback((): boolean => {
    /* eslint-disable @typescript-eslint/prefer-nullish-coalescing -- Boolean OR: true if any field has data */
    const hasData =
      formData.title ||
      formData.location ||
      (formData.teams && formData.teams.length > 0);
    /* eslint-enable @typescript-eslint/prefer-nullish-coalescing */

    if (!hasData) { return false; }

    // Check if data is different from last save
    const currentData = JSON.stringify(formData);
    return currentData !== lastSavedDataRef.current;
  }, [formData, lastSavedDataRef]);

  // Show auto-save confirmation notification
  const showSaveConfirmation = useCallback(() => {
    setShowSaveNotification(true);
    if (saveNoticeTimerRef.current) { clearTimeout(saveNoticeTimerRef.current); }
    saveNoticeTimerRef.current = setTimeout(() => setShowSaveNotification(false), 2000); // Hide after 2 seconds
  }, []);

  // ============================================================================
  // SCREEN-SPECIFIC FUNCTIONS (Autosave, Preview, Publish)
  // ============================================================================

  const { holdsBackSave, rememberSaved, lastSaved } = usePublishedSaveLock(existingTournament, createDraftTournament); // @GB-026
  const [errorLeadsToTeams, setErrorLeadsToTeams] = useState(false); // @GB-024

  // Helper function to save as draft
  // IMPORTANT: Always use defaultSaveTournament for autosave, not saveTournament!
  // saveTournament might be mapped to onSave which triggers navigation back to dashboard
  const saveAsDraft = useCallback(async () => {
    if (!hasUnsavedChanges() || holdsBackSave()) { return; }

    try {
      rememberSaved(await saveDraft());

      // Show save confirmation notification
      showSaveConfirmation();
    } catch (error) {
      if (error instanceof DOMException && error.name === 'QuotaExceededError') {
        console.error('[TournamentCreation] localStorage quota exceeded');
      } else {
        console.error('[TournamentCreation] Failed to save draft:', error);
      }
    }
  }, [hasUnsavedChanges, saveDraft, showSaveConfirmation, holdsBackSave, rememberSaved]);

  // Helper function to change step with autosave, slide animation, and URL update
  const handleStepChange = useCallback((newStep: number) => {
    // Determine slide direction based on navigation
    const direction = newStep > step ? 'right' : 'left';
    setSlideDirection(direction);

    // Reset generated schedule when navigating TO step 6 (Overview)
    if (newStep === 6) {
      setGeneratedSchedule(null);
    }
    // Use wizard hook's handleStepChange with saveAsDraft callback
    wizardHandleStepChange(newStep, () => void saveAsDraft());

    // Update URL with new step (replace to avoid history clutter)
    const newPath = buildWizardStepPath(newStep as WizardStep, existingTournament?.id);
    void navigate(newPath, { replace: true });

    // Clear slide direction after animation completes
    if (slideTimerRef.current) { clearTimeout(slideTimerRef.current); }
    slideTimerRef.current = setTimeout(() => setSlideDirection(null), 300);
  }, [wizardHandleStepChange, saveAsDraft, step, navigate, existingTournament?.id]);

  // Autosave 1: Periodic autosave every 10 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      if (hasUnsavedChanges()) {
        void saveAsDraft();
      }
    }, 10000); // 10 seconds

    return () => clearInterval(interval);
  }, [hasUnsavedChanges, saveAsDraft]);

  // Autosave 2: On tab close or page refresh
  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (hasUnsavedChanges()) {
        void saveAsDraft();

        // Show browser warning (optional)
        event.preventDefault();
        // eslint-disable-next-line @typescript-eslint/no-deprecated -- Required for cross-browser compatibility
        event.returnValue = '';
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [hasUnsavedChanges, saveAsDraft]);

  const handlePreview = () => {
    setScheduleError(null); // Reset error state; validate by attempting to generate schedule
    try {
      const tournament = createDraftTournament();
      // B-02 Paket A (@W5-005): Im Bearbeiten-Modus wird die Strukturänderung
      // als Neuplanung mit Vorschau angeboten – bis zur Bestätigung ändert sich
      // nichts (@W5-007), nach dem Anpfiff nicht (@W5-008).
      // Veröffentlicht: die Neuplanung prüft selbst und nennt den Grund dort (@GB-026).
      if (!lastSaved?.publishedAt) { assertGroupAssignment(tournament); }
      if (lastSaved) {
        startReplan(lastSaved, tournament, matchStartState);
        return;
      }
      const schedule = generateFullSchedule(withEffectiveFinals(tournament));
      // Store generated schedule for preview. Note: We're already on step 6, just setting the schedule
      // triggers re-render which switches from Overview to Preview view
      setGeneratedSchedule(schedule);
    } catch (error) {
      // Capture error and display to user
      const errorMessage = error instanceof IncompleteScheduleError
        ? t('schedule.incomplete', { count: error.missingMatches })
        : error instanceof Error
          ? groupAssignmentErrorText(error, t) ?? finalsErrorText(error, t) ?? error.message
          : 'Unbekannter Fehler beim Erstellen des Spielplans';
      setScheduleError(errorMessage);
      setErrorLeadsToTeams(error instanceof GroupAssignmentError);
      // @GB-024: außerhalb der Übersicht stünde die Meldung nirgends -- direkt zum Schritt „Teams“
      if (error instanceof GroupAssignmentError && step !== 6) { handleStepChange(5); }
      // Die unpassende Einteilung ist eine Eingabe, kein Fehler der App
      if (!(error instanceof GroupAssignmentError)) { console.error('[TournamentCreationScreen] Schedule generation failed:', error); }
    }
  };

  const handlePublish = async (override?: Partial<Tournament>) => {
    if (publishLockRef.current) { return; }
    publishLockRef.current = true;
    lastPublishOverrideRef.current = override;
    setIsPublishing(true);
    try {
      // @W1-020: Erstfestlegen? Dieselbe Entscheidung wie der Satz in der Vorschau (publishNoticeKey).
      const before = { ...formData, ...override };
      const mayShare = publishSharesByLink({
        visibility: visibilityAfterPublish(before),
        toCloud: usesCloudRepository(authUser, isSupabaseConfigured),
        isOnline,
        isAnonymous: authUser?.isAnonymous === true,
      });
      const firstRelease = !before.publishedAt;
      const releasedTournament = await publishTournament(override);
      // Der Server-Code ersetzt den lokal erzeugten; Scheitern laesst das Turnier festgelegt (Hinweis unten).
      const shared = await shareAfterFirstRelease(repository, releasedTournament, { firstRelease, mayShare });
      const published = shared.tournament;
      rememberSaved(published);
      if (shared.status !== 'skipped') { setFormData(published); lastSavedDataRef.current = JSON.stringify(published); }

      // Call external save callback if provided (e.g. for potential redirects or parent updates)
      // Though publishTournament already saves to repo.
      await saveTournament(published);
      // @W1-023: Toast statt Inline-Banner — überlebt den Seitenwechsel über den
      // ToastProvider in App.tsx.
      setScheduleError(null); // ein früherer Fehler (und sein „Erneut versuchen“) verschwindet mit dem Erfolg
      showSuccess(t('publish.success'));
      if (shared.status === 'failed') { showWarning(t('publish.shareFailed')); }

      if (!onSave) {
        onBack();
      }
    } catch (error) {
      // Capture error and display to user
      const errorMessage = error instanceof Error
        ? groupAssignmentErrorText(error, t) ?? finalsErrorText(error, t) ?? error.message
        : 'Unbekannter Fehler beim Veröffentlichen des Turniers';
      setScheduleError(errorMessage);
      setErrorLeadsToTeams(error instanceof GroupAssignmentError);
      if (!(error instanceof GroupAssignmentError)) { console.error('[TournamentCreationScreen] Publish failed:', error); }
      // Stay on preview screen to show error
    } finally {
      publishLockRef.current = false;
      setIsPublishing(false);
    }
  };

  const handleSaveDraft = async () => {
    // @GB-026: Strukturänderung am veröffentlichten Turnier führt zu „Neuplanung prüfen“
    if (holdsBackSave()) { handlePreview(); return; }
    try {
      rememberSaved(await saveDraft());
      showSuccess('Turnier als Entwurf gespeichert!');
    } catch (error) {
      console.error('[TournamentCreation] Failed to manual save draft:', error);
    }
  };

  // B-02 (@W5-005): Bestätigen ersetzt den Spielplan und veröffentlicht.
  // W1: Vor der Bestätigung wird der Anpfiff frisch geprüft (fail-closed).
  const handleReplanConfirm = async () => {
    if (!replanSession) {
      return;
    }
    if (replanSession.preview.status !== 'preview') {
      return;
    }
    const freshState = await recheck();
    if (freshState !== 'not-started') {
      setReplanSession({
        ...replanSession,
        preview: {
          status: 'refused',
          reasonKey:
            freshState === 'started'
              ? 'replan.reasonRefusedKickoff'
              : 'replan.reasonRefusedUnknown',
        },
      });
      return;
    }
    const updated = replanSession.confirm();
    setReplanSession(null);
    setFormData((prev) => ({ ...prev, matches: updated.matches }));
    await handlePublish({ matches: updated.matches });
  };

  /** @GB-028: vorhandene Rückfrage, bevor ausstehende Änderungen verloren gehen. */
  const confirmDiscard = () => wizardConfirm.confirm({
    title: t('pendingReplan.discardTitle'),
    message: t('pendingReplan.discardMessage'),
    confirmText: t('pendingReplan.discard'),
    cancelText: t('pendingReplan.keep'),
    variant: 'warning',
  });

  // B-02 (@W5-007): Abbrechen stellt den Ist-Stand des Turniers wieder her.
  const handleReplanCancel = async () => {
    setReplanSession(null);
    if (holdsBackSave() && !(await confirmDiscard())) { return; }
    if (lastSaved) {
      setFormData(lastSaved);
    }
  };

  // E2: „Speichern & Zurück" – nur Metadaten geändert speichert direkt,
  // eine Strukturänderung führt über handlePreview ins Neuplanen-Panel.
  // @W3-036: ein Entwurf mit Hand-Zuteilungen auch – dort steht, ob eine Wahl nicht mehr gilt.
  // @GB-027: veröffentlicht entscheidet derselbe Vergleich wie bei der Sperre
  const handleSaveAndBack = () => {
    if (
      existingTournament &&
      (createDraftTournament().refereeConfig?.handAssignments?.length ||
        (existingTournament.publishedAt ? holdsBackSave() : hasStructuralChanges(existingTournament, createDraftTournament())))
    ) {
      handlePreview();
      return;
    }
    void handlePublish();
  };

  const handleBackToDashboard = () => {
    if (holdsBackSave()) {
      void confirmDiscard().then((discard) => { if (discard) { onBack(); } });
      return;
    }

    // Check if there are any unsaved changes
    /* eslint-disable @typescript-eslint/prefer-nullish-coalescing -- Boolean OR: true if any field has data */
    const hasChanges =
      formData.title ||
      (formData.location?.name && formData.location.name.trim() !== '') ||
      (formData.teams && formData.teams.length > 0);
    /* eslint-enable @typescript-eslint/prefer-nullish-coalescing */

    if (hasChanges && !existingTournament) {
      // Show styled dialog instead of window.confirm
      setShowSaveDialog(true);
      return;
    }

    // No changes, go directly back to dashboard
    onBack();
  };

  // Dialog handlers: Discard changes and go back
  const handleDiscardAndGoBack = () => {
    setShowSaveDialog(false);
    onBack();
  };

  // Dialog handlers: Save draft and go back
  const handleSaveAndGoBack = async () => {
    try {
      await saveDraft();
      setShowSaveDialog(false);
      onBack();
    } catch (error) {
      console.error('[TournamentCreation] Failed to save and go back:', error);
    }
  };

  const handleBackToEdit = () => {
    // Clear error and generated schedule
    setScheduleError(null);
    setGeneratedSchedule(null);
    // Zurück zu Step 5 (Overview)
    handleStepChange(5);
  };

  // Handle navigation to a specific step via ProgressBar
  // Wraps hook's handleNavigateToStep with screen-specific callbacks and URL update
  const handleNavigateToStep = useCallback((targetStep: number) => {
    const saveCallback = hasUnsavedChanges() ? saveAsDraft : undefined;
    wizardHandleNavigateToStep(targetStep, saveCallback, showWarning);

    // Update URL with new step (replace to avoid history clutter)
    const newPath = buildWizardStepPath(targetStep as WizardStep, existingTournament?.id);
    void navigate(newPath, { replace: true });
  }, [wizardHandleNavigateToStep, hasUnsavedChanges, saveAsDraft, showWarning, navigate, existingTournament?.id]);

  // Dynamic width: wider for preview, narrower for wizard steps
  const isShowingPreview = step === 6 && (generatedSchedule !== null || replanSession !== null);
  const containerMaxWidth = isShowingPreview ? '1600px' : '800px';
  const pendingReplan = holdsBackSave(); // @GB-028

  return (
    <div style={{
      padding: isMobile ? '20px 12px' : '40px 20px',
      maxWidth: containerMaxWidth,
      margin: '0 auto',
    }}>
      {/* Header with Auth Section */}
      <header style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: isMobile ? cssVars.spacing.md : cssVars.spacing.lg,
      }}>
        {/* Left: Back Button */}
        <button
          onClick={handleBackToDashboard}
          disabled={isPublishing}
          style={{
            padding: `${cssVars.spacing.sm} ${cssVars.spacing.md}`,
            background: 'transparent',
            border: 'none',
            color: cssVars.colors.textSecondary,
            fontSize: cssVars.fontSizes.md,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: cssVars.spacing.sm,
            minHeight: cssVars.touchTargets.minimum,
          }}
        >
          <Icons.ChevronLeft />
          {quickEditMode ? 'Abbrechen' : 'Zurück'}
        </button>

        {/* Right: Auth Section */}
        <AuthSection
          onNavigateToLogin={onNavigateToLogin}
          onNavigateToRegister={onNavigateToRegister}
          onNavigateToProfile={onNavigateToProfile}
          onNavigateToSettings={onNavigateToSettings}
        />
      </header>

      {replanSession && (
        <ReplanPanel
          isOpen
          preview={replanSession.preview}
          previousMatches={lastSaved?.matches ?? []}
          teams={lastSaved?.teams ?? []}
          hostInput={{ teams: formData.teams ?? [], hostTeamIds: formData.hostTeamIds, openingMode: formData.openingMode, groupSystem: formData.groupSystem }}
          onConfirm={() => void handleReplanConfirm()}
          onCancel={() => void handleReplanCancel()}
        />
      )}

      {/* Quick Edit Banner */}
      {quickEditMode && (
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '12px 16px',
          marginBottom: '16px',
          background: 'rgba(76, 175, 80, 0.1)',
          border: '1px solid rgba(76, 175, 80, 0.3)',
          borderRadius: cssVars.borderRadius.md,
        }}>
          <div>
            <span style={{ fontWeight: cssVars.fontWeights.semibold, color: cssVars.colors.textPrimary }}>
              Schnellbearbeitung
            </span>
            <span style={{ marginLeft: '8px', color: cssVars.colors.textSecondary, fontSize: cssVars.fontSizes.sm }}>
              Änderungen vornehmen und speichern
            </span>
          </div>
          <Button
            variant="primary"
            onClick={() => handleSaveAndBack()}
            style={{ background: cssVars.colors.success }}
            data-testid="quickedit-save"
          >
            Speichern & Zurück
          </Button>
        </div>
      )}

      <h1
        style={{
          fontFamily: cssVars.fontFamilies.heading,
          fontSize: isMobile ? cssVars.fontSizes.xxl : cssVars.fontSizes.xxxl,
          marginBottom: isMobile ? '20px' : '32px',
          background: cssVars.gradients.primary,
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
        }}
      >
        {existingTournament ? 'TURNIER BEARBEITEN' : 'NEUES TURNIER'}
      </h1>

      {/* Progress Bar - nur bei Steps 1-6 anzeigen */}
      {step <= 6 && (
        <ProgressBar
          currentStep={step}
          totalSteps={6}
          stepLabels={['Stammdaten', 'Sportart', 'Modus', 'Gruppen & Felder', 'Teams', 'Übersicht']}
          onStepClick={handleNavigateToStep}
          visitedSteps={visitedSteps}
          stepErrors={stepErrors}
          clickable={true}
        />
      )}

      {pendingReplan && <PendingReplanNotice />}

      {/* Schritte direkt eingebunden (@W1-046): ein Lade-Platzhalter ließe „Weiter“ wegspringen und den Klick verpuffen */}
      <ErrorBoundary>
        <div
          className="step-content"
          data-slide={slideDirection}
          style={{ willChange: slideDirection ? 'transform, opacity' : 'auto' }}
        >
          {step === 1 && <Step3_Metadata formData={formData} onUpdate={updateForm} />}

          {step === 2 && (
            <Step1_SportAndType
              formData={formData}
              onUpdate={updateForm}
              onTournamentTypeChange={handleTournamentTypeChange}
            />
          )}

          {step === 3 && (
            <Step2_ModeAndSystem
              formData={formData}
              onUpdate={updateForm}
              onMovePlacementLogic={movePlacementLogic}
              onTogglePlacementLogic={togglePlacementLogic}
              onReorderPlacementLogic={reorderPlacementLogic}
              hasResults={hasResults}
              onResetTournament={handleResetTournament}
            />
          )}

          {/* US-GROUPS-AND-FIELDS: Neuer Step 4 */}
          {step === 4 && (
            <Step_GroupsAndFields
              formData={formData}
              onUpdate={updateForm}
            />
          )}

          {step === 5 && (
            <Step4_Teams
              formData={formData}
              onUpdate={updateForm}
              onAddTeam={addTeam}
              onRemoveTeam={removeTeam}
              onUpdateTeam={updateTeam}
            />
          )}

          {step === 6 && !generatedSchedule && (
            <>
              {scheduleError && (
                <ScheduleErrorNotice
                  message={scheduleError}
                  onBack={() => {
                    setScheduleError(null);
                    if (errorLeadsToTeams) { handleStepChange(5); }
                  }}
                />
              )}
              <Step5_OverviewDirect formData={formData} onSave={handlePreview} createDraft={createDraftTournament} />
            </>
          )}
          {step === 6 && generatedSchedule && (
            <>
              {scheduleError && (
                <PublishErrorNotice
                  title={t('publish.failedTitle')}
                  message={scheduleError}
                  closeLabel={tCommon('actions.close')}
                  onRetry={() => void handlePublish(lastPublishOverrideRef.current)}
                  onClose={() => setScheduleError(null)}
                  retrying={isPublishing}
                />
              )}
              <TournamentPreview
                tournament={createDraftTournament()}
                schedule={generatedSchedule}
                onEdit={handleBackToEdit}
                onPublish={() => void handlePublish()}
                isPublishing={isPublishing}
                onTournamentChange={(updatedTournament) => {
                  // @W4-046: was die Vorschau ändert (Haken der Finalrunde, Schiedsrichter), gilt auch beim Fertigstellen
                  setFormData((prev) => ({
                    ...prev,
                    finalsConfig: updatedTournament.finalsConfig,
                    playoffConfig: updatedTournament.playoffConfig,
                    refereeConfig: updatedTournament.refereeConfig,
                  }));
                }}
              />
            </>
          )}
        </div>
      </ErrorBoundary>

      {/* Navigation - ausblenden wenn Step 6 (Preview hat eigene Navigation) */}
      {step !== 6 && (
        <div
          style={isMobile ? {
            // @OB-022 (Haupttaste ohne Scrollen erreichbar): am Handy bleibt die Fußleiste „Zurück · Weiter“ am unteren Fensterrand stehen
            position: 'sticky',
            bottom: BALKEN_HOEHE, // @OB-018: über dem Hinweis ohne Netz
            zIndex: cssVars.zIndex.sticky,
            marginTop: cssVars.spacing.md,
            paddingTop: cssVars.spacing.sm,
            paddingBottom: `calc(${cssVars.spacing.sm} + env(safe-area-inset-bottom, 0px))`,
            background: cssVars.colors.background,
            borderTop: `${cssVars.borderWidth.thin} solid ${cssVars.colors.border}`,
          } : { marginTop: cssVars.spacing.lg }}
          data-testid="wizard-footer-bar"
        >
          {/* G4 / WCAG 2.4.11: fokussierte Felder landen nicht hinter der festen Leiste (Leistenhöhe + Safe-Area + Hinweis ohne Netz, @OB-018) */}
          {isMobile && (
            <style>{`html { scroll-padding-bottom: calc(${cssVars.touchTargets.primary} + ${cssVars.spacing.xl} + env(safe-area-inset-bottom, 0px) + ${BALKEN_HOEHE}); }`}</style>
          )}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            // G4: am Handy „Zurück · (Speichern) · Weiter“ immer in EINER Zeile
            flexWrap: 'nowrap',
            gap: isMobile ? cssVars.spacing.sm : 0,
          }}>
            <Button
              variant="ghost"
              onClick={() => handleStepChange(Math.max(1, step - 1))}
              disabled={step === 1}
              icon={<Icons.ChevronLeft />}
              size={isMobile ? 'sm' : 'md'}
            >
              {t('navigation.back')}
            </Button>

            <div className="wizard-footer-actions">
              {/* Speichern-Button - nur ab Step 2 anzeigen wenn grundlegende Daten vorhanden */}
              {step >= 2 && formData.title && formData.date && formData.location && (
                <Button
                  variant="secondary"
                  onClick={() => void handleSaveDraft()}
                  icon={<Icons.Check />}
                  size={isMobile ? 'sm' : 'md'}
                >
                  {isMobile ? 'Speichern' : 'Als Entwurf speichern'}
                </Button>
              )}

              {step < 6 && (
                <Button
                  onClick={() => handleStepChange(Math.min(6, step + 1))}
                  disabled={!canGoNext()}
                  icon={<Icons.ChevronRight />}
                  iconPosition="right"
                  size={isMobile ? 'sm' : 'md'}
                  style={{ minHeight: cssVars.touchTargets.primary }}
                  data-primary
                >
                  {t('navigation.next')}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Auto-Save Notification Toast */}
      {showSaveNotification && !pendingReplan && (
        <div
          className="save-notification"
          style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            padding: '12px 16px',
            background: 'rgba(0, 230, 118, 0.9)',
            borderRadius: cssVars.borderRadius.sm,
            color: cssVars.colors.background,
            fontSize: cssVars.fontSizes.sm,
            fontWeight: cssVars.fontWeights.medium,
            boxShadow: cssVars.shadows.lg,
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <span style={{ width: '16px', height: '16px', display: 'flex', alignItems: 'center' }}>
            <Icons.Check />
          </span>
          Gespeichert
        </div>
      )}

      {/* Unsaved Changes Confirmation Dialog */}
      <ConfirmDialog
        isOpen={showSaveDialog}
        onClose={() => setShowSaveDialog(false)}
        onConfirm={() => void handleSaveAndGoBack()}
        title="Änderungen speichern?"
        message="Du hast Änderungen vorgenommen, die noch nicht gespeichert wurden. Was möchtest du tun?"
        confirmText="Speichern"
        cancelText="Abbrechen"
        secondaryAction={{
          text: 'Verwerfen',
          onClick: handleDiscardAndGoBack,
          variant: 'danger',
        }}
      />

      <ConfirmDialog {...wizardConfirm.dialogProps} />

      {/* Slide Animation Styles */}
      <style>{`
        .step-content[data-slide="right"] {
          animation: slideFromRight 250ms ease-out;
        }

        .step-content[data-slide="left"] {
          animation: slideFromLeft 250ms ease-out;
        }

        @keyframes slideFromRight {
          from {
            transform: translateX(30px);
            opacity: 0;
          }
          to {
            transform: translateX(0);
            opacity: 1;
          }
        }

        @keyframes slideFromLeft {
          from {
            transform: translateX(-30px);
            opacity: 0;
          }
          to {
            transform: translateX(0);
            opacity: 1;
          }
        }

        .wizard-footer-actions {
          display: flex;
          gap: ${cssVars.spacing.md};
          justify-content: flex-start;
          flex-wrap: nowrap;
        }

        @media (max-width: 600px) {
          .wizard-footer-actions {
            gap: ${cssVars.spacing.sm};
            justify-content: flex-end;
            flex: 1 1 auto;
            min-width: 0;
          }

          /* Buttons teilen sich die Zeile; „Weiter“ behält durch flex-grow den Vorrang */
          .wizard-footer-actions > button {
            flex: 1 1 auto;
            min-width: 0;
          }
        }
      `}</style>
    </div>
  );
};
