/**
 * Struktur der Finalrunde je Preset und Gruppenzahl (Spiele, Herkunft je Seite, Abhängigkeiten).
 *
 * Feld (Teams der ersten K.-o.-Runde): „Nur Finale“ 2, „Top 4“ 4, „Top 8“ 8, „Top 16“ 16, „Alle Plätze“ 4.
 * Ab 2 Gruppen kommt die erste Runde aus der Setzregel (`knockoutSeeding.ts`), die Folgerunden sind immer gleich
 * (Sieger gegen Sieger benachbarter Spiele). 1 Gruppe gibt es nur als „Top 4“.
 *
 * Die Datei beschreibt nur die Struktur; ob eine Wahl angeboten wird, prüft `buildFinalsTemplate`.
 */

import { FinalsPreset, FinalsConfig } from '../../types/tournament';
import { firstRoundTemplate, followUpRound, seedingShape, type FinalsField, type TemplateSide } from './knockoutSeeding';

export interface PlayoffMatch {
  id: string;
  label: string;
  home: string;        // z.B. "group-a-1st", "semi1-winner", "qf2-loser"
  away: string;
  rank?: number | [number, number]; // Platzierung(en), die ausgespielt werden
  dependsOn?: string[]; // IDs von Spielen, die vorher stattfinden müssen
}

/**
 * Group size information for dynamic playoff generation
 */
export interface GroupSizeInfo {
  [groupLabel: string]: number; // e.g., { 'A': 3, 'B': 2 }
}

/**
 * Generiert alle Playoff-Spiele basierend auf Preset und Gruppenanzahl
 * @param numberOfGroups - Anzahl der Gruppen
 * @param config - Finals-Konfiguration
 * @param groupSizes - Optional: Größe jeder Gruppe für dynamische Platzierungsspiele
 */
export function generatePlayoffMatches(
  numberOfGroups: number,
  config: FinalsConfig,
  groupSizes?: GroupSizeInfo
): PlayoffMatch[] {
  const { preset } = config;
  const field = fieldOf(preset);
  // Top 4 mit einer Gruppe (@TM-142, Vorlage „Top 4“): die einzige Vorlage ohne zweite Gruppe.
  if (field === undefined || numberOfGroups < 1 || (numberOfGroups < 2 && preset !== 'top-4')) {
    return [];
  }

  let round = numberOfGroups === 1 ? singleGroupSemifinals(groupSizes) : seededRound(numberOfGroups, preset, field);
  if (round.length === 0) {
    return [];
  }
  const matches = [...round];
  while (round.length > 1) {
    round = nextRound(round);
    matches.push(...round);
  }

  const places = placementsOf(config, groupSizes);
  return withFinalLast(withPlacements(matches, places, field, numberOfGroups === 2));
}

/** Teams der ersten K.-o.-Runde; `undefined` ohne Finalrunde („none“ und unbekannte gespeicherte Werte). */
function fieldOf(preset: FinalsPreset): FinalsField | undefined {
  switch (preset) {
    case 'final-only': return 2;
    case 'top-4':
    case 'all-places': return 4;
    case 'top-8': return 8;
    case 'top-16': return 16;
    default: return undefined;
  }
}

/** Plätze, die eine Vorlage ohne eigene Auswahl ausspielt (@TM-004: „Top 4“ → 3, „Alle Plätze“ → 3, 5, 7). */
export function defaultPlacements(preset: FinalsPreset): number[] {
  switch (preset) {
    case 'all-places': return [3, 5, 7];
    case 'top-4':
    case 'top-8':
    case 'top-16': return [3];
    default: return [];
  }
}

/**
 * Ausgespielte Plätze (@TM-004). Eine eigene Auswahl (`config.placements`) gilt genau so – passt sie nicht zu den
 * Gruppengrößen, meldet das `buildFinalsTemplate` sichtbar. Die Vorbelegung der Vorlage lässt wie bisher weg, wofür
 * eine Gruppe zu klein ist: Platz 5 braucht 3, Platz 7 braucht 4 Teams in jeder Gruppe.
 */
