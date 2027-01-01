import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Tournament } from '../../../types/tournament';
import { useToast } from '../../../components/ui/Toast/ToastContext';
import { createRecommendationPlanner } from '../utils/recommendationPlanner';
import { durationText } from '../utils/durationText';
import { recommendationInputKey } from '../utils/recommendationInputKey';
import { useDeferredRun } from './useDeferredRun';
import { useResultFreshness } from './useResultFreshness';
import {
  LockedConstraints,
  Recommendation,
  SmartConfigResult,
  StoredConfig,
  loadStoredConfig,
  saveStoredConfig,
  calculateRecommendation,
  buildConstraintsList,
} from '../utils/smartConfigCalculator';

interface UseSmartConfigProps {
  formData: Partial<Tournament>;
  onApply: (config: SmartConfigResult) => void;
}

interface UseSmartConfigReturn {
  // Panel state
  isOpen: boolean;
  togglePanel: () => void;

  // Time input (two fields)
  hours: number;
  setHours: (hours: number) => void;
  minutes: number;
  setMinutes: (minutes: number) => void;
  availableHours: number; // Computed: hours + minutes/60

  // Recommendation
  recommendation: Recommendation | null;
  /** Festgehaltene Teamzahl passt mit keiner Konfiguration in die Zeit (@W4-022) */
  teamsKeptTimeShort: boolean;
  /** Auch der Vorschlag mit weniger Teams passt nicht in die Zeit (@W4-055) */
  reducedTeamsTimeShort: boolean;
  /** Für diese Eingaben lässt sich kein Spielplan erzeugen */
  noPlan: boolean;
  /** Die Rechnung läuft („Wird berechnet …“) */
  calculating: boolean;
  /** Eingaben nach dem Berechnen geändert: kein Ergebnis mehr, neu berechnen (@W4-056) */
  stale: boolean;
  lastApplied: StoredConfig['lastApplied'];

  // Constraint locks
  lockTeams: boolean;
  setLockTeams: (locked: boolean) => void;
  lockFields: boolean;
  setLockFields: (locked: boolean) => void;
  lockGameDuration: boolean;
  setLockGameDuration: (locked: boolean) => void;
  lockBreakDuration: boolean;
  setLockBreakDuration: (locked: boolean) => void;

  // Constraint values
  constraintTeams: number;
  setConstraintTeams: (value: number) => void;
  constraintFields: number;
  setConstraintFields: (value: number) => void;
  constraintGameDuration: number;
  setConstraintGameDuration: (value: number) => void;
  constraintBreakDuration: number;
  setConstraintBreakDuration: (value: number) => void;

  // Actions
  handleCalculate: () => void;
  handleApply: () => void;
  handleQuickApply: () => void;

  // Derived state
  showTeamsWarning: boolean;
  /** Rückmeldung „Übernommen“ nach Übernehmen, bis Eingaben oder Berechnung sich ändern (@W4-022) */
  applied: boolean;
}

/** Setter, der vor jeder Änderung `onChange` aufruft (Rückmeldung „Übernommen“ zurücksetzen). */
function withApplyReset<T>(set: (value: T) => void, onChange: () => void): (value: T) => void {
  return (value: T) => {
    onChange();
    set(value);
  };
}

/**
 * Hook for Smart Config state and logic
 * Extracted from SmartConfig.tsx for better separation of concerns
 */
