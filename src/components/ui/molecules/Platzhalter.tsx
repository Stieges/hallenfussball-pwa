/**
 * Platzhalter – kurzer, leiser Text für einen Platz, der noch keinen Inhalt hat (z. B. die rechte Spalte des Arbeitsplatzes in Scheibe 1).
 * Kleiner Text mit Umbruch, ohne Karte und ohne Polster, damit er auch in einer schmalen Spalte nicht überläuft.
 */
import type { ReactElement } from 'react';

export interface PlatzhalterProps {
  text: string;
  testId: string;
}

export function Platzhalter({ text, testId }: PlatzhalterProps): ReactElement {
  return <p data-testid={testId} className="m-0 min-w-0 text-body-sm wrap-break-word text-text-secondary">{text}</p>;
}
