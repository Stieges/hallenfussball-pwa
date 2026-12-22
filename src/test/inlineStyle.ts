import { expect } from 'vitest';

/**
 * Prüfweg für Inline-Stile, die auf CSS-Variablen (Tokens) zeigen.
 *
 * Hintergrund: jsdom 31 löst `var(--…)` beim berechneten Stil wirklich auf; die Tokens sind in der
 * Testumgebung aber nicht definiert, darum findet `toHaveStyle({ x: 'var(--…)' })` den Wert nicht mehr.
 * Die Anforderungen prüfen „der Stil nennt dieses Token“. Das steht unverändert im Inline-Stil des
 * Elements (`element.style`), und dort liefert jsdom den geschriebenen Wert zurück.
 */
export function leseInlineStil(element: Element, eigenschaft: string): string {
  return (element as HTMLElement).style.getPropertyValue(eigenschaft);
}

const alsKebab = (name: string): string => name.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);

/** Jeder angegebene Inline-Stil (camelCase-Name) hat genau den angegebenen Wert. */
export function erwarteInlineStil(element: Element, stile: Record<string, string>): void {
  for (const [name, wert] of Object.entries(stile)) {
    expect(leseInlineStil(element, alsKebab(name)), `Inline-Stil ${alsKebab(name)}`).toBe(wert);
  }
}

/** Nächster Vorfahr (oder das Element selbst), dessen Inline-Stil `eigenschaft` zum Muster passt. */
export function naechsterMitInlineStil(
  element: Element,
  eigenschaft: string,
  muster: RegExp,
): HTMLElement | null {
  for (let knoten: Element | null = element; knoten; knoten = knoten.parentElement) {
    if (muster.test(leseInlineStil(knoten, eigenschaft))) {
      return knoten as HTMLElement;
    }
  }
  return null;
}
