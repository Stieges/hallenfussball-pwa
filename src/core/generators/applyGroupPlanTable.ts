/**
 * Vorberechneter Plan für eine Gruppe mit 5 bis 8 Teams auf 2 oder mehr Feldern (@W4-052): Tabelle lesen und
 * entscheiden, ob er den bisherigen Plan ersetzt. Reines Modul ohne React.
 */
import type { Match } from '../../types/tournament';
import { generateGroupStageMatchId } from '../../utils/idGenerator';
import { teamSlot } from '../models/matchSlot';
import type { GroupPhaseScheduleOptions } from './fairScheduler';
import { GROUP_PLAN_TABLE } from './groupPlanTable';
import { measurePlanQuality } from './planQuality';

/** Die Tabelle gilt nur für diese Mindestpause (in Zeitfenstern). */
const TABLE_MIN_REST_SLOTS = 1;
/**
 * Zeilen, die nur für eine Runde gelten: Mit den angehängten Runden (`repeatRounds`) stünde ein Team öfter auf derselben
 * Seite bzw. Feld als beim bisherigen Weg, bei 7 Teams wäre auch die Wartezeit länger – bei gleicher Dauer (@W4-052).
 */
const SINGLE_ROUND_ONLY: ReadonlySet<string> = new Set(['5/2', '7/2']);
/** Rechenungenauigkeit beim Vergleich der Spreizung (Bruchzahlen). */
const SPREAD_TOLERANCE = 1e-9;

/** Plan aus der Tabelle, sonst null (mehrere Gruppen oder Runden, andere Größe, andere Mindestpause, DFB-Schlüssel). */
export function tableGroupPlan(options: GroupPhaseScheduleOptions): Match[] | null {
  if (options.groups.size !== 1 || options.minRestSlotsPerTeam !== TABLE_MIN_REST_SLOTS || options.dfbPatternCode) {
    return null;
  }
  const [groupId, teams] = [...options.groups][0];
  // Mehr Felder, als gleichzeitig Spiele möglich sind, zählen wie das Maximum.
  const usableFields = Math.min(options.numberOfFields, Math.floor(teams.length / 2));
  const key = `${teams.length}/${usableFields}`;
  if (!(key in GROUP_PLAN_TABLE) || ((options.roundCount ?? 1) > 1 && SINGLE_ROUND_ONLY.has(key))) { return null; }

  const step = (options.slotDurationMinutes + options.breakBetweenSlotsMinutes) * 60_000;
  const fieldsUsed = new Map<number, number>();
  return GROUP_PLAN_TABLE[key].split(' ').map((entry) => {
    const [slot, home, away] = entry.split('.').map(Number);
    const field = (fieldsUsed.get(slot) ?? 0) + 1;
    fieldsUsed.set(slot, field);
    return {
      id: generateGroupStageMatchId(),
      round: slot + 1,
      field,
      slot,
      slotA: teamSlot(teams[home].id),
      slotB: teamSlot(teams[away].id),
      group: groupId,
      scheduledTime: options.startTime ? new Date(options.startTime.getTime() + slot * step) : undefined,
    };
  });
}

/**
 * Der Tabellenplan ersetzt den bisherigen nur, wenn er die Bedingungen hält (Mindestpause, Seite höchstens zweimal in
 * Folge), in keinem Punkt schlechter ist und in mindestens einem besser – oder der bisherige die Seitenregel verletzt.
 */
export function preferTablePlan(current: readonly Match[], table: readonly Match[], minRest: number): boolean {
  const before = measurePlanQuality(current);
  const after = measurePlanQuality(table);
  if (after.sideStreak > 2 || after.shortestGap - 1 < minRest) { return false; }
  if (after.slotCount > before.slotCount || after.longestGap > before.longestGap || after.playedDiff > before.playedDiff
    || after.spread > before.spread + SPREAD_TOLERANCE) {
    return false;
  }
  return after.slotCount < before.slotCount || after.longestGap < before.longestGap || after.playedDiff < before.playedDiff
    || after.spread < before.spread - SPREAD_TOLERANCE || before.sideStreak > 2;
}
