/**
 * Mehrere Runden bei „Jeder gegen jeden“ (@TM-152, @TM-153): Die Rundenzahl legt fest, wie oft jede Paarung gespielt
 * wird. Jede weitere Runde ist eine Kopie der Runde davor mit getauschtem Heim/Gast und folgt ihr vollständig
 * (Runde 1 vor Runde 2 …). Die Reihenfolge der Zeitfenster einer weiteren Runde wird so gewählt, dass die Mindestpause
 * auch über die Rundengrenze hält. Hat die erste Runde leere Fenster (eingeplante Pausen, @W4-051), bleiben sie erhalten
 * (`repeatRoundsGaps.ts`). Reines Modul ohne React.
 */
import type { Match, Tournament } from '../../types/tournament';
import { generateGroupStageMatchId } from '../../utils/idGenerator';
import { matchTeamIds } from '../models/matchSlot';
import { nextGapRound } from './repeatRoundsGaps';

export const ROUND_COUNT_MIN = 1;
export const ROUND_COUNT_MAX = 10;

export type RoundCountHint = 'min' | 'max' | null;

/** Begrenzt eine Eingabe auf 1–10 (Tippfehler-Schutz, @TM-153) und meldet, welche Grenze gegriffen hat. */
export function clampRoundCount(value: number): { rounds: number; hint: RoundCountHint } {
  if (!Number.isFinite(value) || value < ROUND_COUNT_MIN) { return { rounds: ROUND_COUNT_MIN, hint: 'min' }; }
  if (value > ROUND_COUNT_MAX) { return { rounds: ROUND_COUNT_MAX, hint: 'max' }; }
  return { rounds: Math.floor(value), hint: null };
}

/**
 * Rundenzahl, mit der der Spielplan erzeugt wird: nur bei „Jeder gegen jeden“ (ohne Angabe gilt wie im Assistenten
 * „Jeder gegen jeden“), sonst 1 (@TM-140 später).
 */
export function effectiveRoundCount(tournament: Partial<Pick<Tournament, 'groupSystem' | 'numberOfRounds'>>): number {
  if ((tournament.groupSystem ?? 'roundRobin') !== 'roundRobin') { return 1; }
  return clampRoundCount(tournament.numberOfRounds ?? ROUND_COUNT_MIN).rounds;
}

export interface RepeatRoundsOptions {
  minRestSlots: number;
  /** Rechenbudget je Suche (Vorgabe ROUND_ORDER_NODE_BUDGET); nur zum Prüfen des Rückfalls kleiner setzen. */
  nodeBudget?: number;
  /** Nur zum Prüfen: zählt Suchen und die größte Zahl an Suchschritten einer Suche (unabhängig vom Budget-Zähler). */
  stats?: RepeatRoundsStats;
  slotDurationMinutes: number;
  breakBetweenSlotsMinutes: number;
  startTime?: Date;
}

export interface RepeatRoundsStats {
  searches: number;
  maxStepsPerSearch: number;
}

const slotOf = (match: Match): number => match.slot ?? match.round - 1;

/** Kandidaten für die Reihenfolge der Zeitfenster: Drehungen vorwärts, dann rückwärts (erste = unverändert). */
function slotOrderCandidates(slotCount: number): number[][] {
  const forward = Array.from({ length: slotCount }, (_, i) => i);
  const backward = [...forward].reverse();
  const rotations = (order: number[]): number[][] =>
    order.map((_, shift) => [...order.slice(shift), ...order.slice(0, shift)]);
  return [...rotations(forward), ...rotations(backward)];
}

/** Zahl der Verstöße gegen die Mindestpause in einer Folge von Zeitfenstern (je Fenster die Teams). */
function restViolations(slots: readonly (readonly string[])[], minRestSlots: number): number {
  const last = new Map<string, number>();
  let violations = 0;
  slots.forEach((teams, index) => {
    for (const team of teams) {
      const previous = last.get(team);
      if (previous !== undefined && index - previous < minRestSlots + 1) { violations++; }
      last.set(team, index);
    }
  });
  return violations;
}

