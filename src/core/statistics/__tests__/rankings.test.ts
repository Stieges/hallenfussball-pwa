import { describe, expect, it } from 'vitest';
import { cleanSheets, fairPlayHasContent, fairPlayRanking, placementRows } from '../rankings';
import { NIKO, NIKO_TEAMS, nikoEvent, nikoMatch, nikolausturnier } from './nikolausturnier';

const teams = NIKO_TEAMS.filter(t => ['FC Nord', 'SV Süd', 'TSV Ost'].includes(t.name));

describe('@DR-072 gleiche Werte teilen sich den Rang', () => {
  it('@DR-072 FC Nord und SV Süd mit 3 Punkten auf Rang 1, TSV Ost mit 5 auf Rang 3', () => {
    const events = [
      nikoEvent('TIME_PENALTY', { teamId: NIKO.sued, playerNumber: 2 }),
      nikoEvent('TIME_PENALTY', { teamId: NIKO.nord, playerNumber: 2 }),
      nikoEvent('RED_CARD', { teamId: NIKO.ost, playerNumber: 3 }),
    ];
    const t = nikolausturnier({ teams: [...teams].reverse(), matches: [nikoMatch(1, NIKO.nord, NIKO.sued, 0, 0, { events })] });
    expect(fairPlayRanking(t).map(r => [r.rank, r.teamName, r.points])).toEqual([[1, 'FC Nord', 3], [1, 'SV Süd', 3], [3, 'TSV Ost', 5]]);
  });

  it('@DR-072 gilt auch für Zu-null-Spiele, @DR-066 absteigend', () => {
    const t = nikolausturnier({ teams, matches: [nikoMatch(1, NIKO.nord, NIKO.sued, 0, 0), nikoMatch(2, NIKO.ost, NIKO.sued, 1, 2)] });
    expect(cleanSheets(t).map(r => [r.rank, r.teamName, r.value])).toEqual([[1, 'FC Nord', 1], [1, 'SV Süd', 1], [3, 'TSV Ost', 0]]);
  });

  it('@DR-072 gilt auch für die Endplatzierung: geteilter Platz nach Teamname', () => {
    const rows = placementRows([{ place: 3, teamName: 'TuS Tal' }, { place: 1, teamName: 'SV Süd' }, { place: 1, teamName: 'FC Nord' }]);
    expect(rows).toEqual([{ place: 1, teamName: 'FC Nord' }, { place: 1, teamName: 'SV Süd' }, { place: 3, teamName: 'TuS Tal' }]);
  });
});

describe('@DR-067 Fair-Play-Tabelle gefüllt', () => {
  const laufend = nikoMatch(1, NIKO.nord, NIKO.sued, 0, 0, { matchStatus: 'running' });

  it.each([
    ['ein Nichtantritt', { decidedBy: 'forfeit' as const, forfeitAbsent: 'B' as const }],
    ['ein nicht ausgetragenes Spiel mit Stand', { matchStatus: 'skipped' as const }],
  ])('@DR-067 %s allein füllt die Tabelle nicht', (_fall, extra) => {
    expect(fairPlayHasContent(nikolausturnier({ matches: [nikoMatch(1, NIKO.nord, NIKO.sued, 2, 0, extra)] }))).toBe(false);
  });

  it('@DR-067 ein gespieltes, beendetes Spiel ohne Karte füllt die Tabelle', () => {
    expect(fairPlayHasContent(nikolausturnier({ matches: [nikoMatch(1, NIKO.nord, NIKO.sued, 2, 0)] }))).toBe(true);
  });

  it('@DR-067 eine Karte aus den Live-Ereignissen der laufenden Partie füllt die Tabelle', () => {
    const t = nikolausturnier({ matches: [laufend] });
    expect(fairPlayHasContent(t)).toBe(false);
    const events = new Map([[laufend.id, [nikoEvent('YELLOW_CARD', { teamId: NIKO.nord, playerNumber: 2 })]]]);
    expect(fairPlayHasContent(t, events)).toBe(true);
  });
});
