/**
 * useScoreDraft – gemeinsamer Eingabestand für zwei Tor-Felder (@FU-101).
 *
 * Jede Ziffer bleibt lokal. Gespeichert wird erst, wenn beide Felder gefüllt sind UND `save` gewählt wird („Ergebnis
 * speichern“); Verlassen eines Feldes speichert nichts (Korrektur 2026-11-01). Enter im ersten Feld springt ins zweite,
 * Enter im zweiten wirkt wie „Ergebnis speichern“ (nur bei gefüllten, gültigen Feldern). Escape verwirft.
 * Nur ganze Zahlen ab 0 werden angenommen: das Eingabefeld (`ScoreDraftInput`) lässt nur Ziffern stehen; kommt anderes Text-Material auf
 * anderem Weg an (`-3`, `1e1`, `2,5`, Buchstaben), wird nicht gesendet und `invalid` ist gesetzt (Schutz im Hook, nicht am Feld).
 * Doppelschutz: zweimal `save` mit demselben Stand sendet genau einmal. Meldet `onCommit` per Rückgabe `false` (bzw. eine
 * abgelehnte Zusage), dass nichts gespeichert wurde (@FU-093 „Nein“, @FU-097 „Abbrechen“, Ablehnung), zeigen
 * die Felder wieder den gespeicherten Stand, und derselbe Stand lässt sich erneut senden.
 * @FU-103: Ein neuer Stand von außen, der dieses Spiel nicht ändert, lässt den Entwurf stehen (kein Effekt auf Primitive).
 * @FU-104: Ändert sich der gespeicherte Stand dieses Spiels von außen, während ein Entwurf offen ist, bleibt der Entwurf
 * sichtbar, `changed` nennt den neuen Stand (und den Urheber, sobald `resolveAuthor` ihn liefert), und weder Verlassen
 * noch Enter im zweiten Feld oder die Taste senden, bis Olli mit `keepDraft` bewusst bei seiner Eingabe bleibt; Escape zeigt
 * den neuen Stand.
 * Blatt „Endergebnis“ (@SL-238): `bump` (+ bei leerem Feld ergibt 1, − bei leer oder 0 ohne Wirkung) und `fill` (beide Felder setzen, z. B.
 * „2:1 einsetzen“) ändern nur den Entwurf, nie den gespeicherten Stand.
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { ScoreFieldProps } from '../atoms/ScoreDraftInput';

export type ScoreSide = 'a' | 'b';

/** `false` = nicht gespeichert. Alles andere (auch `undefined`) gilt als „gesendet“. */
/** `unsaved` (@TM-252): nicht gespeichert, die getippten Zahlen bleiben stehen und lassen sich erneut senden. */
export type ScoreCommitResult = boolean | 'unsaved' | undefined | Promise<boolean | 'unsaved' | undefined>;

export interface UseScoreDraftOptions {
  /** Wechselt das Spiel, wird der Entwurf verworfen */
  resetKey: string;
  /** Gespeicherter Stand (nicht der Entwurf) */
  savedA: number | undefined;
  savedB: number | undefined;
  onCommit: (scoreA: number, scoreB: number) => ScoreCommitResult;
  /** Wer den Stand dieses Spiels zuletzt geändert hat (@FU-104); `null` = unbekannt */
  resolveAuthor?: () => Promise<string | null>;
  /** Laufendes Spiel: auch der unveränderte Stand lässt sich senden (Spiel beenden mit dem Stand der Uhr, @FU-112) */
  allowUnchanged?: boolean;
}

/** Der gespeicherte Stand hat sich von außen geändert, während ein Entwurf offen war (@FU-104) */
export interface ScoreChangedElsewhere {
  /** Neuer gespeicherter Stand (Anzeige, kein Schreibweg) */
  goalsA: number | undefined;
  goalsB: number | undefined;
  /** Name des Ändernden, `null` solange unbekannt */
  by: string | null;
}

