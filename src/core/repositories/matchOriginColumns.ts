/**
 * Spalten `origin_a/origin_b` (A-36a, `supabase/migrations/20261026_001_match_origin.sql`): Herkunft des
 * PLATZES, beim Anlegen gesetzt, danach unveränderlich (Trigger `matches_keep_origin`, Fehlercode HF002).
 *
 * Schreiben nur beim Anlegen einer Zeile (`mapMatchToSupabase`); die Update-Wege (`mapMatchToScheduleUpdate`,
 * `mapMatchUpdateToSupabase`) senden die Spalten nie.
 */
import type { Json } from '../../types/supabase';
import { matchOrigins, type MatchOrigins } from '../models/matchOrigin';
import { SlotSourceSchema, sourceToStored, type SlotSource } from '../models/schemas/MatchSlotSchema';
import { captureFeatureError } from '../../lib/sentry';
import { markReportedOnce } from './reportOnce';

/**
 * Von Hand ergänzt: `src/types/supabase.ts` wird erst nach dem Einspielen der Migration neu erzeugt
 * (Controller, Skill supabase-types-regen).
 */
export interface MatchOriginColumns {
  origin_a?: Json | null;
  origin_b?: Json | null;
}

/** Insert-Spalten: nur gesetzte Herkunft (Gruppenspiel → `{}`, die Spalte bleibt NULL). */
export function originToColumns(match: MatchOrigins): MatchOriginColumns {
  return {
    ...(match.originA !== undefined && { origin_a: sourceToStored(match.originA) as Json }),
    ...(match.originB !== undefined && { origin_b: sourceToStored(match.originB) as Json }),
  };
}

/**
 * @RE-007: eine Art, die diese Fassung nicht kennt, ist ein Wert, den der App-Stand nicht kennt – gemeldet einmal je
 * Sitzung, Spiel und Angabe. Die Herkunft selbst bleibt erhalten (@TM-183).
 */
export function reportUnknownSource(feature: 'mapMatchOrigin' | 'mapMatchSlot', matchId: string, side: 'A' | 'B', source: SlotSource): void {
  if (source.kind !== 'unknown' || !markReportedOnce(feature, `${matchId}:${side}`)) {
    return;
  }
  captureFeatureError(new Error(`Spiel ${matchId}, Seite ${side}: Art der Herkunft unbekannt`), 'sync', feature, { matchId, side });
}

/**
 * Lesen aus der Cloud-Zeile. Fehlerpolitik (Brief A-36a Schritt 3): ungültige Form → Herkunft fehlt,
 * Meldung über `captureFeatureError` (Bereich sync); das Spiel bleibt stehen, kein Ablehnen des Turniers.
 * Eine unbekannte Art ist nicht ungültig (@TM-183): sie bleibt und wird gemeldet.
 */
export function originFromRow(row: { id: string } & MatchOriginColumns): MatchOrigins {
  return matchOrigins({ originA: parseOrigin(row.id, 'A', row.origin_a), originB: parseOrigin(row.id, 'B', row.origin_b) });
}

function parseOrigin(matchId: string, side: 'A' | 'B', raw: Json | null | undefined): SlotSource | undefined {
  if (raw === null || raw === undefined) {
    return undefined;
  }
  const parsed = SlotSourceSchema.safeParse(raw);
  if (parsed.success) {
    reportUnknownSource('mapMatchOrigin', matchId, side, parsed.data);
    return parsed.data;
  }
  // @RE-007: derselbe Datenfehler kehrt bei jedem Cloud-Lesen wieder – einmal je Sitzung, Spiel und Seite
  if (!markReportedOnce('mapMatchOrigin', `${matchId}:${side}`)) {
    return undefined;
  }
  captureFeatureError(new Error(`Spiel ${matchId}, Seite ${side}: Herkunft des Platzes ungültig`), 'sync', 'mapMatchOrigin', {
    matchId,
    side,
  });
  return undefined;
}
