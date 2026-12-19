/**
 * @TM-164 (docs/anforderungen/2026-10-01_turniermodi.md): Im Spielplan stehen alle Spiele der Finalrunde unter „Finalrunde“
 * und keines unter „Gruppenphase“ – auch wenn die gespeicherten Spiele nicht „Gruppenspiele zuerst“ geliefert werden (die
 * Cloud liefert Spiele ohne Reihenfolge-Garantie). Ebene dieser Datei: Rechenkern (generateFullSchedule → phases).
 * Befund C-FINALRUNDE-TABELLE-NUR-LETZTES.
 */
import { describe, expect, it } from 'vitest';
import { generateFullSchedule } from '../scheduleGenerator';
import type { Tournament } from '../../../types/tournament';
import { geladenesTurnier } from './spielplanPhasenFixture';

function pruefe(tournament: Tournament, finalIds: string[]): void {
  const schedule = generateFullSchedule(tournament);
  const gruppe = schedule.phases.find((p) => p.name === 'groupStage');
  const finale = schedule.phases.filter((p) => p.name !== 'groupStage').flatMap((p) => p.matches);
  expect(finale.map((m) => m.id).sort()).toEqual([...finalIds].sort());
  expect(gruppe?.matches.some((m) => finalIds.includes(m.id))).toBe(false);
  expect(gruppe?.matches.every((m) => m.phase === 'groupStage')).toBe(true);
  const anstoss = finale.map((m) => m.startTime.getTime());
  expect(anstoss).toEqual([...anstoss].sort((a, b) => a - b));
}

describe('@TM-164 Im Spielplan stehen alle Spiele der Finalrunde unter „Finalrunde“', () => {
  it('@TM-164 Zeile 1 [Rechenkern]: Halbfinale 1, Halbfinale 2, Spiel um Platz 3 und Finale stehen alle in der Finalrunde, keines in der Gruppenphase', () => {
    const { tournament, finalIds } = geladenesTurnier(8, 2, { preset: 'top-4' });
    expect(finalIds).toHaveLength(4);
    pruefe(tournament, finalIds);
  });

  it('@TM-164 Zeile 2 [Rechenkern]: Viertelfinale 1 bis 4, Halbfinale 1 und 2 und Finale stehen alle in der Finalrunde, keines in der Gruppenphase', () => {
    const { tournament, finalIds } = geladenesTurnier(8, 2, { preset: 'none' }, true);
    expect(finalIds).toHaveLength(7);
    pruefe(tournament, finalIds);
  });
});

describe('@ZP-113 „Ende etwa“ über der Spielliste nennt das Ende des letzten Spiels', () => {
  it('@ZP-113 Zeile „Ende etwa 11:30 Uhr“ [Rechenkern]: auch bei ungeordnet gespeicherten Spielen ist das Turnierende das späteste Spielende', () => {
    const { tournament } = geladenesTurnier(8, 2, { preset: 'top-4' });
    const schedule = generateFullSchedule(tournament);
    const spaetestes = Math.max(...schedule.allMatches.map((m) => m.endTime.getTime()));
    expect(schedule.endTime.getTime()).toBe(spaetestes);
  });
});