/** Kleinster Abstand in Zeitfenstern zwischen zwei Spielen desselben Teams (unendlich, wenn keiner zweimal spielt). */
function smallestGap(slots: readonly (readonly string[])[]): number {
  const last = new Map<string, number>();
  let gap = Number.POSITIVE_INFINITY;
  slots.forEach((teams, index) => teams.forEach((team) => {
    const previous = last.get(team);
    if (previous !== undefined) { gap = Math.min(gap, index - previous); }
    last.set(team, index);
  }));
  return gap;
}

/**
 * Rechenbudget je Suche nach einer Anordnung ohne Verstoß, in Suchschritten (jeder Versuch, ein Spiel in ein
 * Zeitfenster zu legen, zählt; nie in Zeit).
 */
export const ROUND_ORDER_NODE_BUDGET = 50_000;

type Slots = readonly (readonly Match[])[];

const teamsOfSlots = (slots: Slots): string[][] => slots.map((matches) => matches.flatMap((match) => matchTeamIds(match)));

/**
 * Rücksetzsuche: ordnet die Spiele der Runde davor neu in höchstens `slotLimit` Zeitfenster mit je höchstens
 * `maxPerSlot` Spielen hinter ihr an, ohne Verstoß gegen die Mindestpause (innerhalb der Runde und über die Grenze).
 * Mit `fixedSizes` hat Fenster i genau `fixedSizes[i]` Spiele (Größenfolge der Runde davor, keine Zusatzfenster),
 * sonst volle Fenster zuerst. Bevorzugt Spiele der Teams mit den meisten offenen Spielen, dann mit der längsten Pause.
 * Null, wenn im Budget keine Anordnung gefunden.
 */
function searchArrangement(
  previous: Slots, minRestSlots: number, maxPerSlot: number, slotLimit: number, budget: number,
  fixedSizes: readonly number[] | null = null,
  stats?: RepeatRoundsStats,
): Match[][] | null {
  const previousCount = previous.length;
  const matches = previous.flat();
  const teams = matches.map((match) => matchTeamIds(match));
  const last = new Map<string, number>();
  teamsOfSlots(previous).forEach((slotTeams, index) => slotTeams.forEach((team) => last.set(team, index)));
  const used = new Array<boolean>(matches.length).fill(false);
  const arrangement: Match[][] = [];
  let open = matches.length;
  let nodes = 0;
  let steps = 0; // eigener Zähler je Aufruf von fill/pick – belegt im Test, dass das Budget wirklich greift

  const rested = (match: number, position: number): boolean =>
    teams[match].every((team) => position - (last.get(team) ?? Number.NEGATIVE_INFINITY) >= minRestSlots + 1);
  const remaining = new Map<string, number>();
  teams.flat().forEach((team) => remaining.set(team, (remaining.get(team) ?? 0) + 1));
  const waitOf = (match: number): number => Math.max(...teams[match].map((team) => last.get(team) ?? -1));
  const urgencyOf = (match: number): number => teams[match].reduce((sum, team) => sum + (remaining.get(team) ?? 0), 0);

  function fill(slot: number): boolean {
    if (open === 0) { return true; }
    if (slot >= slotLimit || open > (slotLimit - slot) * maxPerSlot) { return false; }
    steps++;
    if (++nodes > budget) { return false; }
    const position = previousCount + slot;
    const candidates = matches.map((_, index) => index)
      .filter((index) => !used[index] && rested(index, position))
      .sort((a, b) => urgencyOf(b) - urgencyOf(a) || waitOf(a) - waitOf(b) || a - b);
    const chosen: number[] = [];
    const busy = new Set<string>();

    function commit(): boolean {
      const saved = chosen.flatMap((index) => teams[index].map((team) => [team, last.get(team)] as const));
      chosen.forEach((index) => {
        used[index] = true;
        teams[index].forEach((team) => { last.set(team, position); remaining.set(team, (remaining.get(team) ?? 1) - 1); });
      });
      open -= chosen.length;
      arrangement.push(chosen.map((index) => matches[index]));
      if (fill(slot + 1)) { return true; }
      arrangement.pop();
      open += chosen.length;
      chosen.forEach((index) => {
        used[index] = false;
        teams[index].forEach((team) => remaining.set(team, (remaining.get(team) ?? 0) + 1));
      });
      saved.reverse().forEach(([team, value]) => { if (value === undefined) { last.delete(team); } else { last.set(team, value); } });
      return false;
    }

    function pick(from: number, size: number): boolean {
      steps++;
      if (++nodes > budget) { return false; }
      if (chosen.length === size) { return commit(); }
      for (let i = from; i < candidates.length && nodes <= budget; i++) {
        const index = candidates[i];
        if (teams[index].some((team) => busy.has(team))) { continue; }
        chosen.push(index); teams[index].forEach((team) => busy.add(team));
        if (pick(i + 1, size)) { return true; }
        chosen.pop(); teams[index].forEach((team) => busy.delete(team));
      }
      return false;
    }

    if (fixedSizes !== null) {
      const size = fixedSizes[slot] ?? 0;
      return size >= 1 && size <= open && pick(0, size);
    }
    for (let size = Math.min(maxPerSlot, open); size >= 1; size--) {
      if (pick(0, size)) { return true; }
      if (nodes > budget) { return false; }
    }
    return false;
  }

  const found = fill(0);
  if (stats) { stats.searches++; stats.maxStepsPerSearch = Math.max(stats.maxStepsPerSearch, steps); }
  return found ? arrangement : null;
}

