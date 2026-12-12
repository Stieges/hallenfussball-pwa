/**
 * TafelPlatzhalter – die Tafel als Platzhalter, solange das Spiel noch lädt (@AB-046 Zeile 2): Balken an den Stellen der Teamnamen, des
 * Stands und der Uhr, nie eine erfundene Zahl („0 : 0“, „00:00“). Rein dekorativ (`aria-hidden`); den Ladezustand meldet der Aufrufer
 * (`aria-busy`). Der Baustein kennt weder Spiel noch Turnier.
 */
import type { ReactElement } from 'react';

const BALKEN = 'rounded-md bg-surface-variant';

export function TafelPlatzhalter(): ReactElement {
  return (
    <div aria-hidden="true" data-testid="tafel-platzhalter" className="flex w-full flex-col items-center gap-md">
      <div className="flex w-full items-center gap-md">
        <div data-testid="tafel-platzhalter-name-links" className={`min-w-0 basis-0 h-xl grow ${BALKEN}`} />
        <div data-testid="tafel-platzhalter-stand" className={`h-xxl w-xxl shrink-0 ${BALKEN}`} />
        <div data-testid="tafel-platzhalter-name-rechts" className={`min-w-0 basis-0 h-xl grow ${BALKEN}`} />
      </div>
      <div data-testid="tafel-platzhalter-uhr" className={`h-lg w-xxl ${BALKEN}`} />
    </div>
  );
}
