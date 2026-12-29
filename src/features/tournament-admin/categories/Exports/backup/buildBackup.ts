/**
 * Aufbau der Turnier-Sicherung (Format 2.0), rein ohne React, Netz und Gerätespeicher (@TE-002, @TE-004, @TE-010 bis
 * @TE-012, @TE-014). Die Eingaben sammelt `collectBackup.ts`.
 *
 * - `tournament` steht unverändert unter demselben Schlüssel wie in 1.0: Wiederherstellen speichert es als Ganzes.
 * - `matchEntries` trägt je Spiel das rohe Protokoll (auch Abpfiff, Korrektur, Wertung, Strafstöße, Rücknahmen).
 * - Einträge in der Klärung (`inReview`) zählen weder in `counts.events` noch im Ergebnis.
 * - Wartende Einträge eines anderen Kontos auf diesem Gerät (`otherAccount`, @TE-017) stehen ohne Kontokennung in der
 *   Datei und zählen nicht zum Ergebnis.
 * - Ein gespeicherter Endstand wird nur übernommen, nie neu gerechnet (@ET-045).
 */
import type { Tournament } from '../../../../../types/tournament';
import type { EngineEvent } from '../../../../../core/match';
import { toRuntimeEvents, viewOfCopy, type MatchCopy } from '../../../../../core/match/client';
import type { FinalStandingsSnapshot } from '../../../../../core/standings/finalStandings/types';
import type { ReviewRow } from '../../../../../core/repositories/matchReviewsRpc';

export const BACKUP_VERSION = '2.0';

export type BackupSource = 'server' | 'device';

export type BackupEntry = Partial<EngineEvent> & {
  id: string;
  /** Wartet auf diesem Gerät noch auf die Übertragung (@TE-004). */
  pending: boolean;
  /** Liegt zur Klärung bei der Turnierleitung und zählt nicht (@TE-014). */
  inReview?: true;
  reviewReason?: string;
  /** Die Turnierleitung hat über den Klärungseintrag schon entschieden; er selbst zählt nicht. */
  reviewDecision?: string;
  author?: string | null;
  deviceLabel?: string | null;
  seq?: number;
  /** Wartet unter einem anderen Konto auf diesem Gerät und zählt nicht (@TE-017). */
  otherAccount?: true;
};

export interface BackupMatchEntries {
  matchId: string;
  entries: BackupEntry[];
  /** Das Spiel hat Ergebnis oder Status, auf diesem Gerät liegen aber keine Einträge dazu (@TE-012). */
  missingOnDevice?: true;
}

export interface BackupFinalStandings {
  snapshot: FinalStandingsSnapshot;
  finishedAt: string;
}

export interface BackupFile {
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  source: BackupSource;
  /** Vermerke in Worten, dieselben, die die Turnierleitung beim Sichern liest (nur „Stand vom Gerät“). */
  hints?: string[];
  tournament: Tournament;
  matchEntries: BackupMatchEntries[];
  finalStandings?: BackupFinalStandings;
  counts: { matches: number; teams: number; entries: number; events: number };
}

export interface BackupInput {
  tournament: Tournament;
  source: BackupSource;
  exportedAt: Date;
  /** Lokale Spielkopien des Kontos, Schlüssel ist die kleingeschriebene Spiel-ID. */
  copies: ReadonlyMap<string, MatchCopy>;
  /** Klärungseinträge vom Server (nur `source: 'server'`). */
  reviews: readonly ReviewRow[];
  /** Wartende Einträge anderer Konten je Spiel-ID (kleingeschrieben). */
  otherAccounts?: ReadonlyMap<string, readonly EngineEvent[]>;
  finalStandings?: BackupFinalStandings;
}

function hasResultOrStatus(match: Tournament['matches'][number]): boolean {
  return (match.matchStatus ?? 'scheduled') !== 'scheduled' || (match.scoreA !== undefined && match.scoreB !== undefined);
}

function serverReviewEntry(row: ReviewRow): BackupEntry {
  const { deviceAt, ...entry } = row.entry;
  const at = deviceAt ?? row.receivedAt;
  return {
    ...(entry as Partial<EngineEvent>),
    ...(typeof at === 'number' ? { at } : {}),
    id: row.eventId,
    pending: false,
    ...(row.decision ? { reviewDecision: row.decision.type } : { inReview: true as const }),
    reviewReason: row.reason,
    author: row.author,
    deviceLabel: row.deviceLabel,
  };
}

