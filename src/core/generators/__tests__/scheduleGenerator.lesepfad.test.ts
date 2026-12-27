/**
 * @TM-180 / @TM-181 – Lesepfad alter Turniere (Record Turniermodi, „Bestand“): gespeicherte Gruppenspiele ohne
 * Finalspiele. Die Erwartungswerte von @TM-181 wurden vor dem Umbau (B1.1) am unveränderten Code erzeugt und stehen
 * hier fest. Sie werden nicht an späteren Code angepasst: Ändert sich eine Zeile, bekämen alte Turniere beim Öffnen
 * eine andere Finalrunde.
 */
import { describe, expect, it } from 'vitest';
import { generateFullSchedule } from '../scheduleGenerator';
import { formatTime } from '../scheduleHelpers';
import { createMockTeams, createMockTournament } from '../../../test/factories';
import { vs } from '../../../test/matchSlotFixtures';
import { testUuid } from '../../../test/testIds';
import type { FinalsConfig, Match, Tournament } from '../../../types/tournament';
import type { SlotSource } from '../../models/schemas/MatchSlotSchema';

/** Gespeicherte Gruppenspiele (jeder gegen jeden je Gruppe), Feld 1 = erste Gruppe, Feld 2 = zweite usw. */
function groupMatches(teams: Tournament['teams'], groupCount: number): Match[] {
  const matches: Match[] = [];
  const labels = 'ABCDEFGH'.slice(0, groupCount).split('');
  labels.forEach((group, g) => {
    const members = teams.filter((t) => t.group === group);
    let slot = 0;
    for (let i = 0; i < members.length; i++) {
      for (let j = i + 1; j < members.length; j++) {
        matches.push({
          id: testUuid(1000 + g * 100 + slot), round: slot + 1, slot, field: g + 1, group, isFinal: false,
          phase: 'groupStage', ...vs(members[i].id, members[j].id),
        });
        slot++;
      }
    }
  });
  return matches.map((m, index) => ({ ...m, matchNumber: index + 1 }));
}

interface Stored {
  groups?: number;
  perGroup?: number;
  finalsConfig?: FinalsConfig;
  finals?: Tournament['finals'];
  numberOfGroups?: number | undefined;
  /** Gruppe B auf so viele Teams kürzen (ungleich große Gruppen). */
  teamsInB?: number;
}

const NO_FINALS_FLAGS: Tournament['finals'] = { final: false, thirdPlace: false, fifthSixth: false, seventhEighth: false };

function stored({ groups = 2, perGroup = 4, teamsInB, finalsConfig, finals = NO_FINALS_FLAGS, ...rest }: Stored): Tournament {
  let inB = 0;
  const teams = createMockTeams(groups * perGroup, groups)
    .filter((t) => t.group !== 'B' || teamsInB === undefined || ++inB <= teamsInB);
  return createMockTournament({
    teams, numberOfTeams: teams.length, numberOfGroups: 'numberOfGroups' in rest ? rest.numberOfGroups : groups,
    groupSystem: 'groupsAndFinals', numberOfFields: 2, groupPhaseGameDuration: 7, groupPhaseBreakDuration: 3,
    minRestSlots: 1, breakBetweenPhases: 5, finals,
    ...(finalsConfig === undefined ? {} : { finalsConfig }),
    matches: groupMatches(teams, groups),
  });
}

/** Ein Finalspiel als Zeile: Nummer | Beginn–Ende | Feld | Phase | Art | Paarung als Herkunft je Seite. */
function finalLines(tournament: Tournament): string[] {
  const all = generateFullSchedule(tournament).allMatches;
  const byId = new Map(all.map((m) => [m.id, m]));
  const origin = (source: SlotSource | undefined): string => {
    if (source?.kind === 'groupRank') { return `${source.rank}${source.group}`; }
    if (source?.kind === 'matchResult') { return `${source.role}#${byId.get(source.matchId)?.matchNumber}`; }
    return '?';
  };
  return all.filter((m) => m.phase !== 'groupStage').map((m) => {
    const full = m as typeof m & Pick<Match, 'originA' | 'originB' | 'finalType'>;
    return [
      `#${m.matchNumber}`, `${m.time}-${formatTime(m.endTime)}`, `Feld ${m.field}`, m.phase, full.finalType ?? '-',
      `${origin(full.originA)} / ${origin(full.originB)}`,
    ].join(' | ');
  });
}

