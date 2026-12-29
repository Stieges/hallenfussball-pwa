/**
 * Test-Hilfen „mehrere Gruppen ohne Finalrunde“ (Record Endstand, @ET-061 bis @ET-063, @ET-067, @ET-080): Turniere des
 * Records („Hallencup West“ mit den Tabellen von „Hallencup Nord“) und frei gesetzte Gruppen. Nur Testumgebung.
 */
import type { Match, Team, Tournament } from '../../../../types/tournament';
import { createMockPlacementLogic, createMockTournament } from '../../../../test/factories';
import { testUuid, vs } from '../../../../test/matchSlotFixtures';
import { completeGroup } from './finalStandingsKit';
import { GROUP_A, GROUP_B, hallencup, type CupParts, type GroupResult } from './hallencupKit';

/** „Hallencup West“: zwei Gruppen des Records, keine Finalrunde, Gruppen noch nicht abgeschlossen. */
export function west(parts: Partial<Pick<CupParts, 'groupA' | 'groupB' | 'teams'>> = {}): Tournament {
  return { ...hallencup({ groupA: GROUP_A, groupB: GROUP_B, ...parts, ko: [] }), finalsConfig: { preset: 'none' } };
}

/** Alle Gruppen mit Spielen abschließen. */
export function abgeschlossen(t: Tournament): Tournament {
  const groups = [...new Set(t.matches.map((m) => m.group ?? ''))].sort();
  return groups.reduce((turnier, group) => completeGroup(turnier, group), t);
}

/** ET-067: FC Nord und SG Mitte je 7 Punkte, 6:2 Tore (Tordifferenz +4) aus 3 Spielen. */
export const GROUP_B_WIE_NORD: readonly GroupResult[] = [
  ['mitte', 'berg', 2, 1], ['mitte', 'ufer', 1, 1], ['mitte', 'tal', 3, 0],
  ['berg', 'ufer', 2, 1], ['berg', 'tal', 2, 1], ['ufer', 'tal', 2, 1],
];
export const geteilterErster = (): Tournament => abgeschlossen(west({ groupB: GROUP_B_WIE_NORD }));

/** Teamname in einer frei gesetzten Gruppe: Buchstabe der Gruppe plus Nummer („A1“). */
export interface FreieGruppe {
  group: string;
  size: number;
  /** Ergebnisse „x-y a:b“ mit Teamnummern der Gruppe (1-basiert), durch „; “ getrennt. */
  results: string;
}

/** Turnier aus frei gesetzten Gruppen, ohne Finalrunde, Wertung Punkte, Tordifferenz, erzielte Tore. */
export function freieGruppen(gruppen: readonly FreieGruppe[]): Tournament {
  const teams: Team[] = [];
  const matches: Match[] = [];
  gruppen.forEach(({ group, size, results }, g) => {
    const ids = Array.from({ length: size }, (_, i) => testUuid(1000 + g * 20 + i));
    ids.forEach((id, i) => teams.push({ id, name: `${group}${String(i + 1)}`, group }));
    results.split(';').map((r) => r.trim()).filter(Boolean).forEach((r, i) => {
      const [pair, score] = r.split(' ');
      const [x, y] = pair.split('-').map(Number);
      const [a, b] = score.split(':').map(Number);
      matches.push({
        id: `${group}-${String(i + 1)}`, round: i + 1, field: 1, ...vs(ids[x - 1], ids[y - 1]), group,
        matchStatus: 'finished', scoreA: a, scoreB: b,
      });
    });
  });
  const logic = createMockPlacementLogic();
  const placementLogic = ['points', 'goalDifference', 'goalsFor']
    .flatMap((id) => logic.filter((c) => c.id === id));
  return createMockTournament({
    teams, matches, placementLogic, groupSystem: 'groupsAndFinals', numberOfGroups: gruppen.length,
    finalsConfig: { preset: 'none' },
  });
}

/** Jedes Paar einer Vierergruppe, Team mit der kleineren Nummer gewinnt 2:0 (1. mit 9, 2. mit 6 Punkten …). */
export const VIERER = '1-2 2:0; 1-3 2:0; 1-4 2:0; 2-3 1:0; 2-4 1:0; 3-4 1:0';
export const DREIER = '1-2 2:0; 1-3 2:0; 2-3 1:0';
