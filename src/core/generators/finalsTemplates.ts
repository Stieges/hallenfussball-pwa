/**
 * A-12a – Vorlagen der Finalrunde als Herkunfts-Plan (Record Turniermodi: @TM-002 Zeile 2×4, @TM-004, @TM-005, @TM-142).
 *
 * `buildFinalsTemplate(groupCount, teamsPerGroup, config)` ist der strenge Eingang des Spielplan-Generators: er prüft die
 * Einstellung und liefert die Spiele der Finalrunde mit Herkunft je Seite, Runde (`phase`) und Art (`finalType`). Die
 * Seiten nennen die Gruppe über ihren Platz in der Vorlage („group-a-1st“ = Erster der ersten Gruppe); die echten
 * Gruppen setzt `generatePlayoffSchedule` über `groupIds` ein (C-GENERATOR-HERKUNFT-GRUPPENNAMEN).
 *
 * Sichtbare Fehler statt stiller Annahmen (`FinalsTemplateError`):
 *  - fehlende oder unpassende Gruppenzahl (C-GENERATOR-GRUPPENZAHL-DEFAULT, früher still `?? 2`),
 *  - Platzierungsspiele, die es nicht gibt (nur 3, 5, 7), ohne Halbfinale, Platz 5/7 ohne zweite Gruppe oder mit zu
 *    kleinen Gruppen.
 *
 * Schalter `FINALS_NEW_TEMPLATES_ENABLED` (seit B1.5 an): die Vorlagen der Setzregel; aus wäre der Stand davor (ab 3
 * Gruppen keine Finalrunde, 2 Gruppen mit „top-8“/„top-16“ = Halbfinale). Was das Angebot (`finalsOffers`) nicht hergibt, ist ein Fehler mit Grund.
 * `generatePlayoffMatches` beschreibt nur die Struktur und ist nachsichtig (leere Liste statt Fehler).
 *
 * `assertValidFinalsPlan` prüft die fertig geplante Finalrunde mit `validateFinalsPlan` (A-12b). Beides gilt nur beim
 * Erzeugen bzw. Anlegen; Lesepfade fangen den Fehler ab (siehe `generateFullSchedule`).
 */
import type { FinalsConfig } from '../../types/tournament';
import { finalsOffers, type OfferReason } from './finalsOffer';
import { FINALS_NEW_TEMPLATES_ENABLED } from './finalsSwitches';
import type { GroupSizeInfo } from './playoffGenerator';
import { generatePlayoffDefinitions, type PlayoffMatchDefinition } from './playoffScheduler';
import { formatFinalsPlanError, validateFinalsPlan, type FinalsPlanError, type FinalsPlanGroup, type FinalsPlanMatch } from './validateFinalsPlan';
import { getGroupLabel } from '../../utils/groupHelpers';

export type FinalsTemplateErrorCode =
  | 'GROUP_COUNT_MISSING'
  | 'GROUP_COUNT_MISMATCH'
  | 'GROUPS_NOT_SUPPORTED'
  | 'PLACEMENT_UNKNOWN'
  | 'PLACEMENT_NEEDS_SEMIFINALS'
  | 'PLACEMENT_NEEDS_TWO_GROUPS'
  | 'PLACEMENT_GROUP_TOO_SMALL'
  | 'GROUP_TOO_SMALL';

/** Schlüssel des übersetzten Textes je Fall (`wizard:finalsError.*`); die Oberfläche zeigt nie `message`. */
export type FinalsTemplateTextKey =
  | 'groupCountMissing' | 'groupCountMismatch' | 'onlyOneOrTwoGroups' | 'roundOf16Follows' | 'followsLater' | 'winnerMissing'
  | 'tooManyPerGroup' | 'tooManyGroups' | 'allPlacesTwoGroups' | 'placementUnknown' | 'placementNeedsSemifinals'
  | 'placementAfterFourOnly' | 'placementTwoGroups' | 'placementGroupTooSmall' | 'groupTooSmallForField' | 'groupTooSmallTop4';

/** Die Einstellung der Finalrunde lässt sich so nicht erzeugen; `message` ist für das Protokoll (Stelle und Grund). */
export class FinalsTemplateError extends Error {
  readonly code: FinalsTemplateErrorCode;
  readonly textKey: FinalsTemplateTextKey;
  readonly params: Readonly<Record<string, number>>;

  constructor(code: FinalsTemplateErrorCode, textKey: FinalsTemplateTextKey, message: string, params: Record<string, number> = {}) {
    super(message);
    this.name = 'FinalsTemplateError';
    this.code = code;
    this.textKey = textKey;
    this.params = params;
  }
}

/** Die fertig geplante Finalrunde hat eine fehlerhafte Herkunft (`validateFinalsPlan`, @TM-013/@TM-002). */
export class FinalsPlanInvalidError extends Error {
  readonly errors: readonly FinalsPlanError[];

  constructor(errors: readonly FinalsPlanError[]) {
    super(`Finalrunde fehlerhaft: ${errors.map(formatFinalsPlanError).join('; ')}`);
    this.name = 'FinalsPlanInvalidError';
    this.errors = errors;
  }
}

