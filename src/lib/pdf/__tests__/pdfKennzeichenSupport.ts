/**
 * Maße für die Kennzeichen-Tests (hf-5vdj): Tintenkasten eines Textstücks und Paare, die sich überdrucken. Nur für Tests.
 */
import { printUnit } from '../../../design-tokens/print';
import type { LayoutText } from './pdfjsLayout';

/** Lichter Abstand zweier Texte übereinander, mm (Auftrag hf-5vdj). */
export const MIN_STACK = 0.8;
/** Texte nebeneinander dürfen sich nicht berühren, mm. */
const MIN_SIDE = 0.3;
export const TOL = 0.02;
/**
 * Tintenhöhe in em, an den Glyphen von Inter 4.1 abgelesen: Ziffern, Versalien und Oberlängen 0,7275 (nur „f“ und „ß“ bis 0,76),
 * ohne diese das „t“ 0,676, sonst die x-Höhe; Unterlängen nur bei Zeichen, die eine haben.
 */
const CAP_EM = 0.7275;
const TALL = /[0-9A-ZÄÖÜbdfhikläöüß]/;
const T_EM = 0.676;
const X_EM = 0.546;
export const inkTopEm = (text: string): number => (TALL.test(text) ? CAP_EM : text.includes('t') ? T_EM : X_EM);
const DESCENT_EM = 0.21;
const DESCENDER = /[gjpqy(),;/]/;

export function box(t: LayoutText): { x1: number; x2: number; y1: number; y2: number } {
  const em = t.size * printUnit.mmPerPt;
  return { x1: t.x, x2: t.x + t.w, y1: t.y - inkTopEm(t.str) * em, y2: t.y + (DESCENDER.test(t.str) ? DESCENT_EM * em : 0) };
}

/** Paare, die sich überdrucken, zu nah übereinander stehen oder sich seitlich berühren. */
export function conflictsIn(texts: readonly LayoutText[]): string[] {
  return texts.flatMap((a, i) => texts.slice(i + 1).flatMap(b => {
    const A = box(a);
    const B = box(b);
    const side = Math.max(A.x1, B.x1) - Math.min(A.x2, B.x2);
    const stack = Math.max(A.y1, B.y1) - Math.min(A.y2, B.y2);
    const bad = (side < 0 && stack < MIN_STACK - TOL) || (stack < 0 && side < MIN_SIDE);
    return bad ? [`${a.str} | ${b.str} (seitlich ${side.toFixed(2)}, übereinander ${stack.toFixed(2)})`] : [];
  }));
}
