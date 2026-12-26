/**
 * Eingefrorene Kopie der Finalrunden-Erzeugung für den LESEPFAD alter Turniere (B1.1, @TM-180, @TM-181).
 *
 * Wozu: Gespeicherte Turniere mit Gruppenspielen, aber ohne Finalspiele, bekommen die Finalrunde beim Öffnen
 * nachträglich. Sie sollen dabei genau das bekommen wie vor dem Umbau „Finalrunde für jede Gruppenzahl“ – und nie
 * eine, die sie vorher nicht bekommen hätten (ab 3 Gruppen nichts).
 *
 * Wird NICHT weiterentwickelt. Neue Vorlagen und Prüfungen gehören in den Erzeugen-Pfad (`finalsTemplates.ts`,
 * `playoffGenerator.ts`); aus diesen importiert diese Datei bewusst nichts, was sich dort ändern kann (nur Typen).
 * `scheduleGenerator.lesepfad.test.ts` hält das Ergebnis fest.
 */
import type { FinalsConfig, FinalsPreset } from '../../types/tournament';
import type { LegacyFinals, PlayoffMatch } from './playoffGenerator';
import type { PlayoffMatchDefinition } from './playoffScheduler';

/** Vorlage zu den alten Schaltern (`tournament.finals`) für Turniere ohne `finalsConfig`. */
export function legacyFinalsConfig(finals: LegacyFinals): FinalsConfig {
  if (!finals.final) { return { preset: 'none' }; }
  if (!finals.thirdPlace) { return { preset: 'final-only' }; }
  return { preset: finals.fifthSixth || finals.seventhEighth ? 'all-places' : 'top-4' };
}

/**
 * Herkunfts-Plan wie bisher. Leer, wo bisher keine Finalrunde entstand: ab 3 Gruppen, fehlende oder unpassende
 * Gruppenzahl, nicht passende Platzierungsspiele, zu kleine einzige Gruppe.
 */
export function legacyFinalsDefinitions(
  groupCount: number | undefined,
  teamsPerGroup: readonly number[],
  config: FinalsConfig,
): PlayoffMatchDefinition[] {
  // Zuerst die Gruppengrenze: ab 3 Gruppen entsteht nichts, gleich was sonst gespeichert ist (#763 V1)
  if ((groupCount ?? 0) > 2) {
    return [];
  }
  if (config.preset === 'none' || groupCount === undefined || groupCount !== teamsPerGroup.length) {
    return [];
  }
  if (!placementsFit(config, groupCount, teamsPerGroup)) {
    return [];
  }
  if (groupCount === 1 && config.preset === 'top-4' && teamsPerGroup[0] < 4) {
    return [];
  }
  return legacyPlayoffMatches(groupCount, config, teamsPerGroup).map((match): PlayoffMatchDefinition => {
    const isFinal = match.id === 'final';
    const isSemifinal = match.id.startsWith('semi');
    const sequential = isFinal || (isSemifinal && config.parallelSemifinals === false);
    return {
      id: match.id,
      label: match.label,
      teamASource: match.home,
      teamBSource: match.away,
      finalType: FINAL_TYPES[match.id],
      phase: isSemifinal ? 'semifinal' : 'final',
      parallelMode: sequential ? 'sequentialOnly' : 'parallelAllowed',
      dependencies: match.dependsOn ?? [],
    };
  });
}

const FINAL_TYPES: Readonly<Record<string, PlayoffMatchDefinition['finalType']>> = {
  'final': 'final',
  'third-place': 'thirdPlace',
  'place56-direct': 'fifthSixth',
  'place78-direct': 'seventhEighth',
};

/** Gewählte Plätze: nur 3, 5, 7; nie ohne Halbfinale; 5 und 7 nur bei 2 Gruppen mit 3 bzw. 4 Teams je Gruppe. */
function placementsFit(config: FinalsConfig, groupCount: number, teamsPerGroup: readonly number[]): boolean {
  const placements = config.placements;
  if (placements === undefined || placements.length === 0) {
    return true;
  }
  if (placements.some((place) => ![3, 5, 7].includes(place)) || config.preset === 'final-only') {
    return false;
  }
  const smallest = Math.min(...teamsPerGroup);
  return (!placements.includes(5) || (groupCount === 2 && smallest >= 3))
    && (!placements.includes(7) || (groupCount === 2 && smallest >= 4));
}

/**
 * Heutige Vorlagen für 1 und 2 Gruppen, sonst leer. Bei 2 Gruppen ergibt jede Vorlage außer „Nur Finale“ das
 * Halbfinale über Kreuz; bei 1 Gruppe gibt es nur „4 Teams“ (1–4, 2–3).
 */
export function legacyPlayoffMatches(
  numberOfGroups: number,
  config: FinalsConfig,
  teamsPerGroup: readonly number[],
): PlayoffMatch[] {
  if (numberOfGroups < 1 || numberOfGroups > 2 || (numberOfGroups === 1 && config.preset !== 'top-4')) {
    return [];
  }
  if (config.preset === 'final-only') {
    return [{ id: 'final', label: 'Finale', home: 'group-a-1st', away: 'group-b-1st', rank: 1 }];
  }
  if (!KNOWN_SEMIFINAL_PRESETS.includes(config.preset)) {
    return [];
  }

  const places = placementsOf(config, teamsPerGroup);
  const single = numberOfGroups === 1;
  const matches: PlayoffMatch[] = [
    { id: 'semi1', label: '1. Halbfinale', home: 'group-a-1st', away: single ? 'group-a-4th' : 'group-b-2nd', dependsOn: [] },
    { id: 'semi2', label: '2. Halbfinale', home: single ? 'group-a-2nd' : 'group-b-1st', away: single ? 'group-a-3rd' : 'group-a-2nd', dependsOn: [] },
  ];
  const afterSemis = ['semi1', 'semi2'];
  if (!single && places.has(7)) {
    matches.push({ id: 'place78-direct', label: 'Spiel um Platz 7', home: 'group-a-4th', away: 'group-b-4th', rank: [7, 8], dependsOn: afterSemis });
  }
  if (!single && places.has(5)) {
    matches.push({ id: 'place56-direct', label: 'Spiel um Platz 5', home: 'group-a-3rd', away: 'group-b-3rd', rank: [5, 6], dependsOn: afterSemis });
  }
  if (places.has(3)) {
    matches.push({ id: 'third-place', label: 'Spiel um Platz 3', home: 'semi1-loser', away: 'semi2-loser', rank: 3, dependsOn: afterSemis });
  }
  // Das Finale hängt an allen anderen Spielen, damit es das letzte ist (@TM-144).
  matches.push({ id: 'final', label: 'Finale', home: 'semi1-winner', away: 'semi2-winner', rank: 1, dependsOn: matches.map((m) => m.id) });
  return matches;
}

const KNOWN_SEMIFINAL_PRESETS: readonly FinalsPreset[] = ['top-4', 'top-8', 'top-16', 'all-places'];

/** Eigene Platzwahl gilt; sonst Vorbelegung, ohne Platz 5/7, wenn eine Gruppe dafür zu klein ist. */
function placementsOf(config: FinalsConfig, teamsPerGroup: readonly number[]): ReadonlySet<number> {
  if (config.placements !== undefined) {
    return new Set(config.placements);
  }
  const smallest = Math.min(teamsPerGroup[0] || 2, teamsPerGroup[1] || 2);
  const defaults = config.preset === 'all-places' ? [3, 5, 7] : [3];
  return new Set(defaults.filter((place) => place === 3 || (place === 5 && smallest >= 3) || (place === 7 && smallest >= 4)));
}