export interface ScoreDraft {
  /** Mindestens ein Feld ist ungültig: der Hinweis ist sichtbar */
  invalid: boolean;
  /** Id für den Hinweis (`aria-describedby`) */
  hintId: string;
  fieldProps: (side: ScoreSide) => ScoreFieldProps;
  /** Gesetzt, solange der Hinweis „inzwischen geändert“ gilt (@FU-104) */
  changed: ScoreChangedElsewhere | null;
  /** Olli bleibt bewusst bei seiner Eingabe: der Hinweis geht, danach sendet „Ergebnis speichern“ bzw. Enter im zweiten Feld wieder */
  keepDraft: () => void;
  /** Beide Felder gefüllt und gültig, anders als der gespeicherte Stand (laufendes Spiel: auch gleich), kein Hinweis „inzwischen geändert“ offen (@FU-101) */
  canSave: boolean;
  /** Beide Felder gefüllt und gültig (unabhängig vom gespeicherten Stand): Grundlage für den Hinweis „Erst Ergebnis eintragen“ (@FU-145) */
  complete: boolean;
  /** „Ergebnis speichern“: sendet den Entwurf (einmal) */
  save: () => void;
  /** „+“ / „−“ (`delta` 1 bzw. −1) am Feld: leeres Feld + → 1, − bei leer oder 0 ohne Wirkung; nur der Entwurf ändert sich (@SL-238) */
  bump: (side: ScoreSide, delta: 1 | -1) => void;
  /** Beide Felder setzen (z. B. „2:1 einsetzen“, @SL-238); ein offener Hinweis „inzwischen geändert“ geht (Olli hat bewusst gewählt) */
  fill: (goalsA: number, goalsB: number) => void;
}

const MAX_GOALS = 99;

const WHOLE_NUMBER = /^\d+$/;
const NONE_INVALID: Record<ScoreSide, boolean> = { a: false, b: false };
const asText = (score: number | undefined): string => (score === undefined ? '' : String(score));

interface Pair {
  a: number | undefined;
  b: number | undefined;
}