/** Die Kopie ohne Einträge, die der Server zur Klärung gelegt hat (verlorene Antwort: auf dem Gerät noch „wartend“). */
function withoutIds(copy: MatchCopy, ids: ReadonlySet<string>): MatchCopy {
  const keep = (event: EngineEvent) => !ids.has(event.id);
  return { ...copy, acked: copy.acked.filter(keep), pending: copy.pending.filter(keep), review: copy.review.filter(keep) };
}

/** Nur was nicht schon im eigenen Protokoll oder in der Klärung steht, und nie mit Kontokennung. */
function otherAccountEntries(pending: readonly EngineEvent[], listed: readonly BackupEntry[]): BackupEntry[] {
  const seen = new Set(listed.map((entry) => entry.id));
  return pending.flatMap(({ actorUser: _account, ...event }) => {
    if (seen.has(event.id)) {
      return [];
    }
    seen.add(event.id);
    return [{ ...event, pending: true, otherAccount: true as const }];
  });
}

function matchEntriesOf(matchId: string, copy: MatchCopy | undefined, reviews: readonly ReviewRow[]) {
  const serverIds = new Set(reviews.map((row) => row.eventId));
  const own = copy ? withoutIds(copy, serverIds) : undefined;
  const entries: BackupEntry[] = [];
  let effective = 0;
  if (own) {
    const view = viewOfCopy(own);
    const pendingIds = new Set(own.pending.map((event) => event.id));
    for (const event of view.log) {
      entries.push({ ...event, pending: pendingIds.has(event.id) });
    }
    effective = toRuntimeEvents(view.result.state, view.log, own.ctx).length;
    const inLog = new Set(view.log.map((event) => event.id));
    for (const event of own.review.filter((candidate) => !inLog.has(candidate.id))) {
      const reason = own.reviewReasons?.[event.id]?.code;
      entries.push({ ...event, pending: false, inReview: true, ...(reason === undefined ? {} : { reviewReason: reason }) });
    }
  }
  entries.push(...reviews.map(serverReviewEntry));
  return { matchId, entries, effective };
}

/** hf-pt8f: Die Sicherung enthält die Festlegung, aber nie den Eintrag dieses Geräts samt Grund. */
export function withoutLocalAdvance(tournament: Tournament): Tournament {
  return { ...tournament, matches: tournament.matches.map(({ localAdvance: _local, ...match }) => match) };
}

export function buildBackup(input: BackupInput): BackupFile {
  const { tournament, source, copies, finalStandings } = input;
  // `notice`-Zeilen (@FU-037) stehen schon im Protokoll und zählen dort.
  const open = input.reviews.filter((row) => row.kind === 'review');
  const reviewsOf = (matchId: string) => open.filter((row) => row.matchId.toLowerCase() === matchId);
  const matchEntries: BackupMatchEntries[] = [];
  const known = new Set<string>();
  let events = 0;
  for (const match of tournament.matches) {
    const key = match.id.toLowerCase();
    known.add(key);
    const result = matchEntriesOf(match.id, copies.get(key), reviewsOf(key));
    const foreign = otherAccountEntries(input.otherAccounts?.get(key) ?? [], result.entries);
    // Altspiele führen ihre Ereignisse im Turnierobjekt (`Match.events`).
    const legacy = match.events?.length ?? 0;
    events += result.effective > 0 ? result.effective : legacy;
    const missing = source === 'device' && result.entries.length === 0 && legacy === 0 && hasResultOrStatus(match);
    matchEntries.push({ matchId: match.id, entries: [...result.entries, ...foreign], ...(missing ? { missingOnDevice: true as const } : {}) });
  }
  // Klärungseinträge zu Spielen, die es im Spielplan nicht (mehr) gibt, gehen nicht verloren.
  for (const matchId of new Set(open.map((row) => row.matchId.toLowerCase()))) {
    if (!known.has(matchId)) {
      matchEntries.push({ matchId, entries: reviewsOf(matchId).map(serverReviewEntry) });
    }
  }
  return {
    version: BACKUP_VERSION,
    exportedAt: input.exportedAt.toISOString(),
    source,
    tournament: withoutLocalAdvance(tournament),
    matchEntries,
    ...(finalStandings ? { finalStandings } : {}),
    counts: {
      matches: tournament.matches.length,
      teams: tournament.teams.length,
      entries: matchEntries.reduce((sum, match) => sum + match.entries.length, 0),
      events,
    },
  };
}