const EXPECTED: ReadonlyArray<[string, Stored, string[]]> = [
  ['4 Teams, ohne Platzwahl', { finalsConfig: { preset: 'top-4' } }, [
    '#13 | 10:02-10:09 | Feld 1 | semifinal | - | 1A / 2B',
    '#14 | 10:02-10:09 | Feld 2 | semifinal | - | 1B / 2A',
    '#15 | 10:12-10:19 | Feld 1 | final | thirdPlace | loser#13 / loser#14',
    '#16 | 10:22-10:29 | Feld 1 | final | final | winner#13 / winner#14',
  ]],
  ['4 Teams, Plätze 3, 5, 7', { finalsConfig: { preset: 'top-4', placements: [3, 5, 7] } }, [
    '#13 | 10:02-10:09 | Feld 1 | semifinal | - | 1A / 2B',
    '#14 | 10:02-10:09 | Feld 2 | semifinal | - | 1B / 2A',
    '#15 | 10:12-10:19 | Feld 1 | final | seventhEighth | 4A / 4B',
    '#16 | 10:12-10:19 | Feld 2 | final | fifthSixth | 3A / 3B',
    '#17 | 10:22-10:29 | Feld 1 | final | thirdPlace | loser#13 / loser#14',
    '#18 | 10:32-10:39 | Feld 1 | final | final | winner#13 / winner#14',
  ]],
  ['4 Teams, Halbfinals nacheinander', { finalsConfig: { preset: 'top-4', parallelSemifinals: false } }, [
    '#13 | 10:02-10:09 | Feld 1 | semifinal | - | 1A / 2B',
    '#14 | 10:12-10:19 | Feld 1 | semifinal | - | 1B / 2A',
    '#15 | 10:22-10:29 | Feld 1 | final | thirdPlace | loser#13 / loser#14',
    '#16 | 10:32-10:39 | Feld 1 | final | final | winner#13 / winner#14',
  ]],
  ['„top-8“, ohne Platzwahl', { finalsConfig: { preset: 'top-8' } }, [
    '#13 | 10:02-10:09 | Feld 1 | semifinal | - | 1A / 2B',
    '#14 | 10:02-10:09 | Feld 2 | semifinal | - | 1B / 2A',
    '#15 | 10:12-10:19 | Feld 1 | final | thirdPlace | loser#13 / loser#14',
    '#16 | 10:22-10:29 | Feld 1 | final | final | winner#13 / winner#14',
  ]],
  ['„top-8“, Platz 5', { finalsConfig: { preset: 'top-8', placements: [5] } }, [
    '#13 | 10:02-10:09 | Feld 1 | semifinal | - | 1A / 2B',
    '#14 | 10:02-10:09 | Feld 2 | semifinal | - | 1B / 2A',
    '#15 | 10:12-10:19 | Feld 1 | final | fifthSixth | 3A / 3B',
    '#16 | 10:22-10:29 | Feld 1 | final | final | winner#13 / winner#14',
  ]],
  ['„top-16“, ohne Platzwahl', { finalsConfig: { preset: 'top-16' } }, [
    '#13 | 10:02-10:09 | Feld 1 | semifinal | - | 1A / 2B',
    '#14 | 10:02-10:09 | Feld 2 | semifinal | - | 1B / 2A',
    '#15 | 10:12-10:19 | Feld 1 | final | thirdPlace | loser#13 / loser#14',
    '#16 | 10:22-10:29 | Feld 1 | final | final | winner#13 / winner#14',
  ]],
  ['alle Plätze, ohne Platzwahl', { finalsConfig: { preset: 'all-places' } }, [
    '#13 | 10:02-10:09 | Feld 1 | semifinal | - | 1A / 2B',
    '#14 | 10:02-10:09 | Feld 2 | semifinal | - | 1B / 2A',
    '#15 | 10:12-10:19 | Feld 1 | final | seventhEighth | 4A / 4B',
    '#16 | 10:12-10:19 | Feld 2 | final | fifthSixth | 3A / 3B',
    '#17 | 10:22-10:29 | Feld 1 | final | thirdPlace | loser#13 / loser#14',
    '#18 | 10:32-10:39 | Feld 1 | final | final | winner#13 / winner#14',
  ]],
  ['alle Plätze, nur Platz 3 gewählt', { finalsConfig: { preset: 'all-places', placements: [3] } }, [
    '#13 | 10:02-10:09 | Feld 1 | semifinal | - | 1A / 2B',
    '#14 | 10:02-10:09 | Feld 2 | semifinal | - | 1B / 2A',
    '#15 | 10:12-10:19 | Feld 1 | final | thirdPlace | loser#13 / loser#14',
    '#16 | 10:22-10:29 | Feld 1 | final | final | winner#13 / winner#14',
  ]],
  ['alle Plätze, Gruppen zu 3', { perGroup: 3, finalsConfig: { preset: 'all-places' } }, [
    '#7 | 09:32-09:39 | Feld 1 | semifinal | - | 1A / 2B',
    '#8 | 09:32-09:39 | Feld 2 | semifinal | - | 1B / 2A',
    '#9 | 09:42-09:49 | Feld 1 | final | fifthSixth | 3A / 3B',
    '#10 | 09:42-09:49 | Feld 2 | final | thirdPlace | loser#7 / loser#8',
    '#11 | 09:52-09:59 | Feld 1 | final | final | winner#7 / winner#8',
  ]],
  ['alle Plätze, Gruppen zu 2', { perGroup: 2, finalsConfig: { preset: 'all-places' } }, [
    '#3 | 09:12-09:19 | Feld 1 | semifinal | - | 1A / 2B',
    '#4 | 09:12-09:19 | Feld 2 | semifinal | - | 1B / 2A',
    '#5 | 09:22-09:29 | Feld 1 | final | thirdPlace | loser#3 / loser#4',
    '#6 | 09:32-09:39 | Feld 1 | final | final | winner#3 / winner#4',
  ]],
  ['nur Finale, ohne Platzwahl', { finalsConfig: { preset: 'final-only' } }, [
    '#13 | 10:02-10:09 | Feld 1 | final | final | 1A / 1B',
  ]],
  ['nur Finale, leere Platzwahl', { finalsConfig: { preset: 'final-only', placements: [] } }, [
    '#13 | 10:02-10:09 | Feld 1 | final | final | 1A / 1B',
  ]],
  ['altes Feld finals: alle Plätze', { finals: { final: true, thirdPlace: true, fifthSixth: true, seventhEighth: true } }, [
    '#13 | 10:02-10:09 | Feld 1 | semifinal | - | 1A / 2B',
    '#14 | 10:02-10:09 | Feld 2 | semifinal | - | 1B / 2A',
    '#15 | 10:12-10:19 | Feld 1 | final | seventhEighth | 4A / 4B',
    '#16 | 10:12-10:19 | Feld 2 | final | fifthSixth | 3A / 3B',
    '#17 | 10:22-10:29 | Feld 1 | final | thirdPlace | loser#13 / loser#14',
    '#18 | 10:32-10:39 | Feld 1 | final | final | winner#13 / winner#14',
  ]],
  ['altes Feld finals: nur Finale', { finals: { final: true, thirdPlace: false, fifthSixth: false, seventhEighth: false } }, [
    '#13 | 10:02-10:09 | Feld 1 | final | final | 1A / 1B',
  ]],
  ['altes Feld finals: Halbfinale und Platz 3', { finals: { final: true, thirdPlace: true, fifthSixth: false, seventhEighth: false } }, [
    '#13 | 10:02-10:09 | Feld 1 | semifinal | - | 1A / 2B',
    '#14 | 10:02-10:09 | Feld 2 | semifinal | - | 1B / 2A',
    '#15 | 10:12-10:19 | Feld 1 | final | thirdPlace | loser#13 / loser#14',
    '#16 | 10:22-10:29 | Feld 1 | final | final | winner#13 / winner#14',
  ]],
  ['1 Gruppe, 4 Teams', { groups: 1, perGroup: 5, finalsConfig: { preset: 'top-4' } }, [
    '#11 | 10:42-10:49 | Feld 1 | semifinal | - | 1A / 4A',
    '#12 | 10:42-10:49 | Feld 2 | semifinal | - | 2A / 3A',
    '#13 | 10:52-10:59 | Feld 1 | final | thirdPlace | loser#11 / loser#12',
    '#14 | 11:02-11:09 | Feld 1 | final | final | winner#11 / winner#12',
  ]],
  ['1 Gruppe, 4 Teams, ohne Spiel um Platz 3', { groups: 1, perGroup: 4, finalsConfig: { preset: 'top-4', placements: [] } }, [
    '#7 | 10:02-10:09 | Feld 1 | semifinal | - | 1A / 4A',
    '#8 | 10:02-10:09 | Feld 2 | semifinal | - | 2A / 3A',
    '#9 | 10:12-10:19 | Feld 1 | final | final | winner#7 / winner#8',
  ]],
];

