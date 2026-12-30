/**
 * useScheduleEditActions – Änderungen am Spielplan: Tauschen, Schiedsrichter, Feld, neu verteilen, zurücksetzen.
 *
 * Im Bearbeiten-Modus landet alles im Entwurf (`useScheduleDraft`, @ZP-101). Außerhalb davon gibt es nur noch den
 * Block „Manuelle Schiedsrichter-Zuweisung“: Auswahl und „Zuteilung zurücksetzen“ speichern dort sofort (@W3-011, @W3-034).
 * Angepfiffene Spiele (läuft, Halbzeit, beendet) ändern weder Platz noch Feld noch Schiedsrichter (@ZP-093).
 */
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { Tournament } from '../../../types/tournament';
import { useConfirmDialog, type ConfirmDialogProps } from '../../../components/ui/ConfirmDialog';
import { isStartedMatch } from '../../schedule-editor/utils/startedGuard';
import { redistributeFields } from '../../schedule-editor/utils/autoReassign';
import { applyDraftSteps, blockedMovePhase, diffStep, fieldStep, refereeStep, swapPhaseOf, swapStep, type DraftStep } from '../schedule-draft/draftSteps';
import { matchNumberLookup } from '../schedule-draft/draftTexts';
import { redistributeOpenReferees } from '../schedule-draft/refereeRedistribution';
import { conflictsOf, type ScheduleDraftControls } from './useScheduleDraft';

interface UseScheduleEditActionsOptions {
  /** gespeichertes Turnier */
  tournament: Tournament;
  draft: ScheduleDraftControls;
  onTournamentUpdate: (tournament: Tournament) => void;
  showSuccess: (message: string) => void;
  showWarning: (message: string) => void;
}

export interface ScheduleEditActions {
  /** `false` = abgelehnt (angepfiffenes Spiel beteiligt, @ZP-093) */
  handleMatchSwap: (matchId1: string, matchId2: string) => boolean;
  handleRedistributeSR: () => void;
  handleRedistributeFields: () => void;
  handleRefereeAssignment: (matchId: string, refereeNumber: number | null) => void;
  handleResetRefereeAssignments: () => void;
  handleFieldChange: (matchId: string, fieldNumber: number) => void;
  /** Raster: das geänderte Turnier wird zum Schritt im Entwurf */
  handleGridChange: (next: Tournament) => void;
  /** Spiele, die angepfiffen sind (gesperrt für Schiedsrichter, Feld, Platz) */
  lockedMatchIds: ReadonlySet<string>;
  /** Rückfrage „n Spiele wurden von Hand zugeteilt – trotzdem neu verteilen?“ (@W3-035) */
  overwriteDialogProps: ConfirmDialogProps;
}

/** Gehören alle Spiele zur selben Phase (Gruppenphase bzw. Finalrunde)? */
function samePhase(t: Tournament, ids: readonly string[]): boolean {
  return new Set(t.matches.filter((m) => ids.includes(m.id)).map(swapPhaseOf)).size <= 1;
}

/** Noch nicht angepfiffene Spiele ohne Schiedsrichter; bei „Teams pfeifen“ bauartbedingt ohne Aussage. */
function openRefereeCount(t: Tournament): number {
  if (t.refereeConfig?.mode !== 'organizer') { return 0; }
  return t.matches.filter((m) => !m.referee && !isStartedMatch(m) && m.matchStatus !== 'skipped').length;
}

