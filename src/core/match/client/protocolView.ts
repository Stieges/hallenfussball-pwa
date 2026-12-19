/**
 * protocolView (@SL-288, Befund C-PROTOKOLL-SPIELPLAN-ROH): das Protokoll eines Spiels aus den gespeicherten `match_events`-Zeilen,
 * in der Form der Cockpit-Ereignisliste. Dieselbe Engine wie im Cockpit (`reduceMatch` → `toLiveMatchView`) – keine zweite Abbildung:
 * Team je Eintrag aus `team_id`, zurückgenommene Einträge getrennt, Schüsse des Strafstoßschießens in `shootoutKicks`.
 * Zeilen ohne Engine-Format (Altbestand) gehören nicht dazu; ohne Engine-Zeilen ist das Ergebnis `null`.
 */
import type { LiveMatch } from '../../models/LiveMatch';
import { reduceMatch } from '../reduceMatch';
import type { EngineEvent } from '../types';
import { rowToEngineEvent, type ConfirmedRow } from './catchUp';
import { toLiveMatchView, type LiveMatchMeta } from './viewAdapters';

/** Die Spalten einer `match_events`-Zeile, die das Protokoll braucht (strukturell kompatibel mit der generierten Zeile). */
export interface ProtocolSourceRow extends Omit<ConfirmedRow, 'payload'> {
  match_id: string;
  is_deleted?: boolean | null;
  payload: unknown;
}

export function protocolViewFromRows(
  rows: readonly ProtocolSourceRow[],
  meta: Pick<LiveMatchMeta, 'id' | 'homeTeam' | 'awayTeam'>,
): LiveMatch | null {
  const usable = rows
    .filter((row) => row.is_deleted !== true && row.event_format !== null && row.event_format !== undefined && (row.review_state ?? null) === null)
    .sort((a, b) => a.seq - b.seq);
  if (usable.length === 0) {
    return null;
  }
  try {
    const log: EngineEvent[] = usable.map((row) => rowToEngineEvent({
      ...row,
      payload: typeof row.payload === 'object' && row.payload !== null && !Array.isArray(row.payload) ? (row.payload as Record<string, unknown>) : {},
    }));
    const ctx = { matchId: meta.id.toLowerCase(), teamAId: meta.homeTeam.id.toLowerCase(), teamBId: meta.awayTeam.id.toLowerCase() };
    const { state } = reduceMatch(log, ctx);
    const full: LiveMatchMeta = {
      id: ctx.matchId,
      number: 0,
      phaseLabel: '',
      fieldId: '',
      scheduledKickoff: '',
      homeTeam: { id: ctx.teamAId, name: meta.homeTeam.name },
      awayTeam: { id: ctx.teamBId, name: meta.awayTeam.name },
      version: 0,
    };
    return toLiveMatchView(state, full, { serverNow: Date.now(), offsetMs: 0 }, log);
  } catch {
    return null;
  }
}
