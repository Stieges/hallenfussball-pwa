/**
 * Test-Hilfen für die Oberfläche „Weiterkommen festlegen“: Halbfinale 1 „beide nicht angetreten“, Finale und Spiel um
 * Platz 3 warten auf seinen Ausgang. Nur Testumgebung.
 */
import { teamSlot } from '../core/models/matchSlot';
import type { Match, Tournament } from '../types/tournament';
import { ADV, advancementTournament } from './advancementKit';

export const BOTH_ABSENT: Partial<Match> = {
  matchStatus: 'finished', scoreA: 0, scoreB: 0, decidedBy: 'forfeit', forfeitAbsent: 'both',
};

export function patchMatch(t: Tournament, id: string, change: Partial<Match>): Tournament {
  return { ...t, matches: t.matches.map((m) => (m.id === id ? { ...m, ...change } : m)) };
}

/** Halbfinale 1 ist gewertet (beide fehlten), mit Bezeichnungen wie in der App. */
export function bothAbsentTournament(change: Partial<Match> = {}): Tournament {
  let t = advancementTournament({ id: 'T-adv' });
  t = patchMatch(t, ADV.hf1, { ...BOTH_ABSENT, label: '1. Halbfinale', ...change });
  t = patchMatch(t, ADV.finale, { label: 'Finale' });
  t = patchMatch(t, ADV.platz3, { label: 'Spiel um Platz 3' });
  return t;
}

/** Finale bzw. Platzierungsspiel mit zwei festen Teams, selbst gewertet. */
export function bothAbsentAt(id: string): Tournament {
  const t = bothAbsentTournament();
  const sides = id === ADV.finale
    ? { slotA: teamSlot(ADV.berg), slotB: teamSlot(ADV.sued) }
    : id === ADV.platz3 ? { slotA: teamSlot(ADV.nord), slotB: teamSlot(ADV.mitte) } : {};
  return patchMatch(patchMatch(t, ADV.hf1, { matchStatus: 'scheduled', forfeitAbsent: undefined, decidedBy: undefined }), id, { ...BOTH_ABSENT, ...sides });
}