export function useSmartConfig({
  formData,
  onApply,
}: UseSmartConfigProps): UseSmartConfigReturn {
  // Panel state
  const [isOpen, setIsOpen] = useState(false);

  // Time input: hours and minutes separately
  const storedHours = loadStoredConfig().lastHours;
  const [hours, setHoursState] = useState(() => Math.floor(storedHours));
  const [minutes, setMinutesState] = useState(() => Math.round((storedHours % 1) * 60));

  // Computed available hours for calculations
  const availableHours = hours + minutes / 60;

  // Setters with validation
  // Eingaben des Nutzers setzen die Rückmeldung „Übernommen“ zurück (@W4-022).
  // Der Sync aus formData darf das nicht (Wizard schreibt nach Übernehmen zurück).
  const setHours = (value: number) => {
    setApplied(false);
    setHoursState(Math.max(0, Math.min(12, value)));
  };
  const setMinutes = (value: number) => {
    setApplied(false);
    setMinutesState(Math.max(0, Math.min(59, value)));
  };

  const [recommendation, setRecommendation] = useState<Recommendation | null>(null);
  const [teamsKeptTimeShort, setTeamsKeptTimeShort] = useState(false);
  const [reducedTeamsTimeShort, setReducedTeamsTimeShort] = useState(false);
  const [noPlan, setNoPlan] = useState(false);
  const { pending: calculating, run, cancel } = useDeferredRun();
  const { t } = useTranslation('wizard');
  const [applied, setApplied] = useState(false);
  const [lastApplied, setLastApplied] = useState<StoredConfig['lastApplied']>(
    () => loadStoredConfig().lastApplied
  );

  // Constraint locks
  const [lockTeams, setLockTeamsState] = useState(true); // Teams locked by default
  const [lockFields, setLockFieldsState] = useState(false);
  const [lockGameDuration, setLockGameDurationState] = useState(false);
  const [lockBreakDuration, setLockBreakDurationState] = useState(false);

  // Constraint values (use current form values as defaults)
  const [constraintTeams, setConstraintTeamsState] = useState(formData.numberOfTeams ?? 6);
  const [constraintFields, setConstraintFieldsState] = useState(formData.numberOfFields ?? 1);
  const [constraintGameDuration, setConstraintGameDurationState] = useState(
    formData.groupPhaseGameDuration ?? 10
  );
  const [constraintBreakDuration, setConstraintBreakDurationState] = useState(
    formData.groupPhaseBreakDuration ?? 2
  );

  // Nutzer-Setter für Sperren und Festwerte: setzen die Rückmeldung zurück
  const resetApplied = () => setApplied(false);
  const setLockTeams = withApplyReset(setLockTeamsState, resetApplied);
  const setLockFields = withApplyReset(setLockFieldsState, resetApplied);
  const setLockGameDuration = withApplyReset(setLockGameDurationState, resetApplied);
  const setLockBreakDuration = withApplyReset(setLockBreakDurationState, resetApplied);
  const setConstraintTeams = withApplyReset(setConstraintTeamsState, resetApplied);
  const setConstraintFields = withApplyReset(setConstraintFieldsState, resetApplied);
  const setConstraintGameDuration = withApplyReset(setConstraintGameDurationState, resetApplied);
  const setConstraintBreakDuration = withApplyReset(setConstraintBreakDurationState, resetApplied);

  // Toast for warnings
  const { showWarning } = useToast();

  // Sync constraint values with formData when it changes
  // (Rohe Setter, damit der Sync die Rückmeldung „Übernommen“ nicht zurücksetzt)
  useEffect(() => {
    setConstraintTeamsState(formData.numberOfTeams ?? 6);
    setConstraintFieldsState(formData.numberOfFields ?? 1);
    setConstraintGameDurationState(formData.groupPhaseGameDuration ?? 10);
    setConstraintBreakDurationState(formData.groupPhaseBreakDuration ?? 2);
  }, [
    formData.numberOfTeams,
    formData.numberOfFields,
    formData.groupPhaseGameDuration,
    formData.groupPhaseBreakDuration,
  ]);

  // Save hours and constraints to localStorage when changed
  useEffect(() => {
    const stored = loadStoredConfig();
    const constraints: LockedConstraints = {};
    if (lockTeams) {constraints.teams = constraintTeams;}
    if (lockFields) {constraints.fields = constraintFields;}
    if (lockGameDuration) {constraints.gameDuration = constraintGameDuration;}
    if (lockBreakDuration) {constraints.breakDuration = constraintBreakDuration;}

    saveStoredConfig({ ...stored, lastHours: availableHours, lastConstraints: constraints });
  }, [
    availableHours,
    lockTeams,
    lockFields,
    lockGameDuration,
    lockBreakDuration,
    constraintTeams,
    constraintFields,
    constraintGameDuration,
    constraintBreakDuration,
  ]);

  // Build constraints object
  const getConstraints = useCallback((): LockedConstraints => {
    const constraints: LockedConstraints = {};
    if (lockTeams) {constraints.teams = constraintTeams;}
    if (lockFields) {constraints.fields = constraintFields;}
    if (lockGameDuration) {constraints.gameDuration = constraintGameDuration;}
    if (lockBreakDuration) {constraints.breakDuration = constraintBreakDuration;}
    return constraints;
  }, [
    lockTeams,
    lockFields,
    lockGameDuration,
    lockBreakDuration,
    constraintTeams,
    constraintFields,
    constraintGameDuration,
    constraintBreakDuration,
  ]);

  const inputKey = recommendationInputKey(formData, availableHours, getConstraints());
  const { stale: inputsChanged, claim, clear, adoptNext } = useResultFreshness(inputKey);
  const stale = inputsChanged && !calculating;

  const handleCalculate = useCallback(() => {
    clear();
    setApplied(false);
    setRecommendation(null);
    setTeamsKeptTimeShort(false);
    setReducedTeamsTimeShort(false);
    setNoPlan(false);
    const constraints = getConstraints();
    const teamsToUse = lockTeams ? constraintTeams : (formData.numberOfTeams ?? 6);
    run(() => {
      // Während des Wartens geänderte Eingaben: nicht rechnen, nur „neu berechnen“ zeigen
      if (!claim(inputKey)) {return;}
      const planner = createRecommendationPlanner(formData);
      const result = calculateRecommendation(availableHours, teamsToUse, constraints, planner);
      if (result.constraintsImpossible) {
        showWarning(t('smartConfig.constraintsImpossible', {
          // die Mindestzeit gilt für die eingestellte Felderzahl, auch ohne Haken (@W4-058)
          constraints: buildConstraintsList({ fields: planner.entered.fields, ...constraints }).join(', '),
          needed: durationText(t, Math.round((result.minRequiredHours ?? 0) * 60)),
          available: durationText(t, Math.round(availableHours * 60)),
        }));
        return;
      }
      setRecommendation(result.recommendation);
      setTeamsKeptTimeShort(result.teamsKeptTimeShort === true);
      setReducedTeamsTimeShort(result.reducedTeamsTimeShort === true);
      setNoPlan(result.noPlan === true);
    });
  }, [
    getConstraints,
    lockTeams,
    constraintTeams,
    formData,
    availableHours,
    showWarning,
    run,
    t,
    inputKey,
    claim,
    clear,
  ]);

  const handleApply = useCallback(() => {
    if (!recommendation) {return;}

    const config: SmartConfigResult = {
      numberOfTeams: recommendation.teams,
      numberOfFields: recommendation.fields,
      groupPhaseGameDuration: recommendation.gameDuration,
      groupPhaseBreakDuration: recommendation.breakDuration,
    };

    onApply(config);
    adoptNext(); // das eigene „Übernehmen“ zählt nicht als Änderung
    setApplied(true);

    // Save applied config to localStorage
    const appliedConfig = {
      teams: recommendation.teams,
      fields: recommendation.fields,
      gameDuration: recommendation.gameDuration,
      breakDuration: recommendation.breakDuration,
    };
    saveStoredConfig({ lastHours: availableHours, lastApplied: appliedConfig });
    setLastApplied(appliedConfig);

    // Solange die Zeit nicht reicht, bleibt die Empfehlung mit Hinweis sichtbar (@W4-022, @W4-055)
    if (teamsKeptTimeShort || reducedTeamsTimeShort) {
      return;
    }
    setIsOpen(false);
    setRecommendation(null);
  }, [recommendation, onApply, availableHours, teamsKeptTimeShort, reducedTeamsTimeShort, adoptNext]);

  const handleQuickApply = useCallback(() => {
    if (!lastApplied) {return;}

    onApply({
      numberOfTeams: lastApplied.teams,
      numberOfFields: lastApplied.fields,
      groupPhaseGameDuration: lastApplied.gameDuration,
      groupPhaseBreakDuration: lastApplied.breakDuration,
    });
  }, [lastApplied, onApply]);

  const togglePanel = useCallback(() => {
    const newIsOpen = !isOpen;
    setIsOpen(newIsOpen);
    if (newIsOpen) {
      handleCalculate();
    } else {
      cancel();
    }
  }, [isOpen, handleCalculate, cancel]);

  // Derived: Alternative zur Wizard-Teamzahl nur, wenn die Teamzahl frei ist (@W4-022).
  // Bei festgehaltener Teamzahl wurde nicht mit der Wizard-Zahl gerechnet.
  const showTeamsWarning =
    !stale &&
    recommendation !== null &&
    !reducedTeamsTimeShort &&
    !lockTeams &&
    recommendation.teams < (formData.numberOfTeams ?? 6);

  return {
    isOpen,
    togglePanel,
    hours,
    setHours,
    minutes,
    setMinutes,
    availableHours,
    // Überholtes wird nicht angezeigt und lässt sich nicht übernehmen (@W4-056)
    recommendation: stale ? null : recommendation,
    teamsKeptTimeShort: !stale && teamsKeptTimeShort,
    reducedTeamsTimeShort: !stale && reducedTeamsTimeShort,
    noPlan: !stale && noPlan,
    calculating,
    stale,
    lastApplied,
    lockTeams,
    setLockTeams,
    lockFields,
    setLockFields,
    lockGameDuration,
    setLockGameDuration,
    lockBreakDuration,
    setLockBreakDuration,
    constraintTeams,
    setConstraintTeams,
    constraintFields,
    setConstraintFields,
    constraintGameDuration,
    setConstraintGameDuration,
    constraintBreakDuration,
    setConstraintBreakDuration,
    handleCalculate,
    handleApply,
    handleQuickApply,
    showTeamsWarning,
    applied: applied && !stale,
  };
}
