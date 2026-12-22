/**
 * Feste Leiste mit „PDF erstellen“ am unteren Rand der Inhaltsspalte (@DR-073). `sticky` greift in der Admin-Inhaltsspalte
 * nicht (`overflow-y: auto` ohne eigenes Scrollen), deshalb `fixed` mit Lage und Breite der Spalte; ein Platzhalter gleicher
 * Höhe hält das letzte Kästchen frei. Ist die Fußzeile im Bild, rückt die Leiste darüber (Impressum und Datenschutz bleiben
 * erreichbar, @RE-001).
 */
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { cssVars } from '../../../../design-tokens';

const barStyle: CSSProperties = {
  position: 'fixed',
  zIndex: cssVars.zIndex.sticky,
  display: 'flex',
  flexDirection: 'column',
  gap: cssVars.spacing.sm,
  paddingTop: cssVars.spacing.md,
  paddingBottom: `calc(${cssVars.spacing.md} + env(safe-area-inset-bottom, 0px))`,
  background: cssVars.colors.background,
  borderTop: `1px solid ${cssVars.colors.border}`,
};

interface Box {
  left: number;
  width: number;
  height: number;
  bottom: number;
}

/** Wie weit die Fußzeile der App von unten ins Bild ragt. */
function footerOverlap(): number {
  const footer = document.querySelector('[data-testid="footer-impressum-link"]')?.closest('footer');
  return footer ? Math.max(0, window.innerHeight - footer.getBoundingClientRect().top) : 0;
}

export function StatisticsActionBar({ children }: { children: ReactNode }) {
  const anchor = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box>({ left: 0, width: 0, height: 0, bottom: 0 });

  useLayoutEffect(() => {
    const measure = (): void => {
      if (!anchor.current || !bar.current) {
        return;
      }
      const { left, width } = anchor.current.getBoundingClientRect();
      const height = bar.current.offsetHeight;
      const bottom = footerOverlap();
      setBox(current =>
        current.left === left && current.width === width && current.height === height && current.bottom === bottom
          ? current
          : { left, width, height, bottom });
    };
    measure();
    window.addEventListener('resize', measure);
    // capture: die Seite kann auch in einem inneren Bereich scrollen.
    window.addEventListener('scroll', measure, { capture: true, passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    if (anchor.current) { observer?.observe(anchor.current); }
    if (bar.current) { observer?.observe(bar.current); }
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, { capture: true });
      observer?.disconnect();
    };
  }, []);

  return (
    <div ref={anchor} style={{ height: box.height }}>
      <div ref={bar} style={{ ...barStyle, left: box.left, width: box.width, bottom: box.bottom }} data-testid="statistik-leiste">
        {children}
      </div>
    </div>
  );
}