/** Plätze, die als Platzierungsspiel wählbar sind (@TM-004). */
export const SELECTABLE_PLACEMENTS: readonly number[] = [3, 5, 7];

/** Höchste Gruppenzahl, solange der Schalter der neuen Vorlagen aus ist (MVP: 1 und 2 Gruppen). */
const MAX_TEMPLATE_GROUPS = 2;

/** Teams je Gruppe, die ein Spiel um Platz 5 bzw. 7 braucht (Dritte bzw. Vierte beider Gruppen). */
const MIN_TEAMS_FOR_PLACE: Readonly<Record<number, number>> = { 5: 3, 7: 4 };

function checkGroupCount(groupCount: number | undefined, teamsPerGroup: readonly number[]): number {
  if (groupCount === undefined) {
    throw new FinalsTemplateError('GROUP_COUNT_MISSING', 'groupCountMissing', 'Die Gruppenzahl fehlt – die Finalrunde lässt sich nicht erzeugen.');
  }
  if (groupCount !== teamsPerGroup.length) {
    throw new FinalsTemplateError(
      'GROUP_COUNT_MISMATCH', 'groupCountMismatch',
      `Die Gruppenzahl (${groupCount}) passt nicht zu den Gruppen der Teams (${teamsPerGroup.length}).`,
      { groups: groupCount, actual: teamsPerGroup.length },
    );
  }
  return groupCount;
}

/** Heutiger Stand, solange die neuen Vorlagen gesperrt sind: höchstens 2 Gruppen, „top-8“/„top-16“ bei 2 Gruppen = „top-4“. */
function lockedConfig(config: FinalsConfig, groupCount: number): FinalsConfig {
  if (groupCount > MAX_TEMPLATE_GROUPS) {
    throw new FinalsTemplateError(
      'GROUPS_NOT_SUPPORTED', 'onlyOneOrTwoGroups',
      `Eine Finalrunde gibt es nur für 1 oder 2 Gruppen (eingestellt: ${groupCount}).`,
      { groups: groupCount },
    );
  }
  return groupCount === 2 && (config.preset === 'top-8' || config.preset === 'top-16') ? { ...config, preset: 'top-4' } : config;
}

/** Warum eine Wahl nicht angeboten wird (`finalsOffers`), als Fehler für Menschen (auch für die Begründung im Assistenten). */
export function offerError(reason: OfferReason, teams: number, groups: number): FinalsTemplateError {
  switch (reason) {
    case 'notYetAvailable':
      return teams === 16
        ? new FinalsTemplateError('GROUPS_NOT_SUPPORTED', 'roundOf16Follows', 'Das Achtelfinale folgt.')
        : new FinalsTemplateError('GROUPS_NOT_SUPPORTED', 'followsLater', 'Die Finalrunde für diese Gruppenzahl folgt.', { groups });
    case 'winnerMissing':
      return new FinalsTemplateError('GROUPS_NOT_SUPPORTED', 'winnerMissing', 'Nicht jeder Gruppensieger hätte einen Platz.');
    case 'tooManyPerGroup':
      return new FinalsTemplateError('GROUPS_NOT_SUPPORTED', 'tooManyPerGroup', 'Aus jeder Gruppe kommen höchstens die ersten zwei weiter.');
    case 'tooManyGroups':
      return new FinalsTemplateError('GROUPS_NOT_SUPPORTED', 'tooManyGroups', 'So viele Gruppen haben noch keine Finalrunde.');
    case 'moreThanTeams':
    case 'fillerGroupsTooSmall':
    case 'noGroupEliminates':
      return new FinalsTemplateError('GROUP_TOO_SMALL', 'groupTooSmallForField', 'Die Gruppen sind für so viele Teams in der Finalrunde zu klein.');
  }
}

/**
 * Ab 2 Gruppen: nur, was das Angebot hergibt. „Alle Plätze“ (Feld 4) gibt es nur bei 2 Gruppen. Bedingung (e)
 * („jede Gruppe lässt ein Team zurück“) gilt nur für neue Turniere und sperrt bei 2 Gruppen „Nur Finale“, „Top 4“ und
 * „Alle Plätze“ nicht; zu kleine Gruppen meldet dort `validateFinalsPlan`.
 */
function checkOffer(config: FinalsConfig, teamsPerGroup: readonly number[]): void {
  const allPlaces = config.preset === 'all-places';
  if (allPlaces && teamsPerGroup.length !== 2) {
    throw new FinalsTemplateError('GROUPS_NOT_SUPPORTED', 'allPlacesTwoGroups', 'Alle Plätze werden nur bei 2 Gruppen ausgespielt.');
  }
  const preset = allPlaces ? 'top-4' : config.preset;
  const offer = finalsOffers(teamsPerGroup).offers.find((candidate) => candidate.preset === preset);
  if (offer?.reason === undefined) { return; }
  if (offer.reason === 'noGroupEliminates' && teamsPerGroup.length === 2 && offer.teams <= 4) { return; }
  throw offerError(offer.reason, offer.teams, teamsPerGroup.length);
}

