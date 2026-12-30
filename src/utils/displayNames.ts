/**
 * US-GROUPS-AND-FIELDS: Display Name Utilities
 *
 * Zentrale Funktionen für die Auflösung von Gruppen- und Feldnamen.
 * Diese Utilities werden von den gekapselten Komponenten GroupDisplay und FieldDisplay verwendet.
 */

import { TournamentGroup, TournamentField, Tournament } from '../types/tournament';
import { generateGroupLabels } from './groupHelpers';

/**
 * Flexible Typen für Lookup-Funktionen (akzeptiert Tournament oder partielle Objekte)
 */
type GroupLookupSource = Tournament | { groups?: readonly TournamentGroup[] } | undefined;
type FieldLookupSource = Tournament | { fields?: TournamentField[] } | undefined;

// ============================================================================
// Group Display Functions
// ============================================================================

/**
 * Gibt den Anzeigenamen einer Gruppe zurück
 * @param group - TournamentGroup Objekt oder nur die Gruppen-ID (z.B. 'A')
 * @param source - Optional: Tournament oder Objekt mit groups-Array für Lookup
 */
export function getGroupDisplayName(
  group: TournamentGroup | string,
  source?: GroupLookupSource
): string {
  const resolvedGroup = resolveGroup(group, source);
  // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- Empty customName should use default
  return resolvedGroup.customName || `Gruppe ${resolvedGroup.id}`;
}

/**
 * Eigener Name der Gruppe ohne Leerzeichen am Rand, sonst undefined (@W1-048).
 * Für Stellen, die ohne eigenen Namen ihren übersetzten Standardtext zeigen („Group A“).
 */
export function getGroupCustomName(
  group: TournamentGroup | string,
  source?: GroupLookupSource
): string | undefined {
  const name = resolveGroup(group, source).customName?.trim();
  return name === '' ? undefined : name;
}

/** Eingetragenes Kürzel ohne Leerzeichen am Rand; nur Leerzeichen zählt wie keines. */
function enteredShortCode(group: TournamentGroup): string | undefined {
  const code = group.shortCode?.trim();
  return code === '' ? undefined : code;
}

/**
 * Gibt das Kürzel einer Gruppe zurück (für kompakte Anzeigen, @W1-047):
 * eingetragenes Kürzel, sonst aus dem eigenen Namen abgeleitet, sonst die Gruppen-ID.
 * Wäre ein abgeleitetes Kürzel dasselbe wie das einer anderen Gruppe aus `source`, gilt der Gruppenbuchstabe.
 */
export function getGroupShortCode(
  group: TournamentGroup | string,
  source?: GroupLookupSource
): string {
  const resolvedGroup = resolveGroup(group, source);
  const entered = enteredShortCode(resolvedGroup);
  if (entered !== undefined) {
    return entered;
  }
  const others = (source?.groups ?? []).filter(g => g.id !== resolvedGroup.id);
  return uniqueShortCodes([resolvedGroup, ...others])[0];
}

/** Kürzel aus dem Namen: ohne führendes „Gruppe “/„Group “ die ersten zwei Zeichen (drei passen nicht ins Gruppenzeichen des PDFs). */
function derivedShortCode(customName: string | undefined): string | undefined {
  const rest = (customName ?? '').normalize('NFC').trim().replace(/^(gruppe|group)(\s+|$)/i, '');
  const code = Array.from(rest).slice(0, 2).join('').trim();
  return code === '' ? undefined : code.toUpperCase();
}

/** Kürzel aller Gruppen in der Reihenfolge der Liste; eindeutig, außer zwei eingetragene Kürzel sind gleich. */
function uniqueShortCodes(groups: readonly TournamentGroup[]): string[] {
  const entries = groups.map(g => {
    const entered = enteredShortCode(g);
    const derived = entered === undefined ? derivedShortCode(g.customName) : undefined;
    const code = entered ?? derived ?? g.id;
    return { id: g.id, code, derived: derived !== undefined };
  });
  const isTaken = (code: string, self: number): boolean =>
    entries.some((other, i) => i !== self && other.code.toUpperCase() === code.toUpperCase());

  // Abgeleitete Kürzel weichen dem Buchstaben – so lange, bis dadurch keine neue Dopplung mehr entsteht.
  let clashing = entries.filter((e, i) => e.derived && isTaken(e.code, i));
  while (clashing.length > 0) {
    for (const entry of clashing) {
      entry.code = entry.id;
      entry.derived = false;
    }
    clashing = entries.filter((e, i) => e.derived && isTaken(e.code, i));
  }

  // Rest: Die Turnierleitung hat den Buchstaben einer anderen Gruppe eingetragen – diese bekommt eine Ziffer dazu.
  entries.forEach((entry, i) => {
    if (enteredShortCode(groups[i]) !== undefined || !isTaken(entry.code, i)) { return; }
    let n = 2;
    while (isTaken(`${entry.id}${n}`, i)) { n += 1; }
    entry.code = `${entry.id}${n}`;
  });
  return entries.map(e => e.code);
}

