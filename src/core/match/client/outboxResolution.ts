/**
 * Zuordnung Server-Ergebnis -> lokale Uebergaenge (C2a): die Ergebnisse kommen je
 * gesendetem Ereignis in derselben Reihenfolge, zugeordnet wird ueber den INDEX
 * (`id` ist nur zur Kontrolle). Dazu die Folgeablehnung B3 (ueber Stapelgrenzen)
 * und W4 (Eintrag zeigt mit `targetId` auf einen Abgelehnten).
 */
import type { AppendEventResult } from '../../repositories/appendMatchEventsRpc';
import type { EngineEvent } from '../types';
import type { BatchResolution, CascadeInfo, RejectedEntry, ReviewReason } from './matchCopy';

/** B3: nach diesen abgelehnten Typen reissen alle uebrigen pending mit (RC8). */
const CASCADE_TYPES = new Set(['MATCH_START', 'RESUME', 'SECTION_START', 'REOPEN', 'UNSKIP']);

export const DEPENDS_ON_REJECTED = 'DEPENDS_ON_REJECTED';

/** Server lehnt ab, ohne Code zu nennen (Umschlag unlesbar) -- nicht still verwerfen. */
const FALLBACK_CODE = 'UNKNOWN';

/**
 * Fixrunde 1, Minor (c): haengt einen Verweis auf den AUSLOESENDEN Eintrag an, ohne
 * einen vorhandenen `detail`-Wert zu verlieren. Server-Codes werden nie ueberschrieben --
 * dieser Verweis dient nur der Erklaerung ("wegen welchem Eintrag").
 */
function withDependsOn(detail: unknown, dependsOnEventId: string | undefined): unknown {
  if (dependsOnEventId === undefined) {
    return detail;
  }
  const base = typeof detail === 'object' && detail !== null ? detail : {};
  return { ...base, dependsOnEventId };
}

/** B-50: Grund und – bei entzogenem Recht – die Art der Änderung (`detail.change`) aus der Antwort `review`. */
function reviewReasonOf(code: string | undefined, detail: unknown): ReviewReason {
  const change = typeof detail === 'object' && detail !== null && 'change' in detail && typeof detail.change === 'string' ? detail.change : undefined;
  return { code: code ?? FALLBACK_CODE, ...(change !== undefined ? { change } : {}) };
}

/** Fixrunde 2, M-f: Position i traegt eine (nicht-null) `id`, die von `batch[i].id` abweicht. */
export interface IdMismatch {
  index: number;
  expectedId: string;
  receivedId: string;
}

export interface BuildResolutionOutput {
  resolution: BatchResolution;
  /** Nichts wird deswegen anders zugeordnet (Index bleibt massgeblich) -- nur sichtbar gemacht. */
  idMismatches: IdMismatch[];
}

/**
 * Baut den Stapel-Uebergang fuer GENAU einen Aufruf. Ausserhalb von `batch` liegende
 * Eintraege (noch nicht gesendete oder erst waehrend des Aufrufs per `addPending`
 * hinzugekommene, C3a-0/M-b) werden HIER NICHT entschieden -- dafuer liefert diese
 * Funktion nur die Kaskaden-Angaben (`cascade`), die `applyResolution` auf den
 * Bestand ZUM COMMIT-ZEITPUNKT anwendet (Snapshot-Rennen ausgeschlossen).
 * Wasserstand und `confirmed` bleiben unberuehrt.
 */
