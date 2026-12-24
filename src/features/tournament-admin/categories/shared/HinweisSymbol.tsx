/**
 * HinweisSymbol – Platz für ein gezeichnetes Symbol vor einem Text in Meldungen und Hinweisen der Verwaltung (@OB-038): schrumpft nicht,
 * wenn der Text umbricht.
 */
import type { ReactElement, ReactNode } from 'react';

export function HinweisSymbol({ children }: { children: ReactNode }): ReactElement {
  return <span style={{ display: 'flex', flexShrink: 0 }}>{children}</span>;
}