export function useScheduleEditActions({ tournament, draft, onTournamentUpdate, showSuccess, showWarning }: UseScheduleEditActionsOptions): ScheduleEditActions {
  const { t } = useTranslation('tournament');
  const { t: tWizard } = useTranslation('wizard'); // Wortlaut der Vorschau
  const { isEditing, draftTournament, addStep } = draft;
  const working = isEditing ? draftTournament : tournament;
  const overwrite = useConfirmDialog({ title: t('draft.overwriteTitle'), message: '', variant: 'warning', confirmText: t('draft.overwriteConfirm'), cancelText: t('draft.overwriteCancel') });
  const askOverwrite = overwrite.confirm;

  const lockedMatchIds = useMemo(() => new Set(working.matches.filter(isStartedMatch).map((m) => m.id)), [working.matches]);

  /** Außerhalb des Bearbeiten-Modus: sofort speichern (nur Block „Manuelle Schiedsrichter-Zuweisung“). */
  const applyNow = useCallback((step: DraftStep) => {
    const result = applyDraftSteps(tournament, [step]);
    if (result.appliedSteps > 0) { onTournamentUpdate({ ...result.tournament, updatedAt: new Date().toISOString() }); }
    return result.appliedSteps > 0;
  }, [tournament, onTournamentUpdate]);

  const handleMatchSwap = useCallback((matchId1: string, matchId2: string): boolean => {
    if (!isEditing) { return false; }
    if (lockedMatchIds.has(matchId1) || lockedMatchIds.has(matchId2)) {
      showWarning(t('schedule.startedLocked'));
      return false;
    }
    if (!samePhase(working, [matchId1, matchId2])) { showWarning(t('draft.samePhaseOnly')); return false; } // @ZP-107
    if (!addStep(swapStep(working, matchId1, matchId2))) { return false; }
    const numberOf = matchNumberLookup(working.matches);
    showSuccess(t('actions.matchesSwapped', { match1: numberOf(matchId1), match2: numberOf(matchId2) }));
    return true;
  }, [isEditing, lockedMatchIds, working, addStep, showSuccess, showWarning, t]);

  const handleRedistributeSR = useCallback(() => {
    if (!isEditing) { return; }
    const { step, overwrittenManualIds } = redistributeOpenReferees(working);
    // Bleiben Spiele offen, ist es ein Hinweis statt eines Erfolgs und nennt die Zahl (@W3-046)
    if (!step) {
      const open = openRefereeCount(working);
      if (open === 0) { showSuccess(t('actions.refereesAlreadyOptimal')); } else { showWarning(t('actions.refereesNoMore', { count: open })); }
      return;
    }
    const add = () => {
      addStep(step);
      const done = t('actions.refereesRedistributed', { count: step.patches.length });
      const open = openRefereeCount(applyDraftSteps(working, [step]).tournament);
      if (open === 0) { showSuccess(done); } else { showWarning(`${done}. ${tWizard('refereeOpen', { count: open })}`); }
    };
    if (overwrittenManualIds.length === 0) { add(); return; }
    // @W3-035: Handarbeit geht nicht still verloren
    void askOverwrite({ message: t('draft.overwriteManual', { count: overwrittenManualIds.length }) }).then((ok) => { if (ok) { add(); } });
  }, [isEditing, working, addStep, askOverwrite, showSuccess, showWarning, t, tWizard]);

  const handleRedistributeFields = useCallback(() => {
    if (!isEditing) { return; }
    const { changes } = redistributeFields(working.matches, working.numberOfFields);
    if (changes.length === 0) { showSuccess(t('actions.fieldsAlreadyOptimal')); return; }
    addStep({ kind: 'redistributeFields', atomic: false, patches: changes.map((c) => ({ matchId: c.matchId, field: c.newValue as number, from: { field: working.matches.find((m) => m.id === c.matchId)?.field } })) });
    showSuccess(t('actions.fieldsRedistributed', { count: changes.length }));
  }, [isEditing, working, addStep, showSuccess, t]);

  const handleRefereeAssignment = useCallback((matchId: string, refereeNumber: number | null) => {
    if (lockedMatchIds.has(matchId)) { showWarning(t('schedule.refereeLocked')); return; }
    const step = refereeStep(working, matchId, refereeNumber);
    if (!step) { return; }
    if (isEditing) { addStep(step); } else { applyNow(step); }
  }, [lockedMatchIds, working, isEditing, addStep, applyNow, showWarning, t]);

  // @W3-034: nach der Rückfrage (im Block) die Schiedsrichter der offenen Spiele nach den Regeln neu verteilen
  const handleResetRefereeAssignments = useCallback(() => {
    const { step } = redistributeOpenReferees(working, 'resetReferees');
    if (!step) { showSuccess(t('actions.refereesAlreadyOptimal')); return; }
    if (isEditing) { addStep(step); } else { applyNow(step); }
    showSuccess(t('actions.refereesReset'));
  }, [working, isEditing, addStep, applyNow, showSuccess, t]);

  const handleFieldChange = useCallback((matchId: string, fieldNumber: number) => {
    if (lockedMatchIds.has(matchId)) { showWarning(t('schedule.startedLocked')); return; }
    const step = fieldStep(working, matchId, fieldNumber);
    if (isEditing) { addStep(step); return; }
    if (!step) { return; }
    // Direkt am Spiel (Aktionsmenü, @SL-193): sofort speichern, aber nie mit einem neuen Konflikt (zwei Spiele auf einem Feld)
    const before = new Set(conflictsOf(tournament, tournament.matches).map((c) => c.id));
    const fresh = conflictsOf(tournament, applyDraftSteps(tournament, [step]).tournament.matches).filter((c) => !before.has(c.id));
    if (fresh.length > 0) { showWarning(t('schedule.fieldConflict', { message: fresh[0].message })); return; }
    applyNow(step);
  }, [lockedMatchIds, isEditing, working, tournament, addStep, applyNow, showWarning, t]);

  const handleGridChange = useCallback((next: Tournament) => {
    if (!isEditing) { return; }
    const step = diffStep(working.matches, next.matches);
    // @ZP-107: ein Ablegen, das Spiele verschiedener Phasen tauscht, tauscht nichts
    if (step && !samePhase(working, step.patches.map((p) => p.matchId))) { showWarning(t('draft.samePhaseOnly')); return; }
    // @ZP-115: ein einzelnes Spiel auf einen freien Platz einer anderen Phase gezogen: nichts verschoben
    const [only] = step?.patches.length === 1 ? step.patches : [];
    const blocked = only?.scheduledTime ? blockedMovePhase(working.matches, only.matchId, only.scheduledTime) : null;
    if (blocked) { showWarning(t(blocked === 'group' ? 'draft.groupStaysInGroupPhase' : 'draft.finalsStayInFinals')); return; }
    addStep(step);
  }, [isEditing, working, addStep, showWarning, t]);

  return {
    handleMatchSwap,
    handleRedistributeSR,
    handleRedistributeFields,
    handleRefereeAssignment,
    handleResetRefereeAssignments,
    handleFieldChange,
    handleGridChange,
    lockedMatchIds,
    overwriteDialogProps: overwrite.dialogProps,
  };
}
