/**
 * DialogSurface – gemeinsamer Grundbaustein aller Dialoge und Blätter (B-43a).
 *
 * Liefert: Abdunkelung, deckende Fläche (surfaceElevated, nie Verlauf oder
 * Transparenz), Lesebreite, Fokusfalle, Esc/Zurück (abschaltbar für die
 * Einwilligung), Scroll-Sperre, Portal in document.body und die Form am Handy
 * (Blatt von unten bei placement="sheet"; zentriert, oben ausgerichtet unter
 * tabletDown bei placement="center").
 *
 * Seitenpanel (placement="side", Offene Punkte, @TM-110): volle Höhe, rechts verankert, Breite bis `maxWidth`; mit Kopf-Slot scrollt nur der Inhalt.
 *
 * Handy-Blatt (B-43b3, @OB-021/@OB-055): zentrierte Dialoge erscheinen unter
 * breakpoints.sheet (600 px) als Blatt von unten (volle Breite, unten verankert, Safe-Area);
 * size="fullscreen" bleibt Vollbild. `data-layout` zeigt die wirksame Form
 * (center | sheet | fullscreen), `data-placement` die angeforderte.
 *
 * Kopf und Fuß (S1, @OB-062/@OB-063): Mit den Slots `header` und/oder `footer` bleiben Kopf (Titel,
 * Schließen) und Tasten-Fuß stehen; nur der Inhalt (`children`) dazwischen scrollt. Die Fläche ist dann
 * eine Spalte, der Inhalt `flex: 1 1 auto` mit eigenem Scroll und Mindesthöhe `touchTargets.primary`; unter dieser Höhe (400 % Zoom)
 * scrollt die ganze Fläche, damit alles erreichbar bleibt (WCAG 1.4.10).
 * Ein kurzer Inhalt wird nicht gestreckt (die Fläche ist so hoch wie ihr Inhalt, höchstens `maxHeight`).
 * Mit `moreBelowHint` liegt über dem Fuß ein Verlauf, solange der Inhalt darunter weitergeht (@EK-070, Handy).
 * Am Blatt trägt der Fuß den Safe-Area-Abstand. Ohne Slots bleibt alles wie zuvor (Fläche scrollt als Ganzes).
 *
 * Verbindliche Vorgaben: @OB-055 (deckende Fläche, Kontrast); Schließen-Verhalten über `dismissible`.
 */
