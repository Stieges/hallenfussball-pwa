/**
 * useTournamentWizard Hook
 *
 * Manages wizard state and navigation for tournament creation.
 * Extracted from TournamentCreationScreen to reduce component complexity.
 * Refactored to use TournamentCreationService for business logic.
 */

import { useState, useCallback, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { ConfirmFn } from '../components/ui/ConfirmDialog';
import { Tournament, TournamentType, PlacementCriterion } from '../types/tournament';
import { countMatchesWithResults, deleteTeamSafely } from '../utils/teamHelpers';
import { TournamentCreationService } from '../core/services/TournamentCreationService';
import { openedInWizard } from '../core/standings/placementDefaults';
import { applyFollowedFinals, type FinalsNotice } from '../features/tournament-creation/model/finalsSelection';
import { withGroupCount } from '../core/models/groupAssignment';
import { followRefereeDefault } from '../core/models/refereeDefault';
import { useRepository } from './useRepository';
import { useResultsReset } from '../features/tournament-admin/hooks/useResultsReset';
import { generateTeamId } from '../utils/idGenerator';

export interface WizardState {
  step: number;
  formData: Partial<Tournament>;
  visitedSteps: Set<number>;
  stepErrors: Record<number, string[]>;
  scheduleError: string | null;
}

export interface WizardActions {
  setStep: (step: number) => void;
  setFormData: React.Dispatch<React.SetStateAction<Partial<Tournament>>>;
  setVisitedSteps: React.Dispatch<React.SetStateAction<Set<number>>>;
  setStepErrors: React.Dispatch<React.SetStateAction<Record<number, string[]>>>;
  setScheduleError: (error: string | null) => void;
  updateForm: <K extends keyof Tournament>(field: K, value: Tournament[K]) => void;
  handleStepChange: (newStep: number) => void;
  handleNavigateToStep: (targetStep: number) => void;
  canGoNext: () => boolean;
  canNavigateToStep: (targetStep: number) => boolean;
  validateStep: (stepNumber: number) => string[];
}

export interface TeamActions {
  addTeam: () => void;
  removeTeam: (id: string) => void;
  updateTeam: (id: string, updates: Partial<Tournament['teams'][0]>) => void;
}

export interface PlacementActions {
  movePlacementLogic: (index: number, direction: number) => void;
  togglePlacementLogic: (index: number) => void;
  reorderPlacementLogic: (newOrder: PlacementCriterion[]) => void;
}

export interface TournamentTypeActions {
  handleTournamentTypeChange: (newType: TournamentType) => void;
  handleResetTournament: () => void;
}

export interface UseTournamentWizardReturn {
  // State
  step: number;
  formData: Partial<Tournament>;
  visitedSteps: Set<number>;
  stepErrors: Record<number, string[]>;
  scheduleError: string | null;
  hasResults: boolean;
  lastSavedDataRef: React.RefObject<string>;

  /** @TM-177: Meldung, wenn der Assistent die Finalrunde selbst umgestellt hat. Nicht Teil des Turniers. */
  finalsNotice: FinalsNotice | null;

  // Actions
  setStep: (step: number) => void;
  setFormData: React.Dispatch<React.SetStateAction<Partial<Tournament>>>;
  setScheduleError: (error: string | null) => void;
  updateForm: <K extends keyof Tournament>(field: K, value: Tournament[K]) => void;
  handleStepChange: (newStep: number, saveCallback?: () => void) => void;
  handleNavigateToStep: (targetStep: number, saveCallback?: () => void, warningCallback?: (msg: string) => void) => void;
  canGoNext: () => boolean;
  canNavigateToStep: (targetStep: number) => boolean;
  validateStep: (stepNumber: number) => string[];

  // Team Actions
  addTeam: () => void;
  removeTeam: (id: string) => void;
  updateTeam: (id: string, updates: Partial<Tournament['teams'][0]>) => void;

  // Placement Actions
  movePlacementLogic: (index: number, direction: number) => void;
  togglePlacementLogic: (index: number) => void;
  reorderPlacementLogic: (newOrder: PlacementCriterion[]) => void;

  // Tournament Type Actions
  handleTournamentTypeChange: (newType: TournamentType) => void;
  handleResetTournament: () => void;

  // Draft Creation
  createDraftTournament: () => Tournament;

  // Persistence
  saveDraft: () => Promise<Tournament>;
  publishTournament: (override?: Partial<Tournament>) => Promise<Tournament>;
}

/**
 * @param askConfirm Rückfrage im Dialog der App (@OB-017): Der Hook zeigt selbst nichts an, der Bildschirm
 *   rendert den Dialog. Nie ein Fenster des Browsers.
 */
export function useTournamentWizard(
  existingTournament: Tournament | undefined,
  askConfirm: ConfirmFn
): UseTournamentWizardReturn {
  const { t } = useTranslation('wizard');
  // Get auth-aware repository (Supabase for authenticated, localStorage for guests)
  const repository = useRepository();
  const resultsReset = useResultsReset(); // A-10 (@FU-090, L1, L8)

  // Create service with the repository (recreates if repository changes)
  const creationService = useMemo(
    () => new TournamentCreationService(repository),
    [repository]
  );

  // Initial step from existing tournament (draft restoration)
  const initialStep = existingTournament?.lastVisitedStep ?? 1;

  // Initialize visited steps
  const initialVisitedSteps = useMemo(() => {
    const steps = new Set<number>();
    const hasExistingData = existingTournament && (
      existingTournament.teams.length > 0 ||
      existingTournament.matches.length > 0 ||
      existingTournament.title
    );

    if (hasExistingData) {
      for (let i = 1; i <= 6; i++) {
        steps.add(i);
      }
    } else {
      for (let i = 1; i <= initialStep; i++) {
        steps.add(i);
      }
    }
    return steps;
  }, [existingTournament, initialStep]);

  // State
  const [step, setStep] = useState(initialStep);
  // @W2A-084: in einem Entwurf steht „Punkte“ wieder an; das ist der geöffnete Stand, nicht schon eine Änderung
  const [opened] = useState(() => existingTournament && openedInWizard(existingTournament));
  // Use Service to create default draft if no existing tournament
  const [formData, setFormData] = useState<Partial<Tournament>>(
    opened ?? creationService.createNewTournament()
  );
  const [visitedSteps, setVisitedSteps] = useState<Set<number>>(initialVisitedSteps);
  const [stepErrors, setStepErrors] = useState<Record<number, string[]>>({});
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [finalsNotice, setFinalsNotice] = useState<FinalsNotice | null>(null);
  // @W5-039: ein geöffnetes Turnier gilt als gespeichert, bis etwas geändert wird -- Öffnen, „Weiter“ ohne Änderung und
  // Schließen des Tabs erzeugen keinen Schreibauftrag. Ein neues Turnier (nichts geöffnet) beginnt leer und speichert beim ersten Inhalt.
  const [openedSnapshot] = useState(() => (opened ? JSON.stringify(opened) : ''));
  const lastSavedDataRef = useRef<string>(openedSnapshot);

  // Check if tournament has results
  const hasResults = useMemo(() => {
    if (!formData.matches || formData.matches.length === 0) { return false; }
    return countMatchesWithResults(formData.matches) > 0;
  }, [formData.matches]);

  // Update form data
  const updateForm = useCallback(<K extends keyof Tournament>(field: K, value: Tournament[K]) => {
    if (field === 'finalsConfig') { setFinalsNotice(null); } // eigene Wahl: die Meldung ist erledigt
    setFormData((prev) => {
      // @GB-016: eine neue Gruppenzahl löst die Einteilung auf
      const updated = field === 'numberOfGroups' ? withGroupCount(prev, value as number) : { ...prev, [field]: value };

      // @W3-047: die unveränderte Schiedsrichter-Vorgabe folgt der Feldzahl; ein festgelegtes Turnier bleibt
      if (field === 'numberOfFields' && prev.status !== 'published' && prev.refereeConfig) {
        updated.refereeConfig = followRefereeDefault(prev.refereeConfig, prev.numberOfFields, value as number);
      }

      // When switching to roundRobin, remove group assignments from teams – und die Gruppen selbst (@ZM-181: eine Gruppe, keine A/B)
      if (field === 'groupSystem' && value === 'roundRobin') {
        updated.groups = undefined;
        if (prev.teams) {
          updated.teams = prev.teams.map((team) => {
            const { group: _group, ...teamWithoutGroup } = team;
            return teamWithoutGroup;
          });
        }
      }

      // @TM-177/@TM-245/@TM-246: die Finalrunde folgt Turnierform, Gruppen- und Teamzahl
      if (field === 'groupSystem' || field === 'numberOfGroups' || field === 'numberOfTeams') {
        const { form, notice } = applyFollowedFinals(prev, updated, field);
        if (notice) { setFinalsNotice(notice); }
        return form;
      }

      return updated;
    });
  }, []);

  // Validate step using Service
  const validateStep = useCallback((stepNumber: number): string[] => {
    return creationService.validateStep(stepNumber, formData);
  }, [creationService, formData]);

  // Can go to next step
  const canGoNext = useCallback((): boolean => {
    // If current step is valid, we can go next
    // Service validation returns array of strings. Empty = valid.
    const errors = creationService.validateStep(step, formData);
    return errors.length === 0;
  }, [creationService, step, formData]);

  // Can navigate to step
  const canNavigateToStep = useCallback((targetStep: number): boolean => {
    if (targetStep <= step) { return true; }
    if (visitedSteps.has(targetStep)) { return true; }

    for (let i = step; i < targetStep; i++) {
      const errors = validateStep(i);
      if (errors.length > 0) {
        setStepErrors(prev => ({ ...prev, [i]: errors }));
        return false;
      }
    }

    return true;
  }, [step, validateStep, visitedSteps]);

  // Handle step change
  const handleStepChange = useCallback((newStep: number, saveCallback?: () => void) => {
    saveCallback?.();

    if (newStep === 6) {
      setScheduleError(null);
    }

    setVisitedSteps(prev => new Set([...prev, newStep]));
    setStep(newStep);
  }, []);

  // Handle navigate to step
  const handleNavigateToStep = useCallback((
    targetStep: number,
    saveCallback?: () => void,
    warningCallback?: (msg: string) => void
  ) => {
    if (!canNavigateToStep(targetStep)) {
      for (let i = step; i < targetStep; i++) {
        const errors = validateStep(i);
        if (errors.length > 0) {
          warningCallback?.(`Bitte fülle alle erforderlichen Felder aus: ${errors.join(', ')}`);
          break;
        }
      }
      return;
    }

    saveCallback?.();
    setVisitedSteps(prev => new Set([...prev, targetStep]));
    setStepErrors(prev => {
      const { [targetStep]: _removed, ...rest } = prev;
      return rest;
    });
    setStep(targetStep);
  }, [canNavigateToStep, step, validateStep]);

  // Team actions
  const addTeam = useCallback(() => {
    const newTeam = {
      id: generateTeamId(),
      name: `Team ${(formData.teams?.length ?? 0) + 1}`,
    };
    updateForm('teams', [...(formData.teams ?? []), newTeam]);
  }, [formData.teams, updateForm]);

  // A-05 Fixrunde 1 (@FU-086): wie `deleteTeamSafely` im TeamsTab. Spiele ohne Ergebnis, die auf das Team zeigen,
  // fallen weg; hat das Team Spiele mit Ergebnis, bleibt es als `isRemoved` stehen. Nie bleibt ein Spiel mit einer
  // gelöschten Team-ID stehen (sonst scheitert das Speichern in der Cloud, ON DELETE SET NULL vs. Slot-Pflicht).
  const removeTeam = useCallback((id: string) => {
    const teams = formData.teams ?? [];
    const matches = formData.matches ?? [];
    if (!teams.some((t) => t.id === id)) { return; }
    const result = deleteTeamSafely({ teams, matches, refereeConfig: formData.refereeConfig }, id);
    if (!result.success) { return; } // @ET-073: die Begründung zeigt der Schritt „Teams“
    updateForm('teams', result.updatedTeams);
    if (result.updatedRefereeConfig !== formData.refereeConfig) {
      updateForm('refereeConfig', result.updatedRefereeConfig); // @W3-057
    }
    if (matches.length > 0) {
      updateForm('matches', result.updatedMatches);
    }
  }, [formData.teams, formData.matches, formData.refereeConfig, updateForm]);

  const updateTeam = useCallback((id: string, updates: Partial<Tournament['teams'][0]>) => {
    updateForm(
      'teams',
      formData.teams?.map((t) => (t.id === id ? { ...t, ...updates } : t)) ?? []
    );
  }, [formData.teams, updateForm]);

  // Placement logic actions
  const movePlacementLogic = useCallback((index: number, direction: number) => {
    if (!formData.placementLogic) { return; }

    const newIndex = index + direction;
    if (newIndex < 0 || newIndex >= formData.placementLogic.length) { return; }

    const newLogic = [...formData.placementLogic];
    [newLogic[index], newLogic[newIndex]] = [newLogic[newIndex], newLogic[index]];
    updateForm('placementLogic', newLogic);
  }, [formData.placementLogic, updateForm]);

  const togglePlacementLogic = useCallback((index: number) => {
    if (!formData.placementLogic) { return; }

    const newLogic = [...formData.placementLogic];
    if (newLogic[index].id === 'points' && newLogic[index].enabled) { return; } // @W2A-084
    newLogic[index] = { ...newLogic[index], enabled: !newLogic[index].enabled };
    updateForm('placementLogic', newLogic);
  }, [formData.placementLogic, updateForm]);

  const reorderPlacementLogic = useCallback((newOrder: PlacementCriterion[]) => {
    updateForm('placementLogic', newOrder);
  }, [updateForm]);

  // Tournament type change
  const applyTournamentType = useCallback((newType: TournamentType) => {
    if (newType === 'bambini') {
      setFormData((prev) => ({
        ...prev,
        tournamentType: newType,
        isKidsTournament: true,
        hideScoresForPublic: true,
        hideRankingsForPublic: true,
        resultMode: 'winLossOnly',
      }));
    } else {
      setFormData((prev) => ({
        ...prev,
        tournamentType: newType,
        isKidsTournament: false,
        hideScoresForPublic: false,
        hideRankingsForPublic: false,
        resultMode: 'goals',
      }));
    }
  }, []);

  const handleTournamentTypeChange = useCallback((newType: TournamentType) => {
    const currentType = formData.tournamentType;

    void (async () => {
      if (currentType && currentType !== newType) {
        const confirmed = await askConfirm({
          title: t('typeSwitch.title'),
          message: t('typeSwitch.message', { type: t(newType === 'classic' ? 'typeSwitch.classic' : 'typeSwitch.bambini') }),
          variant: 'warning',
          confirmText: t('typeSwitch.confirm'),
        });
        if (!confirmed) { return; }
      }
      applyTournamentType(newType);
    })();
  }, [formData.tournamentType, askConfirm, t, applyTournamentType]);


  // Reset tournament -- A-08f3e4 (@FU-090): mit Einträgen nicht ausführen; A-10: Konto-Turnier erst am Server, dann lokal
  const handleResetTournament = useCallback(() => {
    const matches = formData.matches ?? [];
    if (matches.length === 0) { return; }
    void resultsReset.blocks(formData).then(async (blocked) => {
      if (blocked) { return; }
      const resultCount = countMatchesWithResults(matches);
      // @OB-017/@OB-014: gefährliche Rückfrage im Dialog der App, Fokus zuerst auf „Abbrechen“
      const confirmed = await askConfirm({
        title: t('resetTournament.title'),
        message: t('resetTournament.message', { count: resultCount }),
        variant: 'danger',
        confirmText: t('resetTournament.confirm'),
      });
      if (!confirmed) { return; }
      const resetMatches = await resultsReset.reset(formData);
      if (resetMatches) { setFormData(prev => ({ ...prev, matches: resetMatches, updatedAt: new Date().toISOString() })); }
    });
  }, [formData, resultsReset, askConfirm, t]);

  // Create draft tournament
  const createDraftTournament = useCallback((): Tournament => {
    // Delegate to Service
    return creationService.createDraft({
      ...formData,
      lastVisitedStep: step,
    }, existingTournament?.id);
  }, [creationService, formData, existingTournament, step]);

  // Save draft
  const saveDraft = useCallback(async (): Promise<Tournament> => {
    const saved = await creationService.saveDraft({
      ...formData,
      lastVisitedStep: step,
    });
    // @W1-045: Eingaben, die während des Speicherns gemacht wurden, gehen nicht verloren. Übernommen wird nur,
    // was die Person seit dem Start nicht geändert hat; ihre neueren Werte bleiben und der nächste Lauf sichert sie.
    setFormData((current) => {
      if (current === formData) { return saved; }
      const merged: Partial<Tournament> = { ...current };
      for (const key of Object.keys(saved) as (keyof Tournament)[]) {
        if (current[key] === formData[key]) { Object.assign(merged, { [key]: saved[key] }); }
      }
      return merged;
    });
    lastSavedDataRef.current = JSON.stringify(saved);
    return saved;
  }, [creationService, formData, step]);

  // Publish tournament
  const publishTournament = useCallback(async (override?: Partial<Tournament>): Promise<Tournament> => {
    const published = await creationService.publish({
      ...formData,
      ...override,
      lastVisitedStep: step,
    });
    setFormData(published);
    lastSavedDataRef.current = JSON.stringify(published);
    return published;
  }, [creationService, formData, step]);

  return {
    // State
    step,
    formData,
    visitedSteps,
    stepErrors,
    scheduleError,
    finalsNotice,
    hasResults,
    lastSavedDataRef,

    // Actions
    setStep,
    setFormData,
    setScheduleError,
    updateForm,
    handleStepChange,
    handleNavigateToStep,
    canGoNext,
    canNavigateToStep,
    validateStep,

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
  };
}
