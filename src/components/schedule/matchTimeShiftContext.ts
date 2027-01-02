/** B-26: Kontext der Spielkarten für „Zeiten verschieben“ (siehe `MatchTimeShiftSlots.tsx`). */
import { createContext, useContext, type ReactNode } from 'react';
import { useBreakpoint } from '../../hooks/useBreakpoint';

export interface MatchTimeShiftSlotsValue {
  /** „hh:mm“ der ursprünglichen Uhrzeit (Anzeige „(war hh:mm)“), wenn sie angezeigt werden soll */
  originalTimeOf: (matchId: string) => string | undefined;
  /** ⋮-Knopf je Spiel; fehlt = kein Menü */
  renderMenu?: (matchId: string) => ReactNode;
  /** „Ab hier verschieben“ aus der Aktionsauswahl des Spiels (@SL-193): öffnet den Dialog ab diesem Spiel; fehlt = nicht angeboten */
  shiftFrom?: (matchId: string) => void;
}

export const MatchTimeShiftContext = createContext<MatchTimeShiftSlotsValue | null>(null);

/**
 * Bekommt das Menü ⋮ eine eigene Spalte in Zeile und Tabelle (@ZP-122)? Nur wenn der Spielplan ein Menü anbietet (nicht bei
 * Zuschauer und Vorschau) und erst ab 1024 px: darunter reicht die Breite nicht, das Menü behält seinen bisherigen Platz.
 */
export function useMatchMenuColumn(): boolean {
  const offered = useContext(MatchTimeShiftContext)?.renderMenu !== undefined;
  const { isDesktop } = useBreakpoint();
  return offered && isDesktop;
}