/** Jede Prüfung, wegen der heute keine Finalrunde nachträglich entsteht. */
const WITHOUT_FINALS: ReadonlyArray<[string, Stored]> = [
  ['Voreinstellung „keine“ trotz alter Schalter', { finalsConfig: { preset: 'none' }, finals: { ...NO_FINALS_FLAGS, final: true } }],
  ['Gruppenzahl fehlt', { finalsConfig: { preset: 'top-4' }, numberOfGroups: undefined }],
  ['Gruppenzahl passt nicht zu den Teams', { finalsConfig: { preset: 'top-4' }, numberOfGroups: 1 }],
  ['unbekannter Platz 9', { finalsConfig: { preset: 'top-4', placements: [9] } }],
  ['„Nur Finale“ mit Spiel um Platz 3', { finalsConfig: { preset: 'final-only', placements: [3] } }],
  ['Platz 5 bei 1 Gruppe', { groups: 1, perGroup: 5, finalsConfig: { preset: 'top-4', placements: [5] } }],
  ['Platz 7 bei 1 Gruppe', { groups: 1, perGroup: 5, finalsConfig: { preset: 'top-4', placements: [7] } }],
  ['Platz 5 bei Gruppen zu 2', { perGroup: 2, finalsConfig: { preset: 'top-4', placements: [5] } }],
  ['Platz 7 bei Gruppen zu 3', { perGroup: 3, finalsConfig: { preset: 'top-4', placements: [7] } }],
  ['4 Teams Finalrunde mit 1 Gruppe zu 3', { groups: 1, perGroup: 3, finalsConfig: { preset: 'top-4' } }],
  ['1 Gruppe mit „top-8“', { groups: 1, perGroup: 5, finalsConfig: { preset: 'top-8' } }],
  ['Herkunft zeigt auf Platz 2 einer Gruppe mit 1 Team', { teamsInB: 1, finalsConfig: { preset: 'top-4' } }],
];

