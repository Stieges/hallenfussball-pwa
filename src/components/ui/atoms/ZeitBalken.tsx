/**
 * ZeitBalken – Balken unter der Uhr der Laptop-Tafel (@SL-180, Regeln des Hallenmonitors @ZM-145, @ZM-166).
 *
 * Reine Anzeige, für Bildschirmleser verborgen (die Zeit steht in der Uhr). Der gefüllte Anteil nimmt mit der Restzeit ab bzw. wächst bei vorwärts zählender Uhr mit der gespielten Zeit (@ZM-139); die Farbe
 * sagt den Zustand: Grün läuft, Grau angehalten, Gedämpft Pause, Violett nur wenn das Modell es setzt (`BALKEN_TON_SCHLUSSPHASE`) – nie Rot (Rot gehört dem Live-Abzeichen).
 * Höhe aus dem Token der Stufe (`--cockpit-balken`) bzw. `hoehe` (Hallenmonitor: `displayLayout.scoreArea.progressHeight`), Spur
 * optional in der Farbe des Monitor-Themas (`spur`); nur Farben und Maße aus Tokens. Die Regel steht in `core/view/zeitBalken`.
 */
import type { CSSProperties, ReactElement } from 'react';
import { cssVars } from '../../../design-tokens';
import type { ScoreboardBalken } from '../molecules/scoreboardTypes';

export interface ZeitBalkenProps extends ScoreboardBalken {
  testId?: string;
  /** Höhe als Token (Hallenmonitor); ohne Angabe die Stufe der Tafel (`--cockpit-balken`) */
  hoehe?: string;
  /** Farbe der Spur als Token (Monitor-Thema); ohne Angabe die Trennlinie der Tafel */
  spur?: string;
  /** Füllfarben je Ton statt der Tafel-Farben (Hallenmonitor, Profil „Halle (sehr fern)“: abgestimmt auf die Bahn, @ZM-215); ohne Angabe die Farben der Tafel */
  farben?: Partial<Record<ScoreboardBalken['ton'], string>>;
}

const FARBE: Record<ScoreboardBalken['ton'], string> = {
  gruen: cssVars.colors.scoreboardOk,
  grau: cssVars.colors.scoreboardNeutral,
  gedaempft: cssVars.colors.scoreboardTextMuted,
  violett: cssVars.colors.scoreboardFinalPhase,
};

export function ZeitBalken({ anteil, ton, testId, hoehe, spur: spurFarbe, farben }: ZeitBalkenProps): ReactElement {
  const gefuellt = Math.max(0, Math.min(1, anteil));
  const spur: CSSProperties = {
    height: hoehe ?? 'var(--cockpit-balken, var(--spacing-sm))', borderRadius: cssVars.borderRadius.full, overflow: 'hidden',
    background: spurFarbe ?? cssVars.colors.scoreboardDivider,
  };
  const fuellung: CSSProperties = { height: '100%', width: `${(gefuellt * 100).toFixed(2)}%`, borderRadius: cssVars.borderRadius.full, background: farben?.[ton] ?? FARBE[ton] };
  return (
    <div style={spur} aria-hidden="true" data-testid={testId} data-ton={ton} data-anteil={gefuellt.toFixed(3)}>
      <div style={fuellung} />
    </div>
  );
}