/**
 * Löst eine Gruppen-ID oder TournamentGroup zu einem vollständigen Objekt auf
 */
function resolveGroup(
  group: TournamentGroup | string,
  source?: GroupLookupSource
): TournamentGroup {
  if (typeof group === 'string') {
    // Suche in groups-Array nach der ID
    const found = source?.groups?.find(g => g.id === group);
    if (found) {
      return found;
    }
    // Fallback: Erstelle minimales Group-Objekt
    return { id: group };
  }
  return group;
}

// ============================================================================
// Field Display Functions
// ============================================================================

/**
 * Gibt den Anzeigenamen eines Feldes zurück
 * @param field - TournamentField Objekt oder Feld-Nummer/ID
 * @param source - Optional: Tournament oder Objekt mit fields-Array für Lookup
 */
export function getFieldDisplayName(
  field: TournamentField | number | string,
  source?: FieldLookupSource
): string {
  const resolvedField = resolveField(field, source);
  // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- Empty customName should use default
  return resolvedField.customName || resolvedField.defaultName;
}

/**
 * Gibt das Kürzel eines Feldes zurück (für kompakte Anzeigen)
 * Fallback-Logik: shortCode > customName[0:2] > "F" + nummer
 */
export function getFieldShortCode(
  field: TournamentField | number | string,
  source?: FieldLookupSource
): string {
  const resolvedField = resolveField(field, source);

  if (resolvedField.shortCode) {
    return resolvedField.shortCode;
  }
  if (resolvedField.customName) {
    return resolvedField.customName.substring(0, 2).toUpperCase();
  }
  // Extrahiere Nummer aus ID oder defaultName
  const num = resolvedField.id.replace('field-', '');
  return `F${num}`;
}

/**
 * Löst eine Feld-Nummer/ID oder TournamentField zu einem vollständigen Objekt auf
 */
function resolveField(
  field: TournamentField | number | string,
  source?: FieldLookupSource
): TournamentField {
  if (typeof field === 'number') {
    const id = `field-${field}`;
    const found = source?.fields?.find(f => f.id === id);
    if (found) {
      return found;
    }
    return { id, defaultName: `Feld ${field}` };
  }

  if (typeof field === 'string') {
    const found = source?.fields?.find(f => f.id === field);
    if (found) {
      return found;
    }
    // Versuche Nummer zu extrahieren
    const num = field.replace('field-', '');
    return { id: field, defaultName: `Feld ${num}` };
  }

  return field;
}

// ============================================================================
// Initialization Helpers
// ============================================================================

/**
 * Erstellt Standard-Gruppen für eine gegebene Anzahl
 * Wird verwendet wenn Tournament.groups nicht definiert ist
 */
export function createDefaultGroups(count: number): TournamentGroup[] {
  return generateGroupLabels(count).map(id => ({
    id,
    // customName und shortCode bleiben undefined (= Standard-Anzeige)
    // allowedFieldIds bleibt undefined (= alle Felder erlaubt)
  }));
}

/**
 * Erstellt Standard-Felder für eine gegebene Anzahl
 * Wird verwendet wenn Tournament.fields nicht definiert ist
 */
export function createDefaultFields(count: number): TournamentField[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `field-${i + 1}`,
    defaultName: `Feld ${i + 1}`,
    // customName und shortCode bleiben undefined
  }));
}

// ============================================================================
// Lookup Helpers
// ============================================================================

/**
 * Findet eine Gruppe anhand ihrer ID im Tournament
 */
export function findGroupById(
  groupId: string,
  tournament: Tournament
): TournamentGroup | undefined {
  return tournament.groups?.find(g => g.id === groupId);
}

/**
 * Findet ein Feld anhand seiner ID oder Nummer im Tournament
 */
export function findFieldById(
  fieldIdOrNumber: string | number,
  tournament: Tournament
): TournamentField | undefined {
  const id = typeof fieldIdOrNumber === 'number'
    ? `field-${fieldIdOrNumber}`
    : fieldIdOrNumber;
  return tournament.fields?.find(f => f.id === id);
}

/**
 * Gibt alle erlaubten Felder für eine Gruppe zurück
 * Wenn allowedFieldIds nicht definiert ist, sind alle Felder erlaubt
 */
export function getAllowedFieldsForGroup(
  group: TournamentGroup,
  allFields: TournamentField[]
): TournamentField[] {
  if (!group.allowedFieldIds || group.allowedFieldIds.length === 0) {
    // Alle Felder erlaubt
    return allFields;
  }
  // allowedFieldIds is guaranteed non-empty at this point due to check above
  return allFields.filter(f => group.allowedFieldIds?.includes(f.id));
}

/**
 * Prüft ob ein Feld für eine Gruppe erlaubt ist
 */
export function isFieldAllowedForGroup(
  fieldId: string,
  group: TournamentGroup
): boolean {
  if (!group.allowedFieldIds || group.allowedFieldIds.length === 0) {
    return true; // Alle Felder erlaubt
  }
  return group.allowedFieldIds.includes(fieldId);
}
