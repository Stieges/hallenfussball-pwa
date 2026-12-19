/**
 * TafelRahmen – der Rahmen um die Tafel in der Mitte des Arbeitsplatzes (@AB-039, Block „Stand und Uhr mit den Teamnamen“): Abstand,
 * Fläche und ein Platz für einen festen Hinweis darüber. Die Tafel selbst (`ScoreboardArea`) setzt der Aufrufer hinein; der Baustein
 * kennt weder Spiel noch Turnier.
 */
import type { ReactElement, ReactNode } from 'react';

export interface TafelRahmenProps {
  children: ReactNode;
  /** Fester Hinweis über der Tafel (z. B. „Hier lässt sich nur ansehen“). */
  hinweis?: ReactNode;
  testId?: string;
}

export function TafelRahmen({ children, hinweis, testId = 'tafel-rahmen' }: TafelRahmenProps): ReactElement {
  return (
    <section data-testid={testId} className="flex flex-col gap-md">
      {hinweis}
      <div className="rounded-lg bg-surface p-sm">{children}</div>
    </section>
  );
}