export function useScoreDraft({ resetKey, savedA, savedB, onCommit, resolveAuthor, allowUnchanged = false }: UseScoreDraftOptions): ScoreDraft {
  const [a, setA] = useState(asText(savedA));
  const [b, setB] = useState(asText(savedB));
  const hintId = useId();
  const [invalidSides, setInvalidSides] = useState<Record<ScoreSide, boolean>>({ a: false, b: false });
  const savedRef = useRef<Pair>({ a: savedA, b: savedB });
  const sentRef = useRef<Pair | null>(null);
  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;
  const resolveAuthorRef = useRef(resolveAuthor);
  resolveAuthorRef.current = resolveAuthor;
  /** Zuletzt selbst gesendeter Stand: kommt er zurück, ist das kein Wechsel von außen (Tippen setzt ihn nicht zurück) */
  const ownSentRef = useRef<Pair | null>(null);
  const draftRef = useRef({ a, b });
  draftRef.current = { a, b };
  const resetKeyRef = useRef(resetKey);
  const [changed, setChanged] = useState<ScoreChangedElsewhere | null>(null);
  const changedRef = useRef(changed);
  changedRef.current = changed;

  // Neuer gespeicherter Stand (Speichern angekommen, anderes Gerät) oder anderes Spiel
  useEffect(() => {
    const before = savedRef.current;
    const sameMatch = resetKeyRef.current === resetKey;
    const mine = sameMatch ? ownSentRef.current : null;
    const own = mine !== null && mine.a === savedA && mine.b === savedB;
    const draftOpen = draftRef.current.a !== asText(before.a) || draftRef.current.b !== asText(before.b);
    const movedElsewhere = before.a !== savedA || before.b !== savedB;
    // Eigenes Echo in Schritten (erst eine Seite, dann die andere): jede Seite ist entweder unverändert oder schon Ollis Wert
    const ownPartly = mine !== null && !own && movedElsewhere
      && (savedA === before.a || savedA === mine.a) && (savedB === before.b || savedB === mine.b);
    resetKeyRef.current = resetKey;
    savedRef.current = { a: savedA, b: savedB };
    if (ownPartly) {
      return; // Entwurf, Doppelschutz und Merker bleiben, bis der ganze eigene Stand angekommen ist
    }
    sentRef.current = null;
    // Den eigenen Merker löscht nur das vollständige Echo oder ein anderes Spiel, nicht ein fremder Zwischenstand
    if (own || !sameMatch) {
      ownSentRef.current = null;
    }
    if (sameMatch && movedElsewhere && !own && draftOpen) {
      // @FU-104: Entwurf bleibt sichtbar, wird aber nicht gesendet, bis Olli bewusst bei ihm bleibt
      const next: ScoreChangedElsewhere = { goalsA: savedA, goalsB: savedB, by: null };
      setChanged(next);
      resolveAuthorRef.current?.().then(
        (by) => { if (by) { setChanged((current) => (current === next ? { ...next, by } : current)); } },
        () => undefined,
      );
      return;
    }
    setChanged(null);
    setA(asText(savedA));
    setB(asText(savedB));
    setInvalidSides(NONE_INVALID);
  }, [resetKey, savedA, savedB]);

  const showSaved = useCallback(() => {
    setChanged(null);
    sentRef.current = null;
    ownSentRef.current = null;
    setA(asText(savedRef.current.a));
    setB(asText(savedRef.current.b));
    setInvalidSides(NONE_INVALID);
  }, []);

  const commit = useCallback((valueA: string, valueB: string) => {
    const badA = valueA !== '' && !WHOLE_NUMBER.test(valueA);
    const badB = valueB !== '' && !WHOLE_NUMBER.test(valueB);
    if (badA || badB) {
      setInvalidSides({ a: badA, b: badB });
      return;
    }
    if (valueA === '' || valueB === '' || changedRef.current !== null) {
      return;
    }
    const goalsA = parseInt(valueA, 10);
    const goalsB = parseInt(valueB, 10);
    const next: Pair = { a: goalsA, b: goalsB };
    const saved = savedRef.current;
    const sent = sentRef.current;
    if ((!allowUnchanged && saved.a === goalsA && saved.b === goalsB) || (sent?.a === goalsA && sent.b === goalsB)) {
      return;
    }
    sentRef.current = next;
    ownSentRef.current = next;
    const stillCurrent = () => sentRef.current === next;
    try {
      // Nicht gespeichert („Nein“, Abbruch, Ablehnung): dieser Stand ist nicht mehr Ollis eigener (Echo-Merker weg)
      const notSaved = () => {
        if (ownSentRef.current === next) {
          ownSentRef.current = null;
        }
        if (stillCurrent()) {
          showSaved();
        }
      };
      Promise.resolve(onCommitRef.current(goalsA, goalsB)).then(
        (result) => {
          if (result === false) {
            notSaved();
          } else if (result === 'unsaved' && stillCurrent()) {
            sentRef.current = null;
            ownSentRef.current = null;
          }
        },
        notSaved,
      );
    } catch {
      showSaved();
    }
  }, [showSaved, allowUnchanged]);

  /** Ungültige Eingabe zeigt den Hinweis (beim Verlassen und beim Speichern), gesendet wird hier nie */
  const validate = useCallback((valueA: string, valueB: string) => {
    const badA = valueA !== '' && !WHOLE_NUMBER.test(valueA);
    const badB = valueB !== '' && !WHOLE_NUMBER.test(valueB);
    setInvalidSides({ a: badA, b: badB });
  }, []);

  const filled = a !== '' && b !== '' && WHOLE_NUMBER.test(a) && WHOLE_NUMBER.test(b);
  const unchanged = !allowUnchanged && a === asText(savedA) && b === asText(savedB);
  const canSave = filled && !unchanged && changed === null && !invalidSides.a && !invalidSides.b;

  const save = useCallback(() => {
    commit(draftRef.current.a, draftRef.current.b);
  }, [commit]);

  const fieldRefs = useRef<Record<ScoreSide, HTMLInputElement | null>>({ a: null, b: null });

  const fieldProps = (side: ScoreSide): ScoreFieldProps => ({
    value: side === 'a' ? a : b,
    invalid: invalidSides[side],
    describedBy: hintId,
    enterKeyHint: side === 'a' ? 'next' : 'done',
    inputRef: (element) => { fieldRefs.current[side] = element; },
    onChange: (event) => {
      sentRef.current = null;
      setInvalidSides(NONE_INVALID);
      (side === 'a' ? setA : setB)(event.target.value);
    },
    onBlur: () => validate(a, b),
    onKeyDown: (event) => {
      if (event.key === 'Enter') {
        // @FU-101: Enter im ersten Feld springt ins zweite, im zweiten wirkt es wie „Ergebnis speichern“ (nur bei gefüllten,
        // gültigen Feldern; sonst nichts). Verlassen eines Feldes speichert nie.
        event.preventDefault();
        if (side === 'a') {
          fieldRefs.current.b?.focus();
        } else {
          commit(a, b);
        }
      } else if (event.key === 'Escape') {
        showSaved();
      }
    },
  });

  const keepDraft = useCallback(() => { setChanged(null); }, []);

  const bump = useCallback((side: ScoreSide, delta: 1 | -1) => {
    const text = side === 'a' ? draftRef.current.a : draftRef.current.b;
    if (text !== '' && !WHOLE_NUMBER.test(text)) {
      return;
    }
    const current = text === '' ? null : parseInt(text, 10);
    if (delta < 0 && (current === null || current === 0)) {
      return;
    }
    const next = Math.min(MAX_GOALS, current === null ? 1 : current + delta);
    sentRef.current = null;
    setInvalidSides(NONE_INVALID);
    (side === 'a' ? setA : setB)(String(next));
  }, []);

  const fill = useCallback((goalsA: number, goalsB: number) => {
    sentRef.current = null;
    setInvalidSides(NONE_INVALID);
    setChanged(null);
    setA(String(goalsA));
    setB(String(goalsB));
  }, []);

  return { invalid: invalidSides.a || invalidSides.b, hintId, fieldProps, changed, keepDraft, canSave, complete: filled, save, bump, fill };
}