describe('@TM-181 Lesepfad mit 1 und 2 Gruppen: Finalrunde wie vor dem Umbau', () => {
  it.each(EXPECTED)('@TM-181 %s: Paarung, Phase, Art, Herkunft, Feld, Beginn, Ende und Nummer', (_name, input, lines) => {
    expect(finalLines(stored(input))).toEqual(lines);
  });

  it.each(WITHOUT_FINALS)('@TM-181 %s: es entsteht weiterhin keine Finalrunde', (_name, input) => {
    const tournament = stored(input);
    const all = generateFullSchedule(tournament).allMatches;
    expect(all.map((m) => m.id)).toEqual(tournament.matches.map((m) => m.id));
  });
});

describe('@TM-180 gespeichertes Turnier mit 3 und mehr Gruppen bekommt keine Finalrunde nachgeliefert', () => {
  it.each([
    ['3 Gruppen, 4 Teams', { groups: 3, finalsConfig: { preset: 'top-4' } }],
    ['3 Gruppen, alte Schalter', { groups: 3, finals: { final: true, thirdPlace: true, fifthSixth: false, seventhEighth: false } }],
    ['4 Gruppen, 8 Teams', { groups: 4, finalsConfig: { preset: 'top-8' } }],
  ] satisfies Array<[string, Stored]>)('@TM-180 %s: dieselben Spiele wie vorher', (_name, input) => {
    const tournament = stored(input);
    const all = generateFullSchedule(tournament).allMatches;
    expect(all.map((m) => m.id)).toEqual(tournament.matches.map((m) => m.id));
  });
});

