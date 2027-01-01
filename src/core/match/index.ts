/**
 * Barrel-Export der reinen Spiel-Rechenfunktion (B1a). Die App bindet dies
 * erst in PR C ein -- dieser Export existiert für B3a (SQL-Zwilling, dieselben
 * Fixtures) und zukünftige Konsumenten.
 */
export * from './types';
export { isPayloadValid, PAYLOAD_SCHEMAS } from './payloadValidation';
export { applyEvent, initialState } from './applyEvent';
export {
  reduceMatch,
  continueLog,
  applyBatch,
  isSameEventContent,
  type EventResult,
  type ReduceResult,
} from './reduceMatch';
export { bookedScoreMismatch, bookedScoreGap } from './bookedScore';
export { ABANDONMENT_NOTE, goalFactsFor, isAbandonmentReason, type MatchGoalFacts } from './missingGoals';
export { countedScoreFor, removedGoalIds } from './removedGoals';
export { nextRemovedGoals, planRemovedGoals, type GoalChoice, type GoalPicks, type TeamGoalPlan } from './removedGoalsPlan';
export { toServerState, type ServerMatchState } from './serverState';
export {
  activePenalties, elapsedAt, ergaenzenTeams, penaltyRemainingMs, penaltyStatuses, resolvePenalties, runningPenalties,
  type PenaltyGoal, type PenaltyStatus,
} from './penalties';
export { redCardSuspensions, type SperrHinweis, type SuspensionMatchRef } from './suspensions';
export {
  inVerlaengerung, minutenRegeln, regulaereSpielminute, regulaereSpielminuteKurz, spielminute,
  type MinutenEreignis, type MinutenRegeln, type Spielminute, type SpielminuteEingabe, type SpielminutePhase,
} from './spielminute';
export { shootoutWinner } from './handlers/shootout';
export { continueBlockReason, type ContinueBlockReason } from './handlers/reopen';
export { transitions, findTransition, isActorAllowed, type TransitionRow } from './transitions';
export {
  AMENDABLE_EVENT_TYPES,
  DETAIL_FIELDS,
  allowedDetailFields,
  type DetailField,
  type EventDetails,
} from './details';
export { serverRules, type ServerRulesInput } from './client/serverRules';
export {
  cacheColumns,
  type CacheColumns,
  type CacheDecidedBy,
  type CacheLiveState,
  type CacheMatchStatus,
} from './client/cacheColumns';
export { enteredShootoutStatus, type EnteredShootoutStatus } from './shootoutStatus';
