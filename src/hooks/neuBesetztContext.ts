/**
 * Marke „neu besetzt“ (@TM-165): welche Spiele sie tragen, nur dort, wo die Leitung oder Helfer arbeiten.
 *
 * Den Anbieter (`NeuBesetztProvider.tsx`) setzt allein der Bereich der Turnierleitung (`ManagementTabContent`: Spielplan und Cockpit).
 * Zuschauer-Seite, Monitor, PDF und Vorschau haben keinen Anbieter und zeigen deshalb nie eine Marke – unabhängig davon, was in den Daten
 * steht. Welches Spiel sie trägt, entscheidet allein `istNeuBesetztMarkiert` (`core/models/neuBesetzt.ts`).
 */
import { createContext, useContext } from 'react';

export const NeuBesetztContext = createContext<ReadonlySet<string> | null>(null);

/** `true`, wenn das Spiel die Marke tragen soll; ohne Anbieter (Zuschauer, Monitor, Vorschau) immer `false`. */
export function useNeuBesetzt(matchId: string): boolean {
  return useContext(NeuBesetztContext)?.has(matchId) ?? false;
}