function checkPlacements(
  config: FinalsConfig, groupCount: number, teamsPerGroup: readonly number[], onlyAfterSemifinals: boolean,
): void {
  const placements = config.placements;
  if (placements === undefined || placements.length === 0) {
    return;
  }
  const unknown = placements.find((place) => !SELECTABLE_PLACEMENTS.includes(place));
  if (unknown !== undefined) {
    throw new FinalsTemplateError('PLACEMENT_UNKNOWN', 'placementUnknown', `Ein Spiel um Platz ${unknown} gibt es nicht (wählbar: 3, 5, 7).`, { place: unknown });
  }
  if (config.preset === 'final-only') {
    throw new FinalsTemplateError('PLACEMENT_NEEDS_SEMIFINALS', 'placementNeedsSemifinals', 'Spiele um Platz 3, 5 oder 7 brauchen ein Halbfinale.');
  }
  const smallest = Math.min(...teamsPerGroup);
  for (const place of [7, 5]) {
    if (!placements.includes(place)) { continue; }
    if (groupCount !== 2) {
      throw new FinalsTemplateError('PLACEMENT_NEEDS_TWO_GROUPS', 'placementTwoGroups', `Ein Spiel um Platz ${place} gibt es nur bei 2 Gruppen.`, { place });
    }
    if (onlyAfterSemifinals && config.preset !== 'top-4' && config.preset !== 'all-places') {
      throw new FinalsTemplateError(
        'PLACEMENT_NEEDS_SEMIFINALS', 'placementAfterFourOnly',
        `Spiel um Platz ${place}: nur nach einem Halbfinale mit 4 Teams.`,
        { place },
      );
    }
    if (smallest < MIN_TEAMS_FOR_PLACE[place]) {
      throw new FinalsTemplateError(
        'PLACEMENT_GROUP_TOO_SMALL', 'placementGroupTooSmall',
        `Spiel um Platz ${place}: jede Gruppe braucht mindestens ${MIN_TEAMS_FOR_PLACE[place]} Teams (kleinste Gruppe: ${smallest}).`,
        { place, min: MIN_TEAMS_FOR_PLACE[place], smallest },
      );
    }
  }
}

/**
 * Herkunfts-Plan der Finalrunde für `groupCount` Gruppen mit `teamsPerGroup` Teams (Reihenfolge der Gruppen = Vorlage:
 * erste Gruppe = „a“). `config.placements` wählt die Platzierungsspiele; fehlt es, belegt die Vorlage vor.
 */
export function buildFinalsTemplate(
  groupCount: number | undefined,
  teamsPerGroup: readonly number[],
  config: FinalsConfig,
): PlayoffMatchDefinition[] {
  if (config.preset === 'none') {
    return [];
  }
  const groups = checkGroupCount(groupCount, teamsPerGroup);
  const effective = FINALS_NEW_TEMPLATES_ENABLED ? config : lockedConfig(config, groups);
  checkPlacements(effective, groups, teamsPerGroup, FINALS_NEW_TEMPLATES_ENABLED);
  // @TM-142: „Top 4“ mit einer Gruppe braucht vier Teams (C-TOP4-ZU-WENIG-TEAMS)
  if (groups === 1 && effective.preset === 'top-4' && teamsPerGroup[0] < 4) {
    throw new FinalsTemplateError('GROUP_TOO_SMALL', 'groupTooSmallTop4', `Top 4 mit einer Gruppe braucht mindestens 4 Teams (die Gruppe hat ${teamsPerGroup[0]}).`, { size: teamsPerGroup[0] });
  }
  const sizes: GroupSizeInfo = Object.fromEntries(teamsPerGroup.map((size, index) => [getGroupLabel(index), size]));
  const seeded = FINALS_NEW_TEMPLATES_ENABLED && groups >= 2;
  if (seeded) {
    checkOffer(effective, teamsPerGroup);
  }
  const definitions = generatePlayoffDefinitions(groups, effective, sizes);
  // Nie still ein Turnier ohne die gewählte Finalrunde
  if (seeded && definitions.length === 0) {
    throw new FinalsTemplateError('GROUPS_NOT_SUPPORTED', 'followsLater', 'Die Finalrunde für diese Gruppenzahl folgt.', { groups });
  }
  return definitions;
}

/** Fehler einer nicht erzeugbaren Finalrunde (Einstellung oder Herkunft) – nur diese fängt der Lesepfad ab. */
export function isFinalsPlanError(error: unknown): error is FinalsTemplateError | FinalsPlanInvalidError {
  return error instanceof FinalsTemplateError || error instanceof FinalsPlanInvalidError;
}

/** Prüft die geplante Finalrunde (A-12b `validateFinalsPlan`); wirft `FinalsPlanInvalidError` mit allen Stellen. */
export function assertValidFinalsPlan(
  matches: readonly FinalsPlanMatch[], groups: readonly FinalsPlanGroup[], options?: { generated?: boolean },
): void {
  const result = validateFinalsPlan(matches, groups, options);
  if (!result.ok) {
    throw new FinalsPlanInvalidError(result.errors);
  }
}