function placementsOf(config: FinalsConfig, groupSizes?: GroupSizeInfo): ReadonlySet<number> {
  if (config.placements !== undefined) {
    return new Set(config.placements);
  }
  const minGroupSize = groupSizes ? Math.min(groupSizes['A'] || 2, groupSizes['B'] || 2) : 4;
  return new Set(defaultPlacements(config.preset).filter((place) =>
    place === 3 || (place === 5 && minGroupSize >= 3) || (place === 7 && minGroupSize >= 4)));
}

/**
 * @TM-144: Das Finale ist das letzte Spiel des Turniers – es hängt an allen anderen Spielen der Finalrunde, damit
 * der Scheduler jedes Platzierungsspiel (Platz 7, 5, 3 …) vorher ansetzt, auch bei mehreren Feldern.
 */
function withFinalLast(matches: PlayoffMatch[]): PlayoffMatch[] {
  const others = matches.filter((m) => m.id !== 'final').map((m) => m.id);
  return matches.map((m) => (m.id === 'final' ? { ...m, dependsOn: others } : m));
}

// ============================================================================
// ROUNDS
// ============================================================================

/** Kennung und Bezeichnung des n-ten Spiels einer Runde mit `size` Spielen. */
function roundMatch(size: number, n: number): Pick<PlayoffMatch, 'id' | 'label' | 'rank'> {
  switch (size) {
    case 8: return { id: `r16-${String(n)}`, label: `Achtelfinale ${String(n)}` };
    case 4: return { id: `qf${String(n)}`, label: `Viertelfinale ${String(n)}` };
    case 2: return { id: `semi${String(n)}`, label: `${String(n)}. Halbfinale` };
    default: return { id: 'final', label: 'Finale', rank: 1 };
  }
}

const ORDINALS = ['1st', '2nd', '3rd', '4th'];

/** Seite der ersten Runde als Platzhalter („group-a-1st“). */
function placeholderOf(side: TemplateSide): string {
  if (side.kind !== 'fixed') {
    throw new Error('Zuteilplätze gibt es in dieser Fassung nicht');
  }
  return `group-${String.fromCharCode('a'.charCodeAt(0) + side.place.group)}-${ORDINALS[side.place.rank - 1]}`;
}

/**
 * @TM-142: eine Gruppe – Erster gegen Vierter, Zweiter gegen Dritter. Braucht vier Teams in der Gruppe; ist die Größe
 * bekannt und kleiner, bricht die Erzeugung sichtbar ab statt Herkünfte ins Leere zu setzen.
 */
function singleGroupSemifinals(groupSizes?: GroupSizeInfo): PlayoffMatch[] {
  const size = groupSizes?.['A'];
  if (size !== undefined && size < 4) {
    throw new Error(`Top 4 mit einer Gruppe braucht mindestens 4 Teams (Gruppe A hat ${String(size)})`);
  }
  return [
    { ...roundMatch(2, 1), home: 'group-a-1st', away: 'group-a-4th', dependsOn: [] },
    { ...roundMatch(2, 2), home: 'group-a-2nd', away: 'group-a-3rd', dependsOn: [] },
  ];
}

/**
 * Erste K.-o.-Runde ab 2 Gruppen nach der Setzregel. Leer, wo es (noch) keine gibt: mehr Gruppen als Plätze,
 * beste n-te (Zuteilplätze), mehr als zwei je Gruppe (außer 2 Gruppen mit 8 Teams), „Alle Plätze“ ohne 2 Gruppen.
 */
function seededRound(numberOfGroups: number, preset: FinalsPreset, field: FinalsField): PlayoffMatch[] {
  if (numberOfGroups > field || (preset === 'all-places' && numberOfGroups !== 2)) {
    return [];
  }
  const { direct, fillers } = seedingShape(numberOfGroups, field);
  if (fillers > 0 || (direct > 2 && !(numberOfGroups === 2 && field === 8))) {
    return [];
  }
  return firstRoundTemplate(numberOfGroups, field).map((sides, index) => ({
    ...roundMatch(field / 2, index + 1), home: placeholderOf(sides.home), away: placeholderOf(sides.away), dependsOn: [],
  }));
}

