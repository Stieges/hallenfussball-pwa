import { expect } from 'vitest';

/** Drei Striche eines Menüs: nur waagrechte Linien, sonst keine Form. */
function siehtAusWieMenue(svg: SVGSVGElement): boolean {
  if (svg.querySelector('rect, circle, ellipse, polygon, polyline, line')) { return false; }
  const pfade = [...svg.querySelectorAll('path')].map((pfad) => pfad.getAttribute('d') ?? '').join(' ');
  return /^(\s*M\s*[\d.]+[ ,]+[\d.]+\s*h\s*-?[\d.]+)+\s*$/.test(pfade);
}

/** @OB-038: 24er-Raster, Strich 2, für Vorlesehilfen unsichtbar (das Wort daneben trägt den Namen), kein Menü-Zeichen. */
export function erwarteBedeutungsSymbol(svg: SVGSVGElement): void {
  expect(svg).toHaveAttribute('viewBox', '0 0 24 24');
  expect(svg).toHaveAttribute('stroke-width', '2');
  expect(svg).toHaveAttribute('aria-hidden', 'true');
  expect(siehtAusWieMenue(svg)).toBe(false);
}
