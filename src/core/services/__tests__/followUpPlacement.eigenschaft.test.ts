/**
 * Eigenschaftstest „Nachrücken statt doppelt“ (@TM-217 bis @TM-221, Plan Finalrunde § 3.11, Aufgabe B1.3a) gegen die echte
 * Funktion: Zufallsfolgen aus Abschlüssen, Anpfiffen, zurückgenommenen Anpfiffen und Handsetzungen mit fester Startzahl.
 */
import { describe, expect, it } from 'vitest';
import { planMatchSides, placeFollowUps } from '../followUpPlacement';
import { slotTeamId } from '../../models/matchSlot';
import type { Match, Tournament } from '../../../types/tournament';
import { eingriff, mischen, offeneRaenge, teamsOf, turnierAus, VORLAGEN, zufall } from './nachrueckenKit';

const LAEUFE = 400;
const SCHRITTE = 14;
const PLATZIERUNG = ['thirdPlace', 'fifthSixth', 'seventhEighth'];

interface Seite { match: Match; team: string | undefined; rank: number; group: string; fest: boolean; platz: boolean }

function seiten(t: Tournament): Seite[] {
  return t.matches.flatMap((match) => (['A', 'B'] as const).map((side) => {
    const slot = side === 'A' ? match.slotA : match.slotB;
    const origin = side === 'A' ? match.originA : match.originB;
    const team = slotTeamId(slot);
    const hand = slot.kind === 'team' && slot.resolvedFrom === undefined;
    return {
      match,
      team,
      rank: origin?.kind === 'groupRank' ? origin.rank : 0,
      group: origin?.kind === 'groupRank' ? origin.group : '',
      fest: match.matchStatus !== 'scheduled' || hand,
      platz: PLATZIERUNG.includes(match.finalType ?? ''),
    };
  }));
}

function zusagen(t: Tournament, group: string, ranking: readonly string[], offen: readonly number[], wo: string): void {
  const alle = seiten(t);
  const haupt = alle.filter((s) => !s.platz);
  const aufHaupt = new Set(haupt.flatMap((s) => (s.team === undefined ? [] : [s.team])));
  const qualifiziert = ranking.filter((_, i) => haupt.some((s) => s.group === group && s.rank === i + 1) && !offen.includes(i + 1));
  const frei = alle.filter((s) => s.group === group && !s.fest);
  for (const s of frei.filter((f) => !f.platz && f.team !== undefined)) {
    // Zusage 1: kein Team in zwei Hauptspielen
    expect(haupt.filter((h) => h.team === s.team), `${wo}: doppelt`).toHaveLength(1);
    // Zusage 2: kein nicht qualifiziertes Team, solange ein qualifiziertes in keinem Hauptspiel steht
    if (!qualifiziert.includes(s.team ?? '')) {
      expect(qualifiziert.filter((q) => !aufHaupt.has(q)), `${wo}: Qualifiziertes fehlt`).toEqual([]);
    }
  }
  // Zusage 3: ohne offenen Platz keine leere Seite, solange ein Team der Gruppe noch nicht vergeben ist
  if (offen.length === 0) {
    for (const s of frei.filter((f) => f.team === undefined)) {
      const vergeben = new Set(alle.filter((v) => !v.platz || (s.platz && (v.fest || v.group === group))).map((v) => v.team));
      expect(ranking.filter((team) => !vergeben.has(team)), `${wo}: leer trotz freiem Team`).toEqual([]);
    }
  }
}

describe('@TM-217 @TM-221 Eigenschaften über Zufallsfolgen', () => {
  it.each(Object.keys(VORLAGEN) as Array<keyof typeof VORLAGEN>)('Vorlage %s: nie doppelt, nie unnötig leer, je Seite ein Hinweis', (name) => {
    let nachgerueckt = 0;
    for (let lauf = 0; lauf < LAEUFE; lauf++) {
      const r = zufall(9000 + lauf);
      let t = turnierAus(name);
      for (let schritt = 0; schritt < SCHRITTE; schritt++) {
        const group = VORLAGEN[name].gruppen[Math.floor(r() * VORLAGEN[name].gruppen.length)];
        const ranking = mischen(r, teamsOf(group));
        const offen = offeneRaenge(r);
        const wo = `${name} Lauf ${String(lauf)} Schritt ${String(schritt)}`;
        const plan = planMatchSides(t.matches, group, ranking, offen);
        expect(new Set(plan.map((p) => `${p.matchId}${p.side}`)).size, `${wo}: eine Zeile je Seite`).toBe(plan.length);
        nachgerueckt += plan.filter((p) => p.notice?.kind === 'started_follow_up' && p.notice.current !== null).length;
        t = placeFollowUps(t, group, ranking, offen).tournament;
        zusagen(t, group, ranking, offen, wo);
        // derselbe Abschluss noch einmal ändert nichts
        expect(placeFollowUps(t, group, ranking, offen).changed, `${wo}: wiederholbar`).toEqual([]);
        for (let i = Math.floor(r() * 3); i > 0; i--) {
          t = eingriff(r, t);
        }
      }
    }
    expect(nachgerueckt).toBeGreaterThan(0);
  });
});
