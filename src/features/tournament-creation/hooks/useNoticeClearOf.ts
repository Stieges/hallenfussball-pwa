import { useLayoutEffect, type RefObject } from 'react';

/**
 * Hält eine fest unten rechts stehende Meldung von einem Bedienbereich frei (@OB-096): Läge sie auf ihm, rückt sie
 * direkt darüber (ohne Platz darüber: darunter); sonst bleibt sie an ihrem Platz aus dem Stylesheet.
 * Gemessen wird nur, solange die Meldung steht. Den Abstand zum Bereich liefert ihr `gap` (Token).
 */
export function useNoticeClearOf(
  noticeRef: RefObject<HTMLElement | null>,
  selector: string,
  /** Ändert sich einer der Werte (z. B. Schritt), wird neu gemessen. */
  visible: boolean,
  step: number,
): void {
  useLayoutEffect(() => {
    const notice = noticeRef.current;
    if (!visible || notice === null) { return undefined; }

    const place = (): void => {
      notice.style.bottom = '';
      const area = document.querySelector(selector)?.getBoundingClientRect();
      if (area === undefined) { return; }
      const style = getComputedStyle(notice);
      const gap = parseFloat(style.columnGap) || 0;
      const home = parseFloat(style.bottom) || 0;
      const height = notice.offsetHeight;
      const { left, right } = notice.getBoundingClientRect();
      const homeBottom = window.innerHeight - home;
      const covers = area.left < right && area.right > left
        && area.top < homeBottom + gap && area.bottom > homeBottom - height - gap;
      if (!covers) { return; }
      const above = window.innerHeight - area.top + gap;
      const below = window.innerHeight - area.bottom - gap - height;
      if (area.top - gap - height >= 0) { notice.style.bottom = `${String(above)}px`; }
      else if (below >= 0) { notice.style.bottom = `${String(below)}px`; }
    };

    place();
    window.addEventListener('scroll', place, { passive: true });
    window.addEventListener('resize', place);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    observer?.observe(document.body);
    return () => {
      window.removeEventListener('scroll', place);
      window.removeEventListener('resize', place);
      observer?.disconnect();
    };
  }, [noticeRef, selector, visible, step]);
}
