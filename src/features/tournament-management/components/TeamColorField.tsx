/**
 * Trikotfarbe eines Teams im Reiter „Teams“ (@W3-028): Farbwähler mit Namen der Palettenfarben.
 * Eine Palettenfarbe gilt sofort. Beim freien Farbwähler ruft `ColorPicker` bei jeder Zeigerbewegung `onChange`; gespeichert wird
 * erst beim Loslassen (Zeiger/Taste) oder nach kurzer Ruhe, nicht bei jeder Bewegung (jede Speicherung ist ein ganzes Turnier).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ColorPicker } from '../../../components/ui';
import { palette, wizardJerseyPresets } from '../../../design-tokens/colors/palette';

/** So lange Ruhe beim Ziehen, bevor gespeichert wird (Loslassen speichert sofort). */
export const COLOR_COMMIT_DELAY_MS = 400;
/** So lange zeigt der Wähler die gespeicherte Farbe weiter, wenn der Wert vom Elternteil nicht ankommt (z. B. Speichern abgelehnt). */
export const COLOR_PENDING_MAX_MS = 3000;

type JerseyKey = Exclude<keyof typeof palette.jersey, 'neonGreen'>;
const JERSEY_KEYS = Object.keys(palette.jersey).filter((k): k is JerseyKey => k !== 'neonGreen');
const sameColor = (a: string, b: string | undefined): boolean => a.toUpperCase() === b?.toUpperCase();
const isPresetColor = (hex: string): boolean => wizardJerseyPresets.some((p) => sameColor(p, hex));

interface TeamColorFieldProps {
  /** Gespeicherte Trikotfarbe (Hex); `undefined` = „Unbekannt“ (@W3-042) */
  value: string | undefined;
  /** Speichert die Farbe (ganzes Turnier); `undefined` stellt „Unbekannt“ wieder her */
  onCommit: (color: string | undefined) => void;
}

export function TeamColorField({ value, onCommit }: TeamColorFieldProps) {
  const { t } = useTranslation('tournament');
  const [draft, setDraft] = useState<string | undefined>(undefined);
  // Gerade gespeicherte Farbe, deren Wert vom Elternteil noch nicht zurück ist. Ohne sie bekäme der Wähler zwischen Loslassen und Rückkehr
  // des Werts kurz die ALTE Farbe zurück und setzte seinen Farbton zurück (react-colorful ≥ 5.9, @W3-028: Farbton, dann Fläche).
  const [pending, setPending] = useState<string | undefined>(undefined);
  const pendingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const draftRef = useRef<string | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const commitRef = useRef(onCommit);
  const valueRef = useRef(value);
  useEffect(() => { commitRef.current = onCommit; valueRef.current = value; });

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const color = draftRef.current;
    draftRef.current = undefined;
    setDraft(undefined);
    if (color !== undefined && !sameColor(color, valueRef.current)) {
      setPending(color);
      clearTimeout(pendingTimer.current);
      pendingTimer.current = setTimeout(() => setPending(undefined), COLOR_PENDING_MAX_MS);
      commitRef.current(color);
    }
  }, []);

  // Der Wert ist beim Elternteil angekommen: die gemerkte Farbe wird nicht mehr gebraucht
  useEffect(() => {
    if (pending !== undefined && sameColor(pending, value)) {
      clearTimeout(pendingTimer.current);
      setPending(undefined);
    }
  }, [pending, value]);

  // Beim Schließen der Karte oder Verlassen des Reiters geht keine Auswahl verloren
  useEffect(() => () => {
    clearTimeout(timer.current);
    clearTimeout(pendingTimer.current);
    const color = draftRef.current;
    if (color !== undefined && !sameColor(color, valueRef.current)) { commitRef.current(color); }
  }, []);

  const handleChange = (color: string) => {
    draftRef.current = color;
    setDraft(color);
    clearTimeout(timer.current);
    if (isPresetColor(color)) { flush(); return; }
    timer.current = setTimeout(flush, COLOR_COMMIT_DELAY_MS);
  };

  // @W3-042: „Unbekannt“ gilt sofort und überholt eine noch offene Ziehfarbe
  const handleUnknown = () => {
    clearTimeout(timer.current);
    draftRef.current = undefined;
    setDraft(undefined);
    clearTimeout(pendingTimer.current);
    setPending(undefined);
    commitRef.current(undefined);
  };

  const shown = draft ?? pending ?? value;
  const nameOf = (hex: string): string | undefined => {
    const key = JERSEY_KEYS.find((k) => sameColor(palette.jersey[k], hex));
    return key === undefined || !isPresetColor(hex) ? undefined : t(`teams.jerseyColorNames.${key}`);
  };

  return (
    <div onPointerUp={flush} onKeyUp={flush} onBlur={flush}>
      <ColorPicker value={shown} valueLabel={shown === undefined ? undefined : nameOf(shown)} presetLabel={nameOf} onChange={handleChange} onUnknown={handleUnknown} />
    </div>
  );
}
