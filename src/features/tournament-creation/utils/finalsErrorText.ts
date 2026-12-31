/**
 * Verständliche Texte zu den Fehlern der Finalrunde (`wizard:finalsError.*`, Record Turniermodi, @TM-176) und der Rat
 * dazu beim Neu-Planen. Der deutsche `message`-Text der Fehler bleibt im Protokoll.
 */
import type { TFunction } from 'i18next';
import { FinalsPlanInvalidError, FinalsTemplateError, type FinalsTemplateTextKey } from '../../../core/generators/finalsTemplates';

export type FinalsSuggestionKey =
  `replan.suggestionFinals.${'assignGroups' | 'chooseFinals' | 'followsLater' | 'roundOf16' | 'placements' | 'moreTeams'}`;

const SUGGESTION: Readonly<Record<FinalsTemplateTextKey, FinalsSuggestionKey>> = {
  groupCountMissing: 'replan.suggestionFinals.assignGroups',
  groupCountMismatch: 'replan.suggestionFinals.assignGroups',
  onlyOneOrTwoGroups: 'replan.suggestionFinals.chooseFinals',
  roundOf16Follows: 'replan.suggestionFinals.roundOf16',
  followsLater: 'replan.suggestionFinals.followsLater',
  winnerMissing: 'replan.suggestionFinals.chooseFinals',
  tooManyPerGroup: 'replan.suggestionFinals.chooseFinals',
  tooManyGroups: 'replan.suggestionFinals.chooseFinals',
  allPlacesTwoGroups: 'replan.suggestionFinals.chooseFinals',
  placementUnknown: 'replan.suggestionFinals.placements',
  placementNeedsSemifinals: 'replan.suggestionFinals.placements',
  placementAfterFourOnly: 'replan.suggestionFinals.placements',
  placementTwoGroups: 'replan.suggestionFinals.placements',
  placementGroupTooSmall: 'replan.suggestionFinals.placements',
  groupTooSmallForField: 'replan.suggestionFinals.moreTeams',
  groupTooSmallTop4: 'replan.suggestionFinals.moreTeams',
};

/** Text zu einem Fehler der Finalrunde; `null` bei jedem anderen Fehler. */
export function finalsErrorText(error: unknown, t: TFunction<'wizard'>): string | null {
  if (error instanceof FinalsTemplateError) {
    return t(`finalsError.${error.textKey}`, { ...error.params });
  }
  if (error instanceof FinalsPlanInvalidError) {
    const details = error.errors.map((entry) => {
      const side = entry.side === undefined ? '' : `, ${t(`finalsError.side.${entry.side}`)}`;
      return `${t(`finalsError.phase.${entry.phase}`)}${side}: ${t(`finalsError.plan.${entry.code}`)}`;
    });
    return t('finalsError.planInvalid', { details: details.join('; ') });
  }
  return null;
}

export function finalsSuggestionKey(error: unknown): FinalsSuggestionKey | null {
  if (error instanceof FinalsTemplateError) {
    return SUGGESTION[error.textKey];
  }
  return error instanceof FinalsPlanInvalidError ? 'replan.suggestionFinals.chooseFinals' : null;
}
