/**
 * StandZeichen – der Stand einer Zeile oder eines Punktes als Kapsel mit Zeichen UND Wort, nie Farbe allein (@VS-011, VISUAL-DESIGN § 7).
 * Die Form trägt die Bedeutung: erledigt (gefüllter Kreis mit Haken), offen (Ring mit Punkt), Warnung (Dreieck), Hinweis (Ring mit i),
 * nicht prüfbar (gestrichelter Ring mit Fragezeichen), nichts zu tun (Ring mit Strich). Nur Darstellung: das Wort kommt vom Aufrufer.
 */
import type { ReactElement, ReactNode } from 'react';
import { iconSizeValues } from '../../../design-tokens';

export type StandZeichenArt = 'erledigt' | 'offen' | 'warnung' | 'hinweis' | 'nichtPruefbar' | 'nichtsZuTun';

export interface StandZeichenProps {
  stand: StandZeichenArt;
  /** Das Wort neben dem Zeichen („offen“, „Warnung“ …), übersetzt vom Aufrufer. */
  wort: string;
  testId?: string;
}

const RAND: Record<StandZeichenArt, string> = {
  erledigt: 'border-solid border-primary bg-background',
  offen: 'border-solid border-text-primary bg-background',
  warnung: 'border-solid border-warning bg-warning-light',
  hinweis: 'border-solid border-info bg-background',
  nichtPruefbar: 'border-text-secondary border-dashed bg-background',
  nichtsZuTun: 'border-solid border-text-secondary bg-background',
};

const ZEICHEN_FARBE: Record<StandZeichenArt, string> = {
  erledigt: 'text-primary',
  offen: 'text-text-primary',
  warnung: 'text-warning',
  hinweis: 'text-info',
  nichtPruefbar: 'text-text-secondary',
  nichtsZuTun: 'text-text-secondary',
};

const FORM: Record<StandZeichenArt, ReactNode> = {
  erledigt: (
    <>
      <circle cx="12" cy="12" r="10" fill="currentColor" />
      <path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="var(--color-background)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  offen: (
    <>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2.4" />
      <circle cx="12" cy="12" r="3.6" fill="currentColor" />
    </>
  ),
  warnung: (
    <>
      <path d="M12 3L22 20H2z" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M12 9.5v5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="12" cy="17.2" r="1.3" fill="currentColor" />
    </>
  ),
  hinweis: (
    <>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2.4" />
      <path d="M12 11v6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="12" cy="7.6" r="1.4" fill="currentColor" />
    </>
  ),
  nichtPruefbar: (
    <>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="3 3" />
      <path d="M9.6 9.4a2.5 2.5 0 114 2c-.9.7-1.6 1.1-1.6 2.3" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="12" cy="17" r="1.2" fill="currentColor" />
    </>
  ),
  nichtsZuTun: (
    <>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M7.5 12h9" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </>
  ),
};

export function StandZeichen({ stand, wort, testId }: StandZeichenProps): ReactElement {
  return (
    <span
      data-testid={testId}
      data-stand={stand}
      className={`inline-flex items-center gap-xs rounded-full border-w-medium py-xs pr-sm pl-xs text-label-md font-bold text-text-primary ${RAND[stand]}`}
    >
      <svg viewBox="0 0 24 24" width={iconSizeValues.md} height={iconSizeValues.md} aria-hidden="true" focusable="false" className={`shrink-0 ${ZEICHEN_FARBE[stand]}`}>
        {FORM[stand]}
      </svg>
      <span>{wort}</span>
    </span>
  );
}
