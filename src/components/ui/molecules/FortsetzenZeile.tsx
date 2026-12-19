/**
 * FortsetzenZeile – „Spiel fortsetzen“ als Zeile über dem nächsten Spiel (@SL-269, @SL-270, Entscheidung B):
 * „Spiel 11 · Ende 2:1 · [Spiel 11 fortsetzen] noch 25 s“. Gebaut auf `HinweisMitTaste` (ruhiger Ton, Symbol und Taste in einer Zeile, Tippziel ≥ 44 px).
 * Die Restfrist steht sichtbar, ist aber für Hilfstechnik kein Teil des Namens und keine Live-Ansage: sie hängt als Beschreibung an der Taste und wird
 * beim Fokussieren einmal vorgelesen, nicht jede Sekunde (WCAG 2.2.1, Review #641 S1). Texte und Zahlen kommen vom Aufrufer (i18n).
 */
import { useId, type ReactElement, type ReactNode } from 'react';
import { ArbeitsTaste } from './ArbeitsTaste';
import { HinweisMitTaste } from './HinweisMitTaste';
import styles from './FortsetzenZeile.module.css';

export interface FortsetzenZeileProps {
  symbol: ReactNode;
  /** „Spiel 11 · Ende 2:1“ */
  ende: string;
  /** Beschriftung der Taste: „Spiel 11 fortsetzen“ */
  taste: string;
  /** Restfrist: „noch 25 s“ */
  rest: string;
  onFortsetzen: () => void;
  'data-testid'?: string;
  /** Test-ID der Taste (Vorgabe `match-continue-row-button`). */
  tasteTestId?: string;
}

export function FortsetzenZeile({ symbol, ende, taste, rest, onFortsetzen, 'data-testid': testId = 'match-continue-row', tasteTestId = 'match-continue-row-button' }: FortsetzenZeileProps): ReactElement {
  const restId = useId();
  return (
    <HinweisMitTaste
      ton="ruhig" symbol={symbol} titel={ende} data-testid={testId}
      taste={(
        <>
          <ArbeitsTaste imHinweis onClick={onFortsetzen} aria-describedby={restId} data-testid={tasteTestId}>{taste}</ArbeitsTaste>
          <span id={restId} className={styles.rest} data-testid={`${testId}-rest`} aria-hidden="true">{rest}</span>
        </>
      )}
    />
  );
}
