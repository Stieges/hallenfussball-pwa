/**
 * Plätze des Rasters: je Uhrzeit (HH:MM) und Feld alle Spiele dort. Ein Platz kann mehrfach belegt sein (@ZP-124),
 * deshalb ist der Inhalt immer eine Liste – nie „das letzte Spiel gewinnt“.
 */
import type { Match } from '../../../types/tournament';
import type { TimeSlot } from '../types';

export function formatSlotTime(date: Date | string | undefined): string {
  if (!date) { return '--:--'; }
  const d = date instanceof Date ? date : new Date(date);
  return d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}

/** Steht das Spiel schon auf diesem Platz? */
export function isOnSlot(match: Match, slot: TimeSlot): boolean {
  return formatSlotTime(match.scheduledTime) === slot.startTime && match.field === slot.fieldId;
}

/** Alle anderen Spiele auf dem Platz (ohne das gezogene). */
export function slotOccupants(matches: readonly Match[], slot: TimeSlot, exceptMatchId: string): Match[] {
  return matches.filter((m) => m.id !== exceptMatchId && isOnSlot(m, slot));
}

export function groupMatchesByTimeSlot(
  matches: readonly Match[],
  numberOfFields: number
): Map<string, Map<number, Match[]>> {
  const grid = new Map<string, Map<number, Match[]>>();

  // Get all unique times with their actual timestamps
  // This handles overnight tournaments correctly (23:50 before 00:02)
  const timeMap = new Map<string, number>(); // time string -> earliest timestamp
  for (const match of matches) {
    if (match.scheduledTime) {
      const timeStr = formatSlotTime(match.scheduledTime);
      const timestamp = new Date(match.scheduledTime).getTime();
      // Keep the earliest timestamp for each time string
      const existing = timeMap.get(timeStr);
      if (existing === undefined || timestamp < existing) {
        timeMap.set(timeStr, timestamp);
      }
    }
  }

  // Sort by actual timestamp, not alphabetically
  const sortedTimes = Array.from(timeMap.entries())
    .sort((a, b) => a[1] - b[1])
    .map(entry => entry[0]);

  // Build grid
  for (const time of sortedTimes) {
    const fieldsMap = new Map<number, Match[]>();
    for (let f = 1; f <= numberOfFields; f++) {
      fieldsMap.set(f, []);
    }

    // Find matches for this time
    for (const match of matches) {
      if (formatSlotTime(match.scheduledTime) === time) {
        fieldsMap.get(match.field)?.push(match);
      }
    }

    grid.set(time, fieldsMap);
  }

  return grid;
}
