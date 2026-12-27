/**
 * Folgt in einem Scrollbereich unten noch Inhalt? Für den Hinweis am unteren Rand von `DialogSurface` (@EK-070, Handy): ohne ihn
 * sieht man an einer sauberen Schnittkante nicht, dass darunter Felder stehen. Verfolgt Scrollen, Größe und Inhalt.
 */
import { useEffect, useState } from 'react';

/** `ref` an den Scrollbereich hängen; `more` ist wahr, solange mehr als ein Pixel darunter liegt. */
export function useMoreBelow(): { ref: (element: HTMLElement | null) => void; more: boolean } {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    if (element === null) { return undefined; }
    const update = () => setMore(element.scrollHeight - element.scrollTop - element.clientHeight > 1);
    update();
    element.addEventListener('scroll', update, { passive: true });
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    resize?.observe(element);
    const content = new MutationObserver(update);
    content.observe(element, { childList: true, subtree: true, characterData: true });
    return () => {
      element.removeEventListener('scroll', update);
      resize?.disconnect();
      content.disconnect();
    };
  }, [element]);
  return { ref: setElement, more: element !== null && more };
}