/**
 * B1.4 (#763 V3) – weitere Fälle des Lesepfads: nur Platz 5 bzw. 7, ungleich große Gruppen, Bezeichnungen der Spiele
 * und eine als `null` gespeicherte Platzwahl. Die Zeilen oben bleiben unverändert.
 */
describe('@TM-181 Lesepfad: weitere gespeicherte Einstellungen', () => {
  const SEMIS_8 = [
    '#13 | 10:02-10:09 | Feld 1 | semifinal | - | 1A / 2B',
    '#14 | 10:02-10:09 | Feld 2 | semifinal | - | 1B / 2A',
  ];
  const lastTwo = (place: string): string[] => [
    `#15 | 10:12-10:19 | Feld 1 | final | ${place}`,
    '#16 | 10:22-10:29 | Feld 1 | final | final | winner#13 / winner#14',
  ];

  it.each<[string, Stored, string[]]>([
    ['Platzwahl: nur Platz 5', { finals: { final: true, thirdPlace: true, fifthSixth: true, seventhEighth: false }, finalsConfig: { preset: 'all-places', placements: [5] } },
      [...SEMIS_8, ...lastTwo('fifthSixth | 3A / 3B')]],
    ['Platzwahl: nur Platz 7', { finalsConfig: { preset: 'all-places', placements: [7] } },
      [...SEMIS_8, ...lastTwo('seventhEighth | 4A / 4B')]],
  ])('@TM-181 %s', (_name, input, lines) => {
    expect(finalLines(stored(input))).toEqual(lines);
  });

  // Alte Schalter ohne `finalsConfig`: Platz 5 oder 7 angehakt heißt „alle Plätze“, also Spiele um 7, 5 und 3.
  it.each([
    ['nur Platz 5', { final: true, thirdPlace: true, fifthSixth: true, seventhEighth: false }],
    ['nur Platz 7', { final: true, thirdPlace: true, fifthSixth: false, seventhEighth: true }],
  ])('@TM-181 alte Schalter ohne Platzwahl, %s angehakt: alle Plätze', (_name, finals) => {
    expect(finalLines(stored({ finals }))).toEqual([
      ...SEMIS_8,
      '#15 | 10:12-10:19 | Feld 1 | final | seventhEighth | 4A / 4B',
      '#16 | 10:12-10:19 | Feld 2 | final | fifthSixth | 3A / 3B',
      '#17 | 10:22-10:29 | Feld 1 | final | thirdPlace | loser#13 / loser#14',
      '#18 | 10:32-10:39 | Feld 1 | final | final | winner#13 / winner#14',
    ]);
  });

  it('@TM-181 ungleich große Gruppen (4 und 3), Vorbelegung „alle Plätze“: ohne Spiel um Platz 7', () => {
    const labels = generateFullSchedule(stored({ teamsInB: 3, finalsConfig: { preset: 'all-places' } })).allMatches
      .filter((m) => m.phase !== 'groupStage').map((m) => m.label);

    expect(labels).toEqual(['1. Halbfinale', '2. Halbfinale', 'Spiel um Platz 5', 'Spiel um Platz 3', 'Finale']);
  });

  it('@TM-181 Bezeichnungen der nachträglich erzeugten Spiele', () => {
    const labels = generateFullSchedule(stored({ finalsConfig: { preset: 'all-places' } })).allMatches
      .filter((m) => m.phase !== 'groupStage').map((m) => m.label);

    expect(labels).toEqual(['1. Halbfinale', '2. Halbfinale', 'Spiel um Platz 7', 'Spiel um Platz 5', 'Spiel um Platz 3', 'Finale']);
  });

  it('@TM-180 3 Gruppen mit als `null` gespeicherter Platzwahl: dieselben Spiele, kein Absturz', () => {
    const finalsConfig = { preset: 'top-4', placements: null } as unknown as FinalsConfig;
    const tournament = stored({ groups: 3, finalsConfig });

    expect(generateFullSchedule(tournament).allMatches.map((m) => m.id)).toEqual(tournament.matches.map((m) => m.id));
  });
});

