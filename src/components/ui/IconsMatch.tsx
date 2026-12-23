import type { ReactElement, ReactNode } from 'react';

/**
 * Symbole des Live-Cockpits (Plan Scheibe 3, Aufgabe 3.1): Daumenleiste, Spalten, Blätter.
 * Eigene Datei wie `IconsTafel.tsx`, weil `Icons.tsx` an der Zeilengrenze steht. Stil wie dort:
 * Linien in `currentColor`, viewBox 0 0 24 24, dekorativ (`aria-hidden`). Die Formen stammen aus den
 * `<symbol>`-Definitionen des freigegebenen Laptop-Mockups; die Pfeife stammt aus Lucide.
 */
interface IconProps {
  size?: number | string;
}

const DEFAULT_SIZE = 20;

function icon(inhalt: ReactNode, strichBreite = 2) {
  const Symbol = ({ size = DEFAULT_SIZE }: IconProps): ReactElement => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strichBreite}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ verticalAlign: 'middle', flexShrink: 0 }}>
      {inhalt}
    </svg>
  );
  return Symbol;
}

export const MatchIcons = {
  /** Ball „G“ (freigegeben 18.12., hf-328): Ring r 9 (Strich 2 wie alle Symbole), gefülltes Mittel-Fünfeck, fünf gefüllte Kappen,
   *  die der Ring anschneidet, und kurze Nähte (Strich 1,5). Ein Ball für alle Größen und für Tor-Zeilen statt des Emoji.
   *  Die Kappen sind fertige Pfade (kein clipPath), damit das Symbol mehrfach auf einer Seite stehen kann. Teilweise gefüllt wie Karte
   *  und Live-Punkt. */
  Ball: icon(<>
    <path fill="currentColor" stroke="none" d="M12.00 7.30L16.47 10.55L14.76 15.80L9.24 15.80L7.53 10.55zM15.95 3.91L12.00 5.40L8.05 3.91A9 9 0 0 1 15.95 3.91zM20.91 13.25L18.28 9.96L18.47 5.75A9 9 0 0 1 20.91 13.25zM13.56 20.86L15.88 17.34L19.95 16.23A9 9 0 0 1 13.56 20.86zM4.05 16.23L8.12 17.34L10.44 20.86A9 9 0 0 1 4.05 16.23zM5.53 5.75L5.72 9.96L3.09 13.25A9 9 0 0 1 5.53 5.75z" />
    <path strokeWidth={1.5} d="M12.00 7.30L12.00 5.40M16.47 10.55L18.28 9.96M14.76 15.80L15.88 17.34M9.24 15.80L8.12 17.34M7.53 10.55L5.72 9.96" />
    <circle cx="12" cy="12" r="9" />
  </>),
  Flag: icon(<path d="M5 21V4M5 4h11l-2 4 2 4H5" />),
  Stopwatch: icon(<><circle cx="12" cy="13.5" r="7.5" /><path d="M12 9.5v4l2.5 1.5M9.5 3h5" /></>),
  Card: icon(<rect x="7" y="3" width="10" height="18" rx="2" />),
  Undo: icon(<path d="M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3" />),
  Pause: icon(<path d="M8 5v14M16 5v14" />),
  Play: icon(<path d="M7 4.5l12 7.5-12 7.5z" />),
  /** Pfeife (Lucide „whistle“, ISC): Abpfiff und „Match Cockpit“ der Verwaltung – es gibt nur diese eine (@OB-038). */
  Whistle: icon(<><path d="M10 6v4" /><path d="M21 6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-5.675A7 7 0 1 1 9 6z" /></>),
  More: icon(<path d="M5 12h.01M12 12h.01M19 12h.01" />, 3.5),
  List: icon(<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />, 2.5),
  Edit: icon(<path d="M4 20l4-1 11-11-3-3L5 16z" />),
  Check: icon(<path d="M5 13l4 4L19 7" />),
  Shirt: icon(<path d="M8 3L3 7l3 3 2-1v12h8V9l2 1 3-3-5-4a4 4 0 01-8 0z" />),
  Calendar: icon(<><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>),
} as const;
