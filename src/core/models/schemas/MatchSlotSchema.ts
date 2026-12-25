/**
 * Spielseite als Slot (A-01, MVP-Bauplan Spur A; Vorlage V-TEAM-Plan V2/M4).
 *
 * Eine Spielseite ist entweder ein Team (Team-ID) oder „noch offen“ mit strukturierter Herkunft
 * (Gruppenrang oder Ergebnis eines echten Vorgängerspiels). Namen stehen nie im Spiel.
 * Die Regeln entsprechen der DB-Prüfung `match_engine.slot_source_valid` (UUID klein, Gruppe 1–40 Zeichen,
 * Rang 1–99), damit ein lokal gültiger Slot in der Cloud nicht scheitert.
 *
 * Anforderung: @TM-015 („Ein unbesetzter Platz zeigt seine Herkunft“).
 */
import { z } from 'zod';

/** UUID in Kleinschreibung – kanonische Form von `crypto.randomUUID()` und Postgres `uuid`. */
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Team-ID (UUID). Gebrandet: ein `TeamId` entsteht nur über `TeamIdSchema.parse` – ein Teamname
 * („FC Nord“) ist keine Team-ID und scheitert hier.
 */
export const TeamIdSchema = z.string().regex(UUID_PATTERN, 'Team-ID muss eine UUID sein').brand<'TeamId'>();
export type TeamId = z.infer<typeof TeamIdSchema>;

const GroupRankSourceSchema = z.strictObject({
  kind: z.literal('groupRank'),
  /** `TournamentGroup.id` bzw. `Team.group`, z. B. `'A'`. */
  group: z.string().min(1).max(40),
  rank: z.number().int().min(1).max(99),
});

const MatchResultSourceSchema = z.strictObject({
  kind: z.literal('matchResult'),
  /** Echte Spiel-ID (UUID) des Vorgängerspiels – nie eine Definitions-ID wie `'semi1'`. */
  matchId: z.string().regex(UUID_PATTERN, 'Spiel-ID muss eine UUID sein'),
  role: z.enum(['winner', 'loser']),
});

/**
 * Herkunftsart, die diese App-Fassung nicht kennt (@TM-183): `raw` ist die gespeicherte Form, unverändert. Nur im Gerät –
 * zum Server geht immer `raw` (`sourceToStored`). Eine solche Seite ist „noch offen“ und wird nie besetzt, geleert oder
 * neu zugeordnet.
 */
// Zur Laufzeit bleiben alle Schlüssel erhalten (looseObject); der Typ nennt nur `kind`, niemand liest die übrigen.
const RawSourceSchema: z.ZodType<{ kind: string }> = z.looseObject({ kind: z.string() });
const UnknownSourceSchema = z.strictObject({ kind: z.literal('unknown'), raw: RawSourceSchema });

const KNOWN_SOURCE_KINDS: readonly string[] = [GroupRankSourceSchema.shape.kind.value, MatchResultSourceSchema.shape.kind.value];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Unbekannte Art einpacken; eine eingepackte Herkunft, deren Art inzwischen bekannt ist, auspacken. Nie doppelt
 * eingepackt. Alles andere (kein Objekt, `kind` fehlt oder kein Text, kaputte bekannte Art) bleibt und wird abgelehnt.
 */
function wrapUnknownKind(input: unknown): unknown {
  if (!isRecord(input) || typeof input.kind !== 'string' || KNOWN_SOURCE_KINDS.includes(input.kind)) {
    return input;
  }
  if (input.kind !== 'unknown') {
    return { kind: 'unknown', raw: input };
  }
  const { raw } = input;
  return isRecord(raw) && typeof raw.kind === 'string' && (raw.kind === 'unknown' || KNOWN_SOURCE_KINDS.includes(raw.kind))
    ? wrapUnknownKind(raw)
    : input;
}

/** Herkunft einer offenen Spielseite. */
export const SlotSourceSchema = z.preprocess(
  wrapUnknownKind,
  z.discriminatedUnion('kind', [GroupRankSourceSchema, MatchResultSourceSchema, UnknownSourceSchema]),
);
export type SlotSource = z.infer<typeof SlotSourceSchema>;

/** Form für Server und Datei: eine unbekannte Art als `raw`, alles andere unverändert. */
export function sourceToStored(source: SlotSource): unknown {
  return source.kind === 'unknown' ? source.raw : source;
}

const TeamSlotSchema = z.strictObject({
  kind: z.literal('team'),
  teamId: TeamIdSchema,
  /** Herkunft, aus der das Team aufgelöst wurde (bleibt nach der Auflösung erhalten). */
  resolvedFrom: SlotSourceSchema.optional(),
  /**
   * A-36b (M6/F1): wie die Leitung die Seite von Hand besetzt hat – „Neu besetzen“ (`reassigned`),
   * „Weiterkommen festlegen“ (`decided`) oder Ersatzteam @W5-010 (`replaced`). Rein lokal-fachlich (nicht in der
   * Cloud, der Delta-Sync prüft weiter nur `resolvedFrom`, K6). Die Ansicht zeigt die Herkunft klein unter dem Team
   * nur bei `decided`/`replaced` bzw. automatisch besetzt; fehlt das Merkmal, gilt `reassigned`.
   */
  assignedBy: z.enum(['reassigned', 'decided', 'replaced']).optional(),
});

const PendingSlotSchema = z.strictObject({
  kind: z.literal('pending'),
  source: SlotSourceSchema,
});

/** Spielseite: Team oder offen mit Herkunft. */
export const MatchSlotSchema = z.discriminatedUnion('kind', [TeamSlotSchema, PendingSlotSchema]);
export type MatchSlot = z.infer<typeof MatchSlotSchema>;
export type TeamSlot = z.infer<typeof TeamSlotSchema>;
export type PendingSlot = z.infer<typeof PendingSlotSchema>;
export type SlotAssignment = NonNullable<TeamSlot['assignedBy']>;
