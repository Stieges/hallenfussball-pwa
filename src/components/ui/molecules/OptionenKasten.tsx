/** OptionenKasten – neutraler Kasten mit Abschnittsüberschrift für zusammengehörende Einstellungen, ohne Hinweisfarbe. */
import type { ReactElement, ReactNode } from 'react';

export interface OptionenKastenProps {
  titel: string;
  testId: string;
  children: ReactNode;
}

export function OptionenKasten({ titel, testId, children }: OptionenKastenProps): ReactElement {
  return (
    <section data-testid={testId} className="mt-lg flex flex-col gap-md rounded-md border border-border p-md">
      <h4 className="m-0 text-body-md font-semibold text-text-primary">{titel}</h4>
      {children}
    </section>
  );
}
