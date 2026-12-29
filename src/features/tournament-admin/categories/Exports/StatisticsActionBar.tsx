/**
 * Feste Leiste mit „PDF erstellen“ am unteren Rand der Inhaltsspalte (@DR-073). `sticky` greift in der Admin-Inhaltsspalte
 * nicht (`overflow-y: auto` ohne eigenes Scrollen), deshalb `fixed` mit Lage und Breite der Spalte; ein Platzhalter gleicher
 * Höhe hält das letzte Kästchen frei. Die Fußzeile reserviert die Höhe über `--page-action-bar-h`, damit Impressum und
 * Datenschutz am Seitenende nicht darunter liegen (@RE-001).
 */
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { cssVars } from '../../../../design-tokens';
import { BALKEN_HOEHE } from '../../../../components/offlineBalken';

const barStyle: CSSProperties = {
  position: 'fixed',
  bottom: BALKEN_HOEHE, // @OB-018: über dem Hinweis ohne Netz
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
}

/** Höhe der Leiste für die Fußzeile der App (`components/layout/Footer.tsx`). */
const HEIGHT_VAR = '--page-action-bar-h';

export function StatisticsActionBar({ children }: { children: ReactNode }) {
  const anchor = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box>({ left: 0, width: 0, height: 0 });

  useLayoutEffect(() => {
    const measure = (): void => {
      if (!anchor.current || !bar.current) {
        return;
      }
      const { left, width } = anchor.current.getBoundingClientRect();
      const height = bar.current.offsetHeight;
      document.documentElement.style.setProperty(HEIGHT_VAR, `${height}px`);
      setBox(current => (current.left === left && current.width === width && current.height === height ? current : { left, width, height }));
    };
    measure();
    window.addEventListener('resize', measure);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    if (anchor.current) { observer?.observe(anchor.current); }
    if (bar.current) { observer?.observe(bar.current); }
    return () => {
      window.removeEventListener('resize', measure);
      document.documentElement.style.removeProperty(HEIGHT_VAR);
      observer?.disconnect();
    };
  }, []);

  return (
    <div ref={anchor} style={{ height: box.height }}>
      <div ref={bar} style={{ ...barStyle, left: box.left, width: box.width }} data-testid="statistik-leiste">
        {children}
      </div>
    </div>
  );
}
