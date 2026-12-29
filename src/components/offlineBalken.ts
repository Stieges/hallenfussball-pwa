/**
 * Platz für den festen Hinweis ohne Netz am unteren Rand (@OB-018): Der Balken legt seine gemessene Höhe als
 * CSS-Variable ab; feste Leisten am unteren Rand rücken um diese Höhe nach oben. Ohne Balken ist der Wert 0.
 * Das Seitenende (`#root`) und Leisten ohne eigenen Zugriff stehen in `styles/global.css`.
 */
const VARIABLE = '--offline-banner-height';

/** CSS-Wert: aktuelle Höhe des Balkens. */
export const BALKEN_HOEHE = `var(${VARIABLE}, 0px)`;

/** CSS-Wert für `bottom`: der gewünschte Abstand zum unteren Rand, zusätzlich über dem Balken. */
export const ueberBalken = (abstand: string): string => `calc(${abstand} + ${BALKEN_HOEHE})`;

/** Ref des Balkens (modulweit stabil): misst die Höhe, solange er steht, und räumt die Variable danach weg. */
export function messeBalken(balken: HTMLElement | null): (() => void) | undefined {
  if (balken === null) { return undefined; }
  const wurzel = document.documentElement;
  const setze = (): void => { wurzel.style.setProperty(VARIABLE, `${String(balken.offsetHeight)}px`); };
  setze();
  const beobachter = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(setze);
  beobachter?.observe(balken);
  return () => {
    beobachter?.disconnect();
    wurzel.style.removeProperty(VARIABLE);
  };
}