/**
 * Anordnung der nächsten Runde: zuerst eine Drehung der Zeitfenster ohne zusätzlichen Verstoß (unverändert zuerst),
 * sonst die Rücksetzsuche mit der verlangten Pause – erst in der Größenfolge der Runde davor (gleiche Fensterzahl,
 * Turnier wird nicht länger), dann mit variablen Größen und bis zu „Mindestpause + 1“ zusätzlichen Fenstern (kostet
 * Zeit, hält aber die Pause). Erst danach wird die Pause je ein Fenster gelockert, zuletzt die Drehung mit den
 * wenigsten Verstößen.
 */
function arrangeNextRound(
  previous: Slots, minRestSlots: number, maxPerSlot: number, budget: number, stats?: RepeatRoundsStats,
): Match[][] {
  const previousTeams = teamsOfSlots(previous);
  const ownViolations = restViolations(previousTeams, minRestSlots);
  let best = slotOrderCandidates(previous.length)[0];
  let bestScore = Number.POSITIVE_INFINITY;
  for (const order of slotOrderCandidates(previous.length)) {
    const score = restViolations([...previousTeams, ...order.map((index) => previousTeams[index])], minRestSlots);
    if (score < bestScore) { best = order; bestScore = score; }
    if (score === 2 * ownViolations) { break; }
  }
  const rotated = best.map((index) => [...previous[index]]);
  if (bestScore === 2 * ownViolations) { return rotated; }
  const sizes = previous.map((matches) => matches.length);
  for (let rest = minRestSlots; rest >= 0; rest--) {
    const sameShape = searchArrangement(previous, rest, maxPerSlot, previous.length, budget, sizes, stats);
    if (sameShape) { return sameShape; }
    for (let extra = 0; extra <= rest + 1; extra++) {
      const found = searchArrangement(previous, rest, maxPerSlot, previous.length + extra, budget, null, stats);
      if (found) { return found; }
    }
  }
  return rotated;
}

/** Kopie eines Spiels für die nächste Runde: neue ID, Heim und Gast getauscht. */
const mirrored = (match: Match, field: number, slot: number, scheduledTime: Date | undefined): Match => ({
  ...match,
  id: generateGroupStageMatchId(),
  slotA: match.slotB,
  slotB: match.slotA,
  field,
  slot,
  round: slot + 1,
  scheduledTime,
});

