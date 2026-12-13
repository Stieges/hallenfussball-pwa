/**
 * ChecklistenZeile – eine Zeile von „Was fehlt noch“ (@VS-022, @VS-028): Stand mit Wort und Zeichen, Titel, Zusatz und das Ziel des Sprungs.
 * Die GANZE Zeile ist der Sprung (Entscheidung zum Mockup E0): ein Link mit `href`, der Router-Wechsel liegt beim Aufrufer (`onOeffnen`).
 * Tippfläche mindestens 56 Bildpunkte hoch. Nur Darstellung: Texte kommen übersetzt vom Aufrufer, der Baustein kennt weder Turnier noch Rolle.
 */
import type { ReactElement } from 'react';
import { Icons } from '../Icons';
import { iconSizeValues } from '../../../design-tokens';
import { StandZeichen, type StandZeichenArt } from './StandZeichen';

export interface ChecklistenZeileProps {
  stand: StandZeichenArt;
  standWort: string;
  titel: string;
  /** Zusatz unter dem Titel („Gemessen 14:02“, „Kein Netz, nicht gemessen.“). */
  text?: string;
  /** Wohin der Sprung führt („Teams“, „Sichtbarkeit“). */
  ziel: string;
  href: string;
  onOeffnen: () => void;
  testId: string;
}

export function ChecklistenZeile({ stand, standWort, titel, text, ziel, href, onOeffnen, testId }: ChecklistenZeileProps): ReactElement {
  return (
    <a
      href={href}
      data-testid={testId}
      data-stand={stand}
      onClick={(e) => { e.preventDefault(); onOeffnen(); }}
      className="flex min-h-(--touch-target-primary) flex-col gap-xs px-md py-sm text-text-primary no-underline"
    >
      <span className="flex flex-wrap items-center justify-between gap-sm">
        <StandZeichen stand={stand} wort={standWort} />
        <span className="flex items-center gap-xs text-label-lg font-semibold">
          <span>{ziel}</span>
          <Icons.ChevronRight size={iconSizeValues.sm} />
        </span>
      </span>
      <span className="text-body-lg font-bold wrap-break-word">{titel}</span>
      {text === undefined ? null : <span className="text-body-md wrap-break-word text-text-secondary">{text}</span>}
    </a>
  );
}
