/**
 * BeschriftungsZeile – Beschriftung links, Bedienfeld rechts; passt beides nicht nebeneinander (Handy), steht das Feld darunter.
 * `ZeilenStapel` setzt zwischen die Zeilen mehr Abstand als zwischen Beschriftung und Feld.
 */
import type { ReactElement, ReactNode } from 'react';

export interface BeschriftungsZeileProps {
  beschriftung: string;
  /** Kennung des Bedienfelds (`<label htmlFor>`) */
  feldId: string;
  testId: string;
  children: ReactNode;
}

export function BeschriftungsZeile({ beschriftung, feldId, testId, children }: BeschriftungsZeileProps): ReactElement {
  return (
    <div data-testid={testId} className="flex flex-wrap items-center justify-between gap-x-md gap-y-xs">
      <label htmlFor={feldId} className="text-body-md text-text-primary">{beschriftung}</label>
      {children}
    </div>
  );
}

export function ZeilenStapel({ id, children }: { id: string; children: ReactNode }): ReactElement {
  return <div id={id} className="flex flex-col gap-md">{children}</div>;
}
