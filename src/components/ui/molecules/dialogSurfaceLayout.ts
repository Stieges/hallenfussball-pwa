/**
 * Form und Stil von `DialogSurface` je Platzierung (aus `DialogSurface.tsx` ausgelagert, eine Aufgabe: aus `size`, `placement` und Fensterbreite
 * die wirksame Form (`center` | `sheet` | `side` | `fullscreen`) und die Stile der Abdunkelung, der Fläche und ihrer Slots berechnen).
 * Rein und ohne React; die Wirkung deckt `DialogSurface.test.tsx` und `DialogSurface.side.test.tsx` ab.
 */
import type { CSSProperties } from 'react';
import { cssVars } from '../../../design-tokens';

export type DialogPlacement = 'center' | 'sheet' | 'side';
export type DialogLayout = 'center' | 'sheet' | 'side' | 'fullscreen';

export interface DialogForm {
  isFull: boolean;
  isSide: boolean;
  isSheet: boolean;
  layout: DialogLayout;
}

/** Zentrierte Dialoge werden unter der Blatt-Breite zum Blatt; Vollbild bleibt Vollbild; das Seitenpanel bleibt Seitenpanel. */
export function berechneForm(size: 'default' | 'fullscreen', placement: DialogPlacement, belowSheetWidth: boolean): DialogForm {
  const isFull = size === 'fullscreen';
  const isSide = !isFull && placement === 'side';
  const isSheet = !isFull && !isSide && (placement === 'sheet' || belowSheetWidth);
  const layout: DialogLayout = isFull ? 'fullscreen' : isSide ? 'side' : isSheet ? 'sheet' : 'center';
  return { isFull, isSide, isSheet, layout };
}

// Kopf und Fuß schrumpfen nie; der Inhalt nimmt den Rest und scrollt allein (min-height: 0 lässt ihn unter die Höhe seines Inhalts schrumpfen).
export const slotFixed: CSSProperties = { flex: 'none' };
// Mindesthöhe des Inhalts: ein Bedienelement der Haupttasten-Größe. Reicht der Platz nicht einmal dafür (z. B. 400 % Zoom, 320×256),
// scrollt die ganze Fläche (WCAG 1.4.10): dann sind Kopf, Inhalt und Fuß erreichbar, statt dass der Inhalt auf 0 schrumpft.
export const bodyStyle: CSSProperties = { flex: '1 1 auto', minHeight: cssVars.touchTargets.primary, overflowY: 'auto' };
/** Anker ohne Höhe zwischen Inhalt und Fuß; der Verlauf liegt darüber auf dem Inhalt und fängt keine Zeiger ab. */
export const moreAnchorStyle: CSSProperties = { flex: 'none', position: 'relative', height: 0 };
export const moreStyle: CSSProperties = { position: 'absolute', left: 0, right: 0, bottom: 0, height: cssVars.spacing.xl, background: `linear-gradient(to top, ${cssVars.colors.shadowModal}, transparent)`, pointerEvents: 'none' };
export const footerStyle = (isSheet: boolean): CSSProperties => ({
  flex: 'none',
  borderTop: `${cssVars.borderWidth.thin} solid ${cssVars.colors.border}`,
  paddingTop: cssVars.spacing.md,
  paddingLeft: cssVars.spacing.xl,
  paddingRight: cssVars.spacing.xl,
  // Blatt: Abstand zur Unterkante plus Safe-Area (Notch, Home-Indikator), @OB-021
  paddingBottom: isSheet ? `calc(${cssVars.spacing.md} + env(safe-area-inset-bottom, 0px))` : cssVars.spacing.md,
});

export function scrimStil({ isFull, isSide, isSheet }: DialogForm, zIndex: number): CSSProperties {
  return {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: cssVars.colors.overlayStrong,
    display: 'flex',
    flexDirection: 'column',
    alignItems: isSheet ? 'stretch' : isSide ? 'flex-end' : 'center',
    // Blatt: Fläche rutscht per margin-top: auto nach unten; ein Überlauf läuft nach unten und scrollt
    // (bei flex-end wäre die Oberkante unerreichbar).
    justifyContent: isSheet ? 'flex-start' : 'center',
    zIndex,
    padding: isSheet || isFull || isSide ? 0 : cssVars.spacing.lg,
    overflowY: isFull ? 'hidden' : 'auto',
  };
}

export interface PanelStilEingabe {
  form: DialogForm;
  placement: DialogPlacement;
  maxWidth: string;
  accent: string | undefined;
  hasSlots: boolean;
  hasFooter: boolean;
}

export function panelStil({ form, placement, maxWidth, accent, hasSlots, hasFooter }: PanelStilEingabe): CSSProperties {
  const { isFull, isSide, isSheet } = form;
  return {
    background: cssVars.colors.surfaceElevated,
    color: cssVars.colors.textPrimary,
    border: accent ? `2px solid ${accent}` : `1px solid ${cssVars.colors.border}`,
    borderRadius: isFull || isSide
      ? 0
      : isSheet
        ? `${cssVars.borderRadius.lg} ${cssVars.borderRadius.lg} 0 0`
        : cssVars.borderRadius.lg,
    boxShadow: cssVars.shadows.lg,
    width: '100%',
    maxWidth: isFull || (isSheet && placement === 'center') ? '100%' : maxWidth,
    ...(isFull ? { height: '100%', display: 'flex', flexDirection: 'column' as const } : {}),
    ...(isSide ? { height: '100%' } : {}),
    // Blatt: Höhe über CSS (dvh mit vh-Rückfall, siehe Style-Block), sonst 90vh
    maxHeight: isFull || isSide ? '100%' : isSheet ? undefined : '90vh',
    marginTop: isSheet ? 'auto' : undefined,
    ...(hasSlots ? { display: 'flex', flexDirection: 'column' as const } : {}),
    // Mit Slots schrumpft der Inhalt vor der Fläche; die Fläche scrollt nur, wenn selbst die Mindesthöhe des Inhalts nicht mehr passt
    overflowY: isFull ? 'hidden' : 'auto',
    position: 'relative',
    // Safe-Area: trägt der Fuß (hasFooter), sonst die Fläche (ohne Slots und mit Kopf allein)
    paddingBottom: isSheet && !hasFooter ? `env(safe-area-inset-bottom, ${cssVars.spacing.md})` : undefined,
    animation: isSheet
      ? 'dialogSurfaceSlideUp 0.3s ease-out'
      : isSide ? 'dialogSurfaceSlideSide 0.2s ease-out' : 'dialogSurfaceSlideIn 0.2s ease-out',
  };
}
