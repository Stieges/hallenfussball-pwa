/**
 * Kennung des gewünschten Endstands beim Speichern des ganzen Turniers (Weg 3, @FU-140, Plan 3.2 „Fingerprint“).
 *
 * `save_tournament` merkt sich die Kennung am Turnier. Geht die Antwort verloren und das Gerät sendet denselben Stand noch
 * einmal (Basis n), erkennt der Server ihn an Version n+1 und gleicher Kennung als den eigenen (`already_applied`) – kein
 * falscher Konflikt, nichts doppelt. Ein anderer Inhalt oder eine andere Basis ergibt eine andere Kennung, eine echte
 * Fremdänderung bleibt also ein Konflikt (@FU-126).
 *
 * SHA-256 über die stabil serialisierte (Schlüssel sortiert, nichts Unbestimmtes) Menge aus Basis, Turnierzeile, Teamzeilen und
 * Spielzeilen des Endstands – aus `mapTournamentToSupabase`, nicht aus dem Plan (der Plan unterscheidet sich beim zweiten
 * Versuch, weil neue Spiele dann „bestehend“ sind). `crypto.subtle` gibt es nur in sicheren Kontexten (HTTPS, localhost);
 * fehlt es, liefert die Funktion `null` und der Aufrufer nimmt den alten Weg (Plan Frage 7, Weg a).
 */

/** Serialisiert so, dass gleiche Werte immer gleichen Text ergeben: Schlüssel sortiert, `undefined` entfällt, Datum als Zeitstempel-Text. */
export function stableStringify(value: unknown): string {
  if (value === undefined || typeof value === 'function' || typeof value === 'symbol') { return 'null'; }
  if (value === null || typeof value !== 'object') { return JSON.stringify(value) ?? 'null'; }
  const toJson = (value as { toJSON?: () => unknown }).toJSON;
  if (typeof toJson === 'function') { return stableStringify(toJson.call(value)); }
  if (Array.isArray(value)) { return `[${value.map((entry) => stableStringify(entry)).join(',')}]`; }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, entry]) => entry !== undefined && typeof entry !== 'function' && typeof entry !== 'symbol')
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`).join(',')}}`;
}

export interface SaveFingerprintInput {
  /** Bestätigte Basisversion, gegen die geprüft wird. */
  base: number;
  tournamentRow: unknown;
  teamRows: readonly unknown[];
  matchRows: readonly unknown[];
}

/** SHA-256 (hex) des Endstands; `null`, wenn `crypto.subtle` fehlt (unsicherer http-Ursprung). */
export async function computeSaveFingerprint(input: SaveFingerprintInput): Promise<string | null> {
  const subtle = typeof globalThis.crypto === 'undefined' ? undefined : globalThis.crypto.subtle;
  if (!subtle) { return null; }
  const text = stableStringify({ base: input.base, tournamentRow: input.tournamentRow, teamRows: input.teamRows, matchRows: input.matchRows });
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
