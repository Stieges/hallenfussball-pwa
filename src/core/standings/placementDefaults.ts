/**
 * Reihenfolge bei Punktgleichheit – Voreinstellung für private Hallenturniere nach BFV Teil 3 § 20 (13)
 * (Record `2026-09-27_wizard-regelinhalte`, @W2A-046): Punkte, direkter Vergleich, Tordifferenz, erzielte Tore.
 * Ohne `label`: die Anzeige löst über `id` gegen i18n auf (core ohne React).
 */
import type { PlacementCriterion, Tournament } from '../../types/tournament';

export const DEFAULT_PLACEMENT_LOGIC: readonly Readonly<PlacementCriterion>[] = Object.freeze([
  Object.freeze({ id: 'points', enabled: true }),
  Object.freeze({ id: 'directComparison', enabled: true }),
  Object.freeze({ id: 'goalDifference', enabled: true }),
  Object.freeze({ id: 'goalsFor', enabled: true }),
]);

/** Frische, veränderbare Kopie der Voreinstellung (für neue Turniere, Import, Vorlagen). */
export const defaultPlacementLogic = (): PlacementCriterion[] => DEFAULT_PLACEMENT_LOGIC.map((c) => ({ ...c }));

/** Leere oder fehlende Liste ⇒ Voreinstellung (Befund C-WERTUNG-LEER); sonst die gespeicherte Liste. */
export const effectivePlacementLogic = (list: readonly PlacementCriterion[] | null | undefined): PlacementCriterion[] =>
  list === null || list === undefined || list.length === 0 ? defaultPlacementLogic() : [...list];

/**
 * „Punkte“ bleibt immer an (@W2A-084): ausgeschaltet ⇒ an gleicher Stelle eingeschaltet, fehlt ⇒ an erster Stelle ergänzt.
 * Nur für Wege, auf denen ein Turnier entsteht oder noch Entwurf ist (Assistent, Import). Bewusst nicht Teil von
 * `effectivePlacementLogic`: die träfe auch festgelegte und abgeschlossene Turniere.
 */
export const withPointsAlwaysOn = (list: readonly PlacementCriterion[] | null | undefined): PlacementCriterion[] => {
  const logic = effectivePlacementLogic(list);
  return logic.some((c) => c.id === 'points')
    ? logic.map((c) => (c.id === 'points' ? { ...c, enabled: true } : c))
    : [{ id: 'points', enabled: true }, ...logic];
};

/**
 * Das Turnier, wie der Assistent es zum Bearbeiten übernimmt: Nur ein Entwurf wird angeglichen. Ein festgelegtes,
 * abgeschlossenes oder schon einmal freigegebenes Turnier (`publishedAt`) bleibt, wie es ist (@W2A-084).
 */
export const openedInWizard = <T extends Pick<Tournament, 'status' | 'publishedAt' | 'placementLogic'>>(tournament: T): T =>
  tournament.status === 'draft' && !tournament.publishedAt
    ? { ...tournament, placementLogic: withPointsAlwaysOn(tournament.placementLogic) }
    : tournament;
