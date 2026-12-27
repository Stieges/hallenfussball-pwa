/**
 * Weitere Runde, wenn die erste Runde leere Zeitfenster hat (@W4-051, @TM-152): Die Lücken sind eingeplante Pausen und
 * bleiben erhalten. Die nächste Runde ist eine Drehung (vorwärts oder rückwärts) der Fensterfolge der Vorrunde samt
 * Lücken, davor so wenige leere Fenster, dass die Pause auch über die Rundengrenze hält. Die kürzeste Folge gewinnt.
 * Es gibt immer eine Lösung (dieselbe Folge, davor höchstens `restSlots` leere Fenster) – keine Suche, kein Budget.
 */
import type { Match } from '../../types/tournament';
import { matchTeamIds } from '../models/matchSlot';

export interface GapRound {
  /** Leere Fenster vor der Runde (Pause über die Rundengrenze). */
  lead: number;
  /** Fensterfolge der Runde; leere Listen sind eingeplante Pausen, Anfang und Ende sind belegt. */
  windows: Match[][];
}

const teamsOf = (window: readonly Match[]): string[] => window.flatMap((match) => matchTeamIds(match));

function trim(windows: readonly Match[][]): Match[][] {
  const first = windows.findIndex((w) => w.length > 0);
  let end = windows.length;
  while (end > first && windows[end - 1].length === 0) { end--; }
  return windows.slice(first, end);
}

/** Erstes und letztes Fenster je Team; null, wenn ein Team innerhalb der Folge zu kurz pausiert. */
function span(windows: readonly Match[][], restSlots: number): { first: Map<string, number>; last: Map<string, number> } | null {
  const first = new Map<string, number>();
  const last = new Map<string, number>();
  for (const [index, window] of windows.entries()) {
    for (const team of teamsOf(window)) {
      const previous = last.get(team);
      if (previous !== undefined && index - previous < restSlots + 1) { return null; }
      if (previous === undefined) { first.set(team, index); }
      last.set(team, index);
    }
  }
  return { first, last };
}

export function nextGapRound(previous: readonly Match[][], restSlots: number): GapRound {
  const before = span(previous, 0);
  const rotations = (order: Match[][]): Match[][][] => order.map((_, shift) => [...order.slice(shift), ...order.slice(0, shift)]);
  const forward = [...previous];
  let best: GapRound | null = null;
  for (const candidate of [...rotations(forward), ...rotations([...forward].reverse())]) {
    const windows = trim(candidate);
    const own = span(windows, restSlots);
    if (!own) { continue; }
    let lead = 0;
    own.first.forEach((start, team) => {
      const end = before?.last.get(team);
      if (end !== undefined) { lead = Math.max(lead, restSlots + 1 - (previous.length - end + start)); }
    });
    if (!best || lead + windows.length < best.lead + best.windows.length) { best = { lead, windows }; }
  }
  // die unveränderte Folge hält die Pause immer (restSlots ist höchstens die der ersten Runde)
  return best ?? { lead: restSlots, windows: forward };
}
