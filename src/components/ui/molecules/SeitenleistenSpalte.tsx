/**
 * SeitenleistenSpalte – der Inhalt einer Seitenleiste mit Titel obenauf (@AB-001: der Turniername über den Phasen). Der Titel bricht lange
 * Wörter um, damit er auch in der schmalen Leiste nicht überläuft. Der Baustein kennt weder Turnier noch Phasen.
 */
import type { ReactElement, ReactNode } from 'react';

export interface SeitenleistenSpalteProps {
  titel: string;
  titelTestId: string;
  children: ReactNode;
}

export function SeitenleistenSpalte({ titel, titelTestId, children }: SeitenleistenSpalteProps): ReactElement {
  return (
    <div className="flex flex-col gap-lg">
      <p data-testid={titelTestId} className="m-0 min-w-0 px-sm text-title-md font-bold wrap-break-word text-text-primary">{titel}</p>
      {children}
    </div>
  );
}