/** Erste Runde mit leeren Fenstern: nicht verdichten, Lücken übernehmen; Felder bleiben je Spiel. */
function repeatWithGaps(
  firstRound: readonly Match[], rounds: number, minRestSlots: number, timeOf: (slot: number) => Date | undefined,
): Match[] {
  const offset = Math.min(...firstRound.map(slotOf));
  const length = Math.max(...firstRound.map(slotOf)) - offset + 1;
  let previous: Match[][] = Array.from({ length }, (_, position) => firstRound
    .filter((match) => slotOf(match) - offset === position)
    .sort((a, b) => a.field - b.field)
    .map((match) => ({ ...match, slot: position, round: position + 1, scheduledTime: timeOf(position) })));
  // Schafft schon die erste Runde die Mindestpause nicht, gilt über die Grenze das, was sie schafft.
  const restSlots = Math.min(minRestSlots, smallestGap(teamsOfSlots(previous)) - 1);
  const result: Match[] = previous.flat();
  let nextSlot = previous.length;
  for (let round = 1; round < rounds; round++) {
    const { lead, windows } = nextGapRound(previous, restSlots);
    const start = nextSlot + lead;
    previous = windows.map((matches, position) => matches.map((match) =>
      mirrored(match, match.field, start + position, timeOf(start + position))));
    result.push(...previous.flat());
    nextSlot = start + windows.length;
  }
  return result;
}

/**
 * Hängt an die Spiele der ersten Runde die Runden 2 … `rounds` an. Runde k enthält die Spiele der Runde k−1 mit
 * getauschtem Heim/Gast; ihre Zeitfenster liegen hinter der Runde k−1. Felder wie im Fenster gleicher Position der
 * Runde davor, wenn es gleich viele Spiele hat, sonst die bisher am wenigsten genutzten Felder.
 */
export function repeatRounds(firstRound: readonly Match[], rounds: number, options: RepeatRoundsOptions): Match[] {
  if (rounds <= 1 || firstRound.length === 0) { return [...firstRound]; }
  const step = (options.slotDurationMinutes + options.breakBetweenSlotsMinutes) * 60_000;
  const timeOf = (slot: number): Date | undefined =>
    options.startTime ? new Date(options.startTime.getTime() + slot * step) : undefined;

  const occupied = [...new Set(firstRound.map(slotOf))].sort((a, b) => a - b);
  // Leere Fenster sind eingeplante Pausen (@W4-051) – dann darf nichts verdichtet werden.
  if (occupied[occupied.length - 1] - occupied[0] >= occupied.length) {
    return repeatWithGaps(firstRound, rounds, options.minRestSlots, timeOf);
  }

  // Ohne Lücken: Runde 1 auf Start 0 legen.
  const bySlot: Match[][] = occupied.map((slot, position) => firstRound
    .filter((match) => slotOf(match) === slot)
    .sort((a, b) => a.field - b.field)
    .map((match) => ({ ...match, slot: position, round: position + 1, scheduledTime: timeOf(position) })));

  // Schafft schon die erste Runde die Mindestpause nicht, gilt über die Grenze das, was sie schafft (nie schlechter).
  const restSlots = Math.min(options.minRestSlots, smallestGap(teamsOfSlots(bySlot)) - 1);

  const result: Match[] = bySlot.flat();
  const fieldPool = [...new Set(firstRound.map((match) => match.field))].sort((a, b) => a - b);
  const fieldUse = new Map<number, number>(fieldPool.map((field) => [field, 0]));
  result.forEach((match) => fieldUse.set(match.field, (fieldUse.get(match.field) ?? 0) + 1));
  const leastUsed = (count: number): number[] => [...fieldPool]
    .sort((a, b) => (fieldUse.get(a) ?? 0) - (fieldUse.get(b) ?? 0) || a - b)
    .slice(0, count)
    .sort((a, b) => a - b);
  const maxPerSlot = Math.max(...bySlot.map((matches) => matches.length));
  let previous: Match[][] = bySlot;
  let nextSlot = bySlot.length;
  for (let round = 1; round < rounds; round++) {
    const arranged = arrangeNextRound(
      previous, restSlots, maxPerSlot, options.nodeBudget ?? ROUND_ORDER_NODE_BUDGET, options.stats,
    );
    const next = arranged.map((matches, position) => {
      const slot = nextSlot++;
      const fields = previous[position]?.length === matches.length
        ? previous[position].map((match) => match.field)
        : leastUsed(matches.length);
      fields.forEach((field) => fieldUse.set(field, (fieldUse.get(field) ?? 0) + 1));
      return matches.map((match, index) => mirrored(match, fields[index] ?? match.field, slot, timeOf(slot)));
    });
    next.forEach((matches) => result.push(...matches));
    previous = next;
  }
  return result;
}
