/**
 * AufklappBlock – ein Block, den man mit einer Taste auf- und zuklappt („Erledigt (3)“, @VS-029: die erledigte Zeile ist eingeklappt).
 * Natives `<button>` mit `aria-expanded` und `aria-controls`, mindestens 44 Bildpunkte hoch. Der Aufrufer hält den Zustand.
 */
import type { ReactElement, ReactNode } from 'react';
import { Icons } from '../Icons';
import { iconSizeValues } from '../../../design-tokens';

export interface AufklappBlockProps {
  titel: string;
  offen: boolean;
  onUmklappen: () => void;
  /** Kennung des Inhalts (`aria-controls`); der Inhalt trägt dieselbe `id`. */
  inhaltId: string;
  testId: string;
  children: ReactNode;
}

export function AufklappBlock({ titel, offen, onUmklappen, inhaltId, testId, children }: AufklappBlockProps): ReactElement {
  const Pfeil = offen ? Icons.ChevronDown : Icons.ChevronRight;
  return (
    <div data-testid={testId} className="flex flex-col gap-sm">
      <button
        type="button"
        aria-expanded={offen}
        aria-controls={inhaltId}
        data-testid={`${testId}-knopf`}
        onClick={onUmklappen}
        className="p-0 flex min-h-(--touch-target-minimum) w-full cursor-pointer items-center gap-sm border-0 bg-transparent text-left text-label-lg font-bold text-text-secondary"
      >
        <Pfeil size={iconSizeValues.sm} />
        <span>{titel}</span>
      </button>
      {offen ? children : null}
    </div>
  );
}
