import { generateFullSchedule } from '../scheduleGenerator';
import { createMockTeams, createMockTournament } from '../../../test/factories';
import { testUuid } from '../../../test/testIds';
import type { FinalsConfig, Match, Tournament } from '../../../types/tournament';

/**
 * Gespeichertes Turnier (mit Phase je Spiel), in „ungünstiger“ Reihenfolge geladen: Finalspiele zwischen die Gruppenspiele gemischt.
 * `viertelfinale`: Der Erzeuger legt für 1 und 2 Gruppen keine Viertelfinale an (A-12a); gespeicherte Spiele können sie tragen,
 * deshalb wird die Finalrunde hier aus den Gruppenspielen eines 2 × 4-Turniers von Hand gespeichert.
 */
export function geladenesTurnier(teams: number, groups: number, finalsConfig: FinalsConfig, viertelfinale = false): { tournament: Tournament; finalIds: string[] } {
  const base = createMockTournament({
    teams: createMockTeams(teams, groups), numberOfTeams: teams, numberOfGroups: groups,
    groupSystem: 'groupsAndFinals', finalsConfig,
  });
  const fresh = generateFullSchedule(base);
  const toStored = (m: (typeof fresh.allMatches)[number], i: number): Match => ({
    id: m.id, round: i + 1, field: m.field, slot: m.slot, slotA: m.slotA, slotB: m.slotB, group: m.group,
    isFinal: m.phase !== 'groupStage', phase: m.phase, finalType: m.finalType, label: m.label,
    matchNumber: m.matchNumber, scheduledTime: m.startTime,
  });
  const stored: Match[] = fresh.allMatches.map(toStored);
  if (viertelfinale) {
    const gruppenspiele = stored.filter((m) => !m.isFinal);
    const letzterAnstoss = Math.max(...gruppenspiele.map((m) => new Date(m.scheduledTime!).getTime()));
    const vorlage = gruppenspiele[0];
    const runden: { phase: string; label: string }[] = [
      ...[1, 2, 3, 4].map((n) => ({ phase: 'quarterfinal', label: `${String(n)}. Viertelfinale` })),
      { phase: 'semifinal', label: '1. Halbfinale' }, { phase: 'semifinal', label: '2. Halbfinale' }, { phase: 'final', label: 'Finale' },
    ];
    const finale: Match[] = runden.map((r, i) => ({
      ...vorlage, id: testUuid(900 + i), round: gruppenspiele.length + i + 1, slot: gruppenspiele.length + i, isFinal: true, phase: r.phase,
      label: r.label, matchNumber: gruppenspiele.length + i + 1, scheduledTime: new Date(letzterAnstoss + (i + 1) * 15 * 60000), group: undefined,
    }));
    stored.splice(0, stored.length, ...gruppenspiele, ...finale);
  }
  const finals = stored.filter((m) => m.isFinal);
  const groupsOnly = stored.filter((m) => !m.isFinal);
  // Finalspiele abwechselnd zwischen die Gruppenspiele gemischt, das letzte Gruppenspiel ganz hinten
  const mixed: Match[] = [...groupsOnly];
  finals.reverse().forEach((f, i) => mixed.splice(1 + i * 2, 0, f));
  return { tournament: { ...base, matches: mixed }, finalIds: finals.map((f) => f.id) };
}
