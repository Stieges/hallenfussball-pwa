/**
 * Saat zu @ET-094: Turnier mit beliebig vielen Gruppen; je Gruppe ein Team mit dem langen Namen aus der Anforderung, zweistellige Tore
 * („12:10“) und zweistellige Tordifferenzen (bei 5 Teams bis −18). Alle Gruppenspiele sind beendet. Nur Testumgebung, Namen frei erfunden.
 */
import { createMockPlacementLogic, createMockTeam, createMockTournament } from '../../../src/test/factories';
import { testUuid, vs } from '../../../src/test/matchSlotFixtures';
import type { Match, Team, Tournament } from '../../../src/types/tournament';

export const LANGER_NAME = 'Spielgemeinschaft Oberbergkirchen/Unterneukirchen';
export const SAAT_ID = 'gruppentabellen-pc';

const KURZ = ['FC Nord', 'SV Süd', 'TSV West', 'SC Ost', 'SG Mitte', 'DJK Berg'];

/** Ergebnis „Team i gegen Team j“ (i < j): das erste Team gewinnt, das Paar 0/1 endet 12:10, gegen das letzte Team 12:0. */
function ergebnis(i: number, j: number, letzter: number): [number, number] {
  if (i === 0 && j === 1) { return [12, 10]; }
  if (i === 0 && j === letzter) { return [12, 0]; }
  return [2 + ((i + j) % 3), 1];
}

/** `siege`: die Wertung nennt zusätzlich „Siege“ (dann ist auch die Spalte S hervorgehoben). */
export interface SaatOptionen { gruppen: number; teamsJeGruppe?: number; siege?: boolean }

export function gruppenTurnier({ gruppen, teamsJeGruppe = 5, siege = false }: SaatOptionen): Tournament {
  const teams: Team[] = [];
  const matches: Match[] = [];
  for (let g = 0; g < gruppen; g++) {
    const group = 'ABCDEFGH'[g];
    const eigene = Array.from({ length: teamsJeGruppe }, (_, i) => createMockTeam({
      id: testUuid(g * 10 + i + 1),
      group,
      name: i === 0 ? LANGER_NAME : `${KURZ[(i - 1) % KURZ.length]} ${group}`,
    }));
    teams.push(...eigene);
    for (let i = 0; i < eigene.length; i++) {
      for (let j = i + 1; j < eigene.length; j++) {
        const [a, b] = ergebnis(i, j, eigene.length - 1);
        matches.push({
          id: `m-${group}-${String(i)}-${String(j)}`, round: matches.length + 1, field: 1, group,
          ...vs(eigene[i].id, eigene[j].id), matchStatus: 'finished', scoreA: a, scoreB: b,
        });
      }
    }
  }
  return createMockTournament({
    id: SAAT_ID, title: 'Hallencup Nord', sportId: 'football-indoor', teams, matches,
    groupSystem: 'groupsAndFinals', numberOfGroups: gruppen, numberOfFields: 2,
    placementLogic: [...createMockPlacementLogic(), ...(siege ? [{ id: 'wins' as const, label: 'Siege', enabled: true }] : [])],
  });
}
