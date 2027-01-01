/** @W3-050 bei „Teams pfeifen“: eine Wahl von Hand ändert andere Spiele nur, wenn sonst jemand doppelt wäre. */
import { describe, it, expect } from 'vitest';
import { assignRefereesWithChoices } from '../handOverlay';
import { plan, turnier, verstoesse, TEAMS_PFEIFEN } from './teamRefereeKit';

const t = turnier(8, 3);
const spiele = plan(t);
const ohne = spiele.map((m) => ({ ...m, referee: undefined }));
const wahl = (id: string, referee: number) => assignRefereesWithChoices(ohne, t.teams, TEAMS_PFEIFEN, [[id, referee]]);
const geaendert = (neu: ReturnType<typeof wahl>): string[] => neu.filter((m, i) => m.referee !== spiele[i].referee).map((m) => m.id);
const zeitgleich = (a: (typeof spiele)[number], b: (typeof spiele)[number]) => a.startTime < b.endTime && b.startTime < a.endTime;
const nummern = t.teams.map((_, i) => i + 1);
const frei = (ziel: (typeof spiele)[number], nr: number) => spiele.every((m) => !zeitgleich(m, ziel)
  || (m.referee !== nr && ![m.originalTeamA, m.originalTeamB].includes(t.teams[nr - 1].id)));

describe('@W3-050 Wahl von Hand bei „Teams pfeifen“', () => {
  it('ein freies Team: genau dieses Spiel ändert sich', () => {
    const faelle = spiele.flatMap((m) => nummern.filter((nr) => nr !== m.referee && frei(m, nr)).map((nr) => [m.id, nr] as const));
    expect(faelle.length).toBeGreaterThan(0);
    for (const [id, nr] of faelle) { expect(geaendert(wahl(id, nr))).toEqual([id]); }
  });

  it('das Team des Parallelspiels: nur das doppelte Spiel wird neu besetzt, nie mit spielendem Team', () => {
    const faelle = spiele.flatMap((m) => spiele
      .filter((o) => o !== m && zeitgleich(o, m) && o.referee !== undefined)
      .map((o) => [m, o] as const));
    expect(faelle.length).toBeGreaterThan(0);
    for (const [ziel, doppelt] of faelle) {
      const neu = wahl(ziel.id, doppelt.referee!);
      expect(geaendert(neu).filter((id) => id !== ziel.id && id !== doppelt.id)).toEqual([]);
      expect(neu.find((m) => m.id === doppelt.id)!.referee).not.toBe(doppelt.referee);
      // Die Wahl selbst darf die Regeln verletzen (@W3-011), das neu besetzte Spiel nicht.
      expect(verstoesse(neu, t.teams).filter((v) => v.startsWith(`${String(doppelt.matchNumber)}/`))).toEqual([]);
    }
  });
});
