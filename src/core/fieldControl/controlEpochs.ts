/**
 * Steuer-Epoche beim Speichern eines Eintrags (B-49, Brief A-34 L7 „Epoche stempeln“, Review #341 A1; hf-l4sb @FU-037, @FU-038).
 *
 * Der Server (`append_match_events` c3) prüft `controlEpoch` beim Halter: ungleich der aktuellen Epoche → NOT_CONTROLLER/
 * STALE_EPOCH, `null` zählt. Ist das Feld inzwischen an ein anderes Gerät gegangen, braucht die Weiche zur Klärungsliste
 * (`review_route`) die Epoche: ohne sie wird abgelehnt, mit ihr zählt der Eintrag oder kommt in die Klärungsliste. Gestempelt
 * wird nur beim Speichern, wartende Einträge im Ausgang nie nachträglich (sonst zählte ein altes Tor nach dem Zurückholen
 * doppelt).
 *
 * Die eigene Epoche wird je Konto + Turnier + Feld auf dem Gerät gemerkt (übersteht ein Neuladen ohne Netz) und dient nur zum
 * Stempeln, nie der Anzeige. Zwei Quellen:
 * - Stand aller Felder (`field_control_state`, `noteFieldControlState`): gilt ganz – fremd oder frei löscht die Nummer.
 * - Antwort auf einen Schreibweg (`append_match_events`, `take_field_control`; `learnOwnEpoch`): lernt NUR die eigene Epoche.
 *   „Anderes Gerät“ oder „frei“ löscht hier nichts: bis das Cockpit neu liest, lässt es weiter eintragen; ohne Nummer lehnte
 *   der Server diese Einträge ab, mit der alten kommen sie in die Klärungsliste.
 * Epochen eines Felds steigen am Server nur; eine überholte Antwort (kleinere Epoche) ändert deshalb nichts.
 *
 * Welches Feld ein Spiel betrifft, meldet das Cockpit (`bindMatchToField`, nur das gezeigte Spiel). Ohne Zuordnung
 * (Spielplan, Gast) bleibt `controlEpoch` weg. Speicher nicht nutzbar oder Inhalt kaputt: keine Epoche, nie ein Wurf.
 */
import { STORAGE_KEYS } from '../../constants/storage';
import type { EngineEvent } from '../match/types';
import type { FieldControlInfo } from '../repositories/fieldControlRpc';
import { safeLocalStorage } from '../utils/safeStorage';

/** Ein Eintrag mit Steuer-Epoche, wie der Server ihn annimmt (`AppendableEvent.controlEpoch`). */
export type StampedEngineEvent = EngineEvent & { controlEpoch?: number | null };

export interface MatchFieldBinding {
  accountId: string;
  tournamentId: string;
  field: number;
}

type FieldState = Pick<FieldControlInfo, 'field' | 'epoch' | 'isMine'>;
/** Eigene Epochen eines Kontos in einem Turnier, je Feldnummer. */
type OwnEpochs = Record<string, number>;

const bindings = new Map<string, MatchFieldBinding>();
/** Höchste Epoche je Schlüssel und Feld, die der Server in dieser Sitzung genannt hat (gegen überholte Antworten). */
const seen = new Map<string, number>();
/** Ersatz, wenn der Speicher den Wert nicht nimmt: gilt bis zum Neuladen, ein alter gespeicherter Wert wird entfernt. */
const unsaved = new Map<string, OwnEpochs>();

function read(key: string): OwnEpochs {
  const fallback = unsaved.get(key);
  if (fallback) {
    return { ...fallback };
  }
  try {
    const parsed: unknown = JSON.parse(safeLocalStorage.getItem(key) ?? '{}');
    if (typeof parsed !== 'object' || parsed === null) {
      return {};
    }
    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, number] => Number.isInteger(entry[1]) && Number(entry[1]) > 0),
    );
  } catch {
    return {};
  }
}

function write(key: string, epochs: OwnEpochs): void {
  unsaved.delete(key);
  if (Object.keys(epochs).length === 0) {
    safeLocalStorage.removeItem(key);
  } else if (!safeLocalStorage.setItemPersisted(key, JSON.stringify(epochs))) {
    safeLocalStorage.removeItem(key);
    unsaved.set(key, epochs);
  }
}

function apply(key: string, epochs: OwnEpochs, state: FieldState): void {
  const id = `${key}:${state.field}`;
  if (state.epoch < (seen.get(id) ?? 0)) {
    return;
  }
  seen.set(id, state.epoch);
  if (state.isMine) {
    epochs[String(state.field)] = state.epoch;
  } else {
    Reflect.deleteProperty(epochs, String(state.field));
  }
}

/** Antwort auf Anpfiff/Eintrag bzw. Übernahme: merkt die Epoche, wenn dieses Gerät das Feld steuert. */
export function learnOwnEpoch(accountId: string, tournamentId: string, state: FieldState): void {
  if (!state.isMine) {
    return;
  }
  const key = STORAGE_KEYS.fieldEpochs(accountId, tournamentId);
  const epochs = read(key);
  apply(key, epochs, state);
  write(key, epochs);
}

/** Gelesener Stand aller Felder: gilt ganz, ein nicht genanntes Feld ist frei. */
export function noteFieldControlState(accountId: string, tournamentId: string, list: readonly FieldState[]): void {
  const key = STORAGE_KEYS.fieldEpochs(accountId, tournamentId);
  const epochs = read(key);
  for (const field of Object.keys(epochs).map(Number)) {
    if (!list.some((state) => state.field === field)) {
      apply(key, epochs, { field, epoch: 0, isMine: false });
    }
  }
  for (const state of list) {
    apply(key, epochs, state);
  }
  write(key, epochs);
}

/** Das Cockpit nennt Konto, Turnier und Feld des gezeigten Spiels; `null` = nicht mehr stempeln. */
export function bindMatchToField(matchId: string, binding: MatchFieldBinding | null): void {
  if (binding === null) {
    bindings.delete(matchId);
  } else {
    bindings.set(matchId, binding);
  }
}

/** Epoche, mit der Einträge dieses Spiels gestempelt werden; `null` = nicht stempeln. */
export function controlEpochFor(matchId: string): number | null {
  const binding = bindings.get(matchId);
  if (!binding) {
    return null;
  }
  return read(STORAGE_KEYS.fieldEpochs(binding.accountId, binding.tournamentId))[String(binding.field)] ?? null;
}

/** Stempelt die Einträge eines Befehls beim Speichern (nur mit bekannter eigener Epoche). */
export function withControlEpoch(matchId: string, events: readonly EngineEvent[]): readonly StampedEngineEvent[] {
  const epoch = controlEpochFor(matchId);
  return epoch === null ? events : events.map((event): StampedEngineEvent => ({ ...event, controlEpoch: epoch }));
}

/** Nur für Tests: die App wird neu geladen – der Speicher des Geräts bleibt. */
export function reloadControlEpochsForTests(): void {
  bindings.clear();
  seen.clear();
  unsaved.clear();
}

/** Nur für Tests: frisches Gerät. */
export function resetControlEpochsForTests(): void {
  reloadControlEpochsForTests();
  safeLocalStorage.clear();
}
