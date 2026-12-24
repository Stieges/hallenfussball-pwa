/**
 * Ende an der exakten Grenze (B-08b, @SL-005): Spielzeit und Zeitpunkt des Ablaufs statt des späten Aufrufs, dazu die feste
 * Ereignis-ID, damit zwei Geräte dasselbe Ende erzeugen. Eine Stelle für das Ende von selbst (`useAutoSectionEnd`) und
 * „Spiel 9 abpfeifen“ vor dem Anpfiff, wenn die Spielzeit schon abgelaufen ist (@SL-290).
 */
import { autoEndEventId, type AutoEndSeed } from './autoEndId';
import type { CommandTiming } from './matchCommandTypes';

export function endeAnDerGrenze(seed: AutoEndSeed, at: number): CommandTiming {
  return { clockMs: seed.limitClockMs, at, section: seed.section, id: autoEndEventId(seed) };
}