import { ReactNode, RefObject, useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { breakpointValues, cssVars, dialogWidths, mediaQueries } from '../../../design-tokens';
import { useFocusTrap } from '../../../hooks/useFocusTrap';
import { berechneForm, bodyStyle, footerStyle, moreAnchorStyle, moreStyle, panelStil, scrimStil, slotFixed } from './dialogSurfaceLayout';
import { acquireScrollLock, releaseScrollLock } from './dialogScrollLock';
import { useMoreBelow } from './useMoreBelow';

/** Ist das Fenster schmaler als das Blatt-Token? (Größenänderung wird verfolgt.) */
function useBelowSheetWidth(): boolean {
  const query = () => typeof window !== 'undefined' && window.innerWidth < breakpointValues.sheet;
  const [below, setBelow] = useState<boolean>(query);
  useEffect(() => {
    const onResize = () => setBelow(query());
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return below;
}

/**
 * Steht irgendein modaler Dialog offen (jede Rolle: `dialog` und `alertdialog`, etwa die Abpfiff-Rückfrage)? Die Tastenkürzel des Cockpits
 * schweigen dann (@SL-142, Plan Cockpit v2 A4-1). Die Markierung setzt nur dieser Baustein, deshalb liegt die Abfrage hier.
 */
// eslint-disable-next-line react-refresh/only-export-components -- reine Abfrage, hängt an der Markierung dieses Bausteins
export function istModalerDialogOffen(): boolean {
  return typeof document !== 'undefined' && document.querySelector('[aria-modal="true"]') !== null;
}

export interface DialogSurfaceProps {
  /** Ist der Dialog offen? Geschlossen rendert der Baustein nichts. */
  isOpen: boolean;
  /** Schließen: Esc, Zurück-Taste, Abdunkelung (wenn erlaubt). */
  onClose?: () => void;
  /** false = Esc und Zurück-Taste schließen nicht (z. B. Eingaben, die nicht verloren gehen dürfen). Standard: true. */
  dismissible?: boolean;
  /** Klick auf die Abdunkelung schließt. Standard: true (nur wirksam, wenn dismissible). */
  closeOnBackdropClick?: boolean;
  /** Eigene Aktion beim Klick auf die Abdunkelung statt onClose (Esc und Zurück bleiben onClose). */
  onBackdropClick?: () => void;
  /** ARIA-Rolle: dialog (Standard) oder alertdialog (Rückfrage, die eine Entscheidung verlangt). */
  role?: 'dialog' | 'alertdialog';
  /** Form: zentriert (Standard), Blatt von unten oder Seitenpanel rechts (volle Höhe, Breite bis `maxWidth`; mit `maxWidth="100%"` füllt es am Handy die ganze Fläche). */
  placement?: 'center' | 'sheet' | 'side';
  /**
   * Größe: normal (Standard) oder Vollbild. Vollbild füllt auf jedem Gerät die ganze Fläche
   * (kein Rand, keine Rundung); Kopf, Inhalt und Fußleiste ordnet der Aufrufer als direkte
   * Kinder, der Inhalt (`main`) scrollt, die Fußleiste klebt unten. Für Eingabe-Bildschirme
   * wie das Strafstoßschießen (B-43b2-F).
   */
  size?: 'default' | 'fullscreen';
  /** Lesebreite der Fläche. Standard 480px (bei Vollbild ohne Wirkung). */
  maxWidth?: string;
  /** Stapelhöhe; Standard: Navigation. */
  zIndex?: number;
  /** Farbe des Rahmens (z. B. Warnfarbe bei Rückfragen); Standard: normaler Rahmen. */
  accent?: string;
  /** id des Titels für aria-labelledby. */
  labelledBy?: string;
  /** Ersatz-Bezeichnung, wenn kein Titel existiert. */
  ariaLabel?: string;
  /** id des Textes für aria-describedby. */
  describedBy?: string;
  /** Start-Ziel des Fokus (@OB-014: bei gefährlichen Rückfragen zuerst „Abbrechen“). */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** Zurück-Taste schließt (Standard: wie dismissible). false für Seiten, auf denen Zurück navigiert. */
  closeOnBack?: boolean;
  /** @OB-014: Enter löst in gefährlichen Rückfragen nichts aus. */
  suppressEnter?: boolean;
  /** Kopf (Titel, Schließen): bleibt oben stehen, scrollt nicht mit (S1, @OB-062). */
  header?: ReactNode;
  /** Tasten-Fuß: bleibt unten stehen, scrollt nicht mit; trägt am Blatt den Safe-Area-Abstand (S1, @OB-062). */
  footer?: ReactNode;
  /** Verlauf am unteren Rand des Scrollbereichs, solange darunter Inhalt folgt (nur mit Kopf- oder Fuß-Slot). */
  moreBelowHint?: boolean;
  /** Zusätzliche Klasse der Fläche (für Feinregeln der Aufrufer). */
  panelClassName?: string;
  /** data-testid der Fläche (Standard: dialog-surface). */
  testId?: string;
  /** data-testid der Abdunkelung (für Tests, die darauf klicken). */
  scrimTestId?: string;
  children: ReactNode;
}

export const DialogSurface = ({
  isOpen,
  onClose,
  dismissible = true,
  closeOnBackdropClick = true,
  onBackdropClick,
  role = 'dialog',
  placement = 'center',
  size = 'default',
  maxWidth = dialogWidths.md,
  zIndex = cssVars.zIndex.navigation,
  accent,
  labelledBy,
  ariaLabel,
  describedBy,
  initialFocusRef,
  suppressEnter,
  closeOnBack,
  panelClassName,
  header,
  footer,
  moreBelowHint = false,
  testId = 'dialog-surface',
  scrimTestId,
  children,
}: DialogSurfaceProps) => {
  const focusTrap = useFocusTrap({
    isActive: isOpen,
    onEscape: dismissible ? onClose : undefined,
    closeOnBack: closeOnBack ?? dismissible,
    initialFocusRef,
    suppressEnter,
  });
  const generatedId = useId();
  const { ref: bodyRef, more } = useMoreBelow();
  const belowSheetWidth = useBelowSheetWidth();

  useEffect(() => {
    if (!isOpen) {return undefined;}
    acquireScrollLock();
    return releaseScrollLock;
  }, [isOpen]);

  if (!isOpen) {return null;}

  const form = berechneForm(size, placement, belowSheetWidth);
  const { isSheet, layout } = form;
  // Slots wirken nur in der normalen Größe; Vollbild ordnet der Aufrufer selbst (B-43b2-F)
  const hasHeader = Boolean(header);
  const hasFooter = Boolean(footer);
  const hasSlots = !form.isFull && (hasHeader || hasFooter);
  const sheetHeight = placement === 'sheet' ? '80' : '90';

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (dismissible && closeOnBackdropClick && e.target === e.currentTarget) {
      (onBackdropClick ?? onClose)?.();
    }
  };

  const scrimStyle = scrimStil(form, zIndex);
  const panelStyle = panelStil({ form, placement, maxWidth, accent, hasSlots, hasFooter });

  const dialog = (
    <div style={scrimStyle} className="dialog-surface-scrim" data-placement={placement} data-layout={layout} data-size={size} data-testid={scrimTestId} onClick={handleBackdropClick}>
      <div
        ref={focusTrap.containerRef}
        style={panelStyle}
        className={['dialog-surface-panel', panelClassName].filter(Boolean).join(' ')}
        data-placement={placement}
        data-layout={layout}
        data-size={size}
        data-testid={testId}
        onClick={(e) => e.stopPropagation()}
        role={role}
        aria-modal="true"
        aria-labelledby={labelledBy ?? (ariaLabel ? undefined : generatedId)}
        aria-label={ariaLabel}
        aria-describedby={describedBy}
      >
        {hasSlots ? (
          <>
            {hasHeader && <div style={slotFixed} data-testid="dialog-surface-header">{header}</div>}
            <div ref={moreBelowHint ? bodyRef : undefined} style={bodyStyle} data-testid="dialog-surface-body">{children}</div>
            {more && <div style={moreAnchorStyle} aria-hidden="true"><div style={moreStyle} data-testid="dialog-surface-more" /></div>}
            {hasFooter && <div style={footerStyle(isSheet)} className="dialog-surface-footer" data-testid="dialog-surface-footer">{footer}</div>}
          </>
        ) : (
          <>
            {header}
            {children}
            {footer}
          </>
        )}
      </div>

      <style>{`
        @keyframes dialogSurfaceSlideIn {
          from { opacity: 0; transform: translateY(-20px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes dialogSurfaceSlideSide {
          from { transform: translateX(100%); }
          to { transform: translateX(0); }
        }
        @keyframes dialogSurfaceSlideUp {
          from { transform: translateY(100%); }
          to { transform: translateY(0); }
        }
        .dialog-surface-panel[data-layout="sheet"] {
          max-height: ${sheetHeight}vh;
          max-height: ${sheetHeight}dvh;
        }
        ${mediaQueries.tabletDown} {
          .dialog-surface-scrim[data-layout="center"] {
            padding: ${cssVars.spacing.sm} !important;
            padding-top: ${cssVars.spacing.xl} !important;
            align-items: flex-start !important;
          }
          .dialog-surface-panel[data-layout="center"] {
            max-width: 100% !important;
          }
          /* .dialog-surface-edge: eigener Kopf oder Inhalt eines Dialogs auf derselben Seitenkante wie der Tasten-Fuß (@ZP-118) */
          .dialog-surface-footer,
          .dialog-surface-edge {
            padding-left: ${cssVars.spacing.md} !important;
            padding-right: ${cssVars.spacing.md} !important;
          }
        }
      `}</style>
    </div>
  );

  return createPortal(dialog, document.body);
};
