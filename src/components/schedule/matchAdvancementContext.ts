/**
 * „Weiterkommen festlegen“ (hf-pt8f): was der Spielplan und das Cockpit darüber wissen. Den Anbieter stellt
 * `features/advancement`; ohne Anbieter (Zuschauer, Vorschau) bietet keine Ansicht etwas an.
 */
import { createContext } from 'react';

export interface MatchAdvancementState {
  /** `places` = Finale oder Platzierungsspiel. */
  task: 'advance' | 'places';
  decided: boolean;
}

export interface MatchAdvancement {
  /** `undefined` = an diesem Spiel ist nichts festzulegen oder das Recht fehlt. */
  stateOf: (matchId: string) => MatchAdvancementState | undefined;
  /** „Turnierleitung hat entschieden“ am Spiel (@TM-239); braucht kein Recht zum Festlegen, auch Helfer sehen es. */
  leadDecided: (matchId: string) => boolean;
  /** Öffnet den Dialog (über die Adresse). */
  open: (matchId: string) => void;
}

export const MatchAdvancementContext = createContext<MatchAdvancement | null>(null);