/** Folgerunde: Sieger gegen Sieger benachbarter Spiele (VF1 = AF1/AF2, HF1 = VF1/VF2, Finale = HF1/HF2). */
function nextRound(previous: readonly PlayoffMatch[]): PlayoffMatch[] {
  const size = previous.length / 2;
  return followUpRound(previous.length).map(({ home, away }, index) => ({
    ...roundMatch(size, index + 1),
    home: `${previous[home].id}-winner`,
    away: `${previous[away].id}-winner`,
    dependsOn: [previous[home].id, previous[away].id],
  }));
}

/**
 * Gewählte Platzierungsspiele vor dem Finale, Reihenfolge nach @TM-144: Platz 7, 5, 3. Platz 3 ab 4 Teams
 * (Verlierer HF1 gegen Verlierer HF2, @TM-005); Platz 5/7 nur bei 2 Gruppen mit Halbfinale als erster Runde.
 */
function withPlacements(
  matches: readonly PlayoffMatch[], places: ReadonlySet<number>, field: FinalsField, twoGroups: boolean,
): PlayoffMatch[] {
  if (field < 4) {
    return [...matches];
  }
  const afterSemis = ['semi1', 'semi2'];
  const games: PlayoffMatch[] = [];
  if (twoGroups && field === 4 && places.has(7)) {
    games.push({ id: 'place78-direct', label: 'Spiel um Platz 7', home: 'group-a-4th', away: 'group-b-4th', rank: [7, 8], dependsOn: afterSemis });
  }
  if (twoGroups && field === 4 && places.has(5)) {
    games.push({ id: 'place56-direct', label: 'Spiel um Platz 5', home: 'group-a-3rd', away: 'group-b-3rd', rank: [5, 6], dependsOn: afterSemis });
  }
  if (places.has(3)) {
    games.push({ id: 'third-place', label: 'Spiel um Platz 3', home: 'semi1-loser', away: 'semi2-loser', rank: 3, dependsOn: afterSemis });
  }
  return [...matches.slice(0, -1), ...games, ...matches.slice(-1)];
}

/** Runde eines Finalspiels (Spalte `matches.phase`). */
export type FinalsPhase = 'roundOf16' | 'quarterfinal' | 'semifinal' | 'final';

/** Runde aus der Kennung der Vorlage (`semi1`, `qf2`, `r16-3`, `third-place`, `final` …), nie aus der Spiel-ID. */
export function finalsPhaseOfTemplateId(templateId: string): FinalsPhase {
  if (templateId.startsWith('r16')) { return 'roundOf16'; }
  if (templateId.startsWith('qf')) { return 'quarterfinal'; }
  if (templateId.startsWith('semi')) { return 'semifinal'; }
  return 'final';
}

export interface LegacyFinals {
  final: boolean;
  thirdPlace: boolean;
  fifthSixth: boolean;
  seventhEighth: boolean;
}

/** Vorlage zu den alten Schaltern (`tournament.finals`) für Turniere ohne `finalsConfig`. */
export function legacyFinalsPreset(finals: LegacyFinals): FinalsConfig['preset'] {
  if (!finals.final) { return 'none'; }
  if (!finals.thirdPlace) { return 'final-only'; }
  return finals.fifthSixth || finals.seventhEighth ? 'all-places' : 'top-4';
}

/**
 * Hilfsfunktion: Prüft ob ein Preset Halbfinale enthält
 */
export function presetHasSemifinals(preset: FinalsPreset): boolean {
  return ['top-4', 'top-8', 'all-places'].includes(preset);
}

/**
 * Hilfsfunktion: Prüft ob ein Preset Viertelfinale enthält
 */
export function presetHasQuarterfinals(preset: FinalsPreset): boolean {
  return ['top-8', 'all-places'].includes(preset);
}

/**
 * Hilfsfunktion: Gibt die erwartete Anzahl an Finalspielen zurück
 */
export function getExpectedMatchCount(preset: FinalsPreset, numberOfGroups: number): number {
  const matches = generatePlayoffMatches(numberOfGroups, { preset });
  return matches.length;
}