export function buildResolution(
  batch: EngineEvent[],
  results: AppendEventResult[],
  now: number,
): BuildResolutionOutput {
  if (results.length !== batch.length) {
    throw new Error(`append_match_events: ${results.length} Ergebnisse fuer ${batch.length} Ereignisse`);
  }
  const rejectedIds = new Set<string>();
  for (let i = 0; i < batch.length; i += 1) {
    if (results[i].status === 'rejected') {
      rejectedIds.add(batch[i].id);
    }
  }
  // M-f: `id` ist laut Brief "nur zur Kontrolle" -- zugeordnet wird IMMER ueber den Index
  // (siehe I2b), aber eine Abweichung ist wahrscheinlich ein Serverfehler und darf nicht
  // still verworfen werden.
  const idMismatches: IdMismatch[] = [];
  for (let i = 0; i < batch.length; i += 1) {
    const receivedId = results[i].id;
    if (receivedId !== null && receivedId !== batch[i].id) {
      idMismatches.push({ index: i, expectedId: batch[i].id, receivedId });
    }
  }

  const ackedIds: string[] = [];
  const reviewIds: string[] = [];
  const reviewReasons: Record<string, ReviewReason> = {};
  const droppedIds: string[] = [];
  const rejected: RejectedEntry[] = [];
  for (let i = 0; i < batch.length; i += 1) {
    const event = batch[i];
    const result = results[i];
    if (result.status === 'accepted' || result.status === 'duplicate') {
      ackedIds.push(event.id);
      continue;
    }
    // A-08b3 (B2, @FU-070): `noop` (zweites Spielende, Mehrgeraete) ist kein neuer Eintrag am
    // Server -- er wird aus `pending` entfernt statt als `acked` liegen zu bleiben.
    if (result.status === 'noop') {
      droppedIds.push(event.id);
      continue;
    }
    if (result.status === 'review') {
      reviewIds.push(event.id);
      reviewReasons[event.id] = reviewReasonOf(result.code, result.detail);
      continue;
    }
    // result.status === 'rejected': der Server hat DIESEN Eintrag beantwortet -- sein
    // Code bleibt IMMER erhalten (Minor c/Fixrunde 1). W4 (Ziel-Verweis auf einen im
    // selben Lauf abgelehnten Eintrag) haengt nur einen Verweis in `detail` an.
    const dependsOnEventId =
      typeof event.targetId === 'string' && rejectedIds.has(event.targetId) ? event.targetId : undefined;
    const detail = withDependsOn(result.detail, dependsOnEventId);
    rejected.push({
      event,
      code: result.code ?? FALLBACK_CODE,
      ...(detail !== undefined ? { detail } : {}),
      rejectedAt: now,
    });
  }

  // B3: ein abgelehnter Start-/Freigabe-Typ reisst ALLE uebrigen pending mit -- auch
  // die, die noch gar nicht gesendet wurden ODER waehrend dieses Aufrufs erst per
  // `addPending` hinzukommen (C3a-0/M-b). W4 greift auch ohne B3 (Ziel-Verweis).
  // Diese Eintraege wurden nie gesendet -- es gibt keinen Server-Code zu erhalten,
  // aber `detail` verweist auf den auslösenden Eintrag (Minor c/Fixrunde 1). Angewendet
  // wird das erst in `applyResolution`, auf dem Bestand ZUM COMMIT-ZEITPUNKT (M-b).
  const cascadeRoot = batch.find((event) => rejectedIds.has(event.id) && CASCADE_TYPES.has(event.type));
  const cascade: CascadeInfo | undefined =
    rejectedIds.size > 0
      ? { rejectedIds: Array.from(rejectedIds), ...(cascadeRoot ? { rootId: cascadeRoot.id } : {}), rejectedAt: now }
      : undefined;

  return {
    resolution: {
      ackedIds,
      rejected,
      reviewIds,
      ...(reviewIds.length > 0 ? { reviewReasons } : {}),
      ...(droppedIds.length > 0 ? { droppedIds } : {}),
      ...(cascade ? { cascade } : {}),
    },
    idMismatches,
  };
}

/**
 * Wie `buildResolution`, für einen Stapel mit angehängter Uhr-Korrektur an `stelle` (@SL-147). Sie wurde nie vorgemerkt: angenommen wird sie
 * hinter ihrem Fortsetzen gebucht, jede andere Antwort bleibt ohne Spur am Gerät (das Fortsetzen nennt den Ausgang selbst).
 */
export function buildResolutionMitKorrektur(
  events: readonly EngineEvent[],
  stelle: number,
  results: AppendEventResult[],
  now: number,
): BuildResolutionOutput {
  if (stelle < 0 || results.length !== events.length) {
    return buildResolution([...events], results, now);
  }
  const ohne = <T>(liste: readonly T[]) => liste.filter((_, index) => index !== stelle);
  const gebaut = buildResolution(ohne(events), ohne(results), now);
  const status = results[stelle].status;
  if (status !== 'accepted' && status !== 'duplicate') {
    return gebaut;
  }
  return { ...gebaut, resolution: { ...gebaut.resolution, zusatz: { nach: events[stelle - 1].id, event: events[stelle] } } };
}
