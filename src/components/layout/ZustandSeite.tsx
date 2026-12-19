/**
 * ZustandSeite – eine ganze Seite, auf der nur ein Zustand steht (lädt, kein Zugriff, anderes Gerät): der Zustand sitzt oben mittig,
 * nie eine leere weiße Fläche. Nur Anordnung; der Zustand selbst kommt als Kind (`Zustand`).
 */
import type { ReactElement, ReactNode } from 'react';

export function ZustandSeite({ children }: { children: ReactNode }): ReactElement {
  return <div className="flex min-h-screen items-start justify-center bg-background p-md text-text-primary">{children}</div>;
}