/**
 * B2.1 – Öffnen rechnet ohne Mindestpause: gespeicherte Gruppenspiele ohne Finalspiele bekommen dieselben Fenster
 * und Zeiten wie vor dem Bau, gleich welche Mindestpause gespeichert ist. Die Zeilen (Nummer/Zeitfenster/Zeit/Feld)
 * wurden am unveränderten Stand 48ea77aa erzeugt.
 */
describe('@TM-181 Lesepfad: die Mindestpause ändert beim Öffnen nichts', () => {
  const inSlots = (tournament: Tournament): string => generateFullSchedule(tournament).allMatches
    .filter((m) => m.phase !== 'groupStage')
    .map((m) => `${String(m.matchNumber)}/${String(m.slot)}/${m.time}-${formatTime(m.endTime)}/F${String(m.field)}`)
    .join(' ');

  it.each<[string, Stored, number, string]>([
    ['4 Teams Finalrunde, Felder: 1', { finalsConfig: { preset: 'top-4' } }, 1,
      '13/7/10:02-10:09/F1 14/8/10:12-10:19/F1 15/9/10:22-10:29/F1 16/10/10:32-10:39/F1'],
    ['4 Teams Finalrunde, Felder: 2', { finalsConfig: { preset: 'top-4' } }, 2,
      '13/7/10:02-10:09/F1 14/7/10:02-10:09/F2 15/8/10:12-10:19/F1 16/9/10:22-10:29/F1'],
    ['alle Plätze, Felder: 1', { finalsConfig: { preset: 'all-places' } }, 1,
      '13/7/10:02-10:09/F1 14/8/10:12-10:19/F1 15/9/10:22-10:29/F1 16/10/10:32-10:39/F1 17/11/10:42-10:49/F1 18/12/10:52-10:59/F1'],
    ['alle Plätze, Felder: 2', { finalsConfig: { preset: 'all-places' } }, 2,
      '13/7/10:02-10:09/F1 14/7/10:02-10:09/F2 15/8/10:12-10:19/F1 16/8/10:12-10:19/F2 17/9/10:22-10:29/F1 18/10/10:32-10:39/F1'],
    ['1 Gruppe, Felder: 1', { groups: 1, perGroup: 5, finalsConfig: { preset: 'top-4' } }, 1,
      '11/11/10:42-10:49/F1 12/12/10:52-10:59/F1 13/13/11:02-11:09/F1 14/14/11:12-11:19/F1'],
    ['1 Gruppe, Felder: 2', { groups: 1, perGroup: 5, finalsConfig: { preset: 'top-4' } }, 2,
      '11/11/10:42-10:49/F1 12/11/10:42-10:49/F2 13/12/10:52-10:59/F1 14/13/11:02-11:09/F1'],
  ])('@TM-181 %s', (_name, input, numberOfFields, expected) => {
    for (const minRestSlots of [0, 1, 3]) {
      expect(inSlots({ ...stored(input), numberOfFields, minRestSlots })).toBe(expected);
      expect(generateFullSchedule({ ...stored(input), numberOfFields, minRestSlots }).restPauses).toEqual([]);
    }
  });
});
