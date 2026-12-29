import { useEffect, useRef, useState, CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Button } from './ui/Button';
import { Icons } from './ui/Icons';
import { ShareDialog } from './dialogs/ShareDialog';
import { PDFExportDialog } from './dialogs/PDFExportDialog';
import { cssVars, mediaQueries, layoutHeights } from '../design-tokens'
import { Tournament, Standing } from '../types/tournament';
import { GeneratedSchedule } from '../core/generators';
import { BALKEN_HOEHE } from './offlineBalken';

export interface ScheduleActionButtonsProps {
  tournament: Tournament;
  schedule: GeneratedSchedule;
  standings: Standing[];
  variant?: 'organizer' | 'public';
  /** A-11 @ZM-019: „Aushang mit QR-Code“ im PDF-Dialog anbieten (Recht tournamentSettings). Vorgabe: nein. */
  canCreateNotice?: boolean;
  /** @DR-048: „Endstand“ im PDF-Dialog für Turnierleitung, Co-Admin und Helfer (writeMatchData). Vorgabe: nein. */
  canCreateFinal?: boolean;
}

export const ScheduleActionButtons = ({
  tournament,
  schedule,
  standings,
  variant = 'organizer',
  canCreateNotice,
  canCreateFinal,
}: ScheduleActionButtonsProps) => {
  const { t } = useTranslation('tournament');
  const navigate = useNavigate();
  const [showShareDialog, setShowShareDialog] = useState(false);
  const [showPDFDialog, setShowPDFDialog] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);

  // Die Höhe der schwebenden Leiste steht als CSS-Variable bereit (0, solange sie im Fluss steht); die Fußzeile und die Sprungtaste reservieren damit den Platz unten
  useEffect(() => {
    const leiste = barRef.current;
    if (variant !== 'organizer' || !leiste || typeof ResizeObserver === 'undefined') { return; }
    const wurzel = document.documentElement;
    // Die Höhe zählt nur, solange die Leiste schwebt (0 im Fluss). Kommt oder geht die Karte „Läuft / Nächstes Spiel“ (`body:has(...)`, @ZP-109),
    // wechselt die Leiste zwischen schwebender Spalte und Reihe im Fluss, ändert dabei ihre Größe und löst den ResizeObserver aus; `resize`
    // fängt das Drehen des Geräts und Fensterwechsel ab (Lage kann sich ändern, ohne dass die Leiste ihre Größe ändert).
    const aktualisiere = (): void => wurzel.style.setProperty('--schedule-action-bar-h', getComputedStyle(leiste).position === 'fixed' ? `${leiste.offsetHeight}px` : '0px');
    const beobachter = new ResizeObserver(aktualisiere);
    beobachter.observe(leiste);
    window.addEventListener('resize', aktualisiere);
    return () => {
      window.removeEventListener('resize', aktualisiere);
      beobachter.disconnect();
      wurzel.style.removeProperty('--schedule-action-bar-h');
    };
  }, [variant]);

  const containerStyle: CSSProperties = {
    display: 'flex',
    gap: cssVars.spacing.md,
    flexWrap: 'wrap',
  };

  // Öffentliche Seite: der Knopf steht im Fluss unter dem Spielplan, rechtsbündig mit Abstand – nie schwebend über einer Karte (@OB-021)
  const publicStyle: CSSProperties = { ...containerStyle, justifyContent: 'flex-end', marginTop: cssVars.spacing.lg };

  const isPublic = variant === 'public';
  // Über die alte Zuschauer-Adresse gibt es kein PDF (@BM-057); das PDF der Zuschauer-Seite kommt über `PublicPdfButton`
  const withPdf = variant === 'organizer';

  return (
    <>
      {/* Action Buttons */}
      <div
        ref={barRef}
        style={isPublic ? publicStyle : containerStyle}
        className="schedule-action-buttons"
      >
        <Button
          variant="secondary"
          size="md"
          icon={<Icons.Share />}
          onClick={() => setShowShareDialog(true)}
        >
          {t('scheduleActions.share')}
        </Button>

        {withPdf ? (
          <Button
            variant="secondary"
            size="md"
            icon={<Icons.Download />}
            onClick={() => setShowPDFDialog(true)}
            data-testid="schedule-action-pdf"
          >
            {t('pdfExport.open')}
          </Button>
        ) : null}
      </div>

      {/* Share Dialog */}
      <ShareDialog
        isOpen={showShareDialog}
        onClose={() => setShowShareDialog(false)}
        tournamentId={tournament.id}
        tournamentTitle={tournament.title}
        shareCode={tournament.shareCode}
        isPublic={tournament.isPublic}
      />

      {/* PDF-Dialog (Veranstalter); die Wege „Online teilen“ und „Sichtbarkeit ändern“ führen zu den Schaltern der Verwaltung */}
      {withPdf ? (
        <PDFExportDialog
          isOpen={showPDFDialog}
          onClose={() => setShowPDFDialog(false)}
          tournament={tournament}
          schedule={schedule}
          standings={standings}
          canCreateNotice={canCreateNotice}
          canCreateFinal={canCreateFinal}
          onOpenVisibility={() => {
            setShowPDFDialog(false);
            void navigate(`/tournament/${tournament.id}/admin/visibility`);
          }}
        />
      ) : null}

      {/* Verwaltung: mobil schwebende Leiste (die Karte reserviert den Platz, ScheduleTab); öffentlich im Fluss */}
      {isPublic ? null : (
        <style>{`
          ${mediaQueries.tabletDown} {
            .schedule-action-buttons {
              position: fixed !important;
              bottom: calc(${layoutHeights.bottomNav} + ${cssVars.spacing.lg} + env(safe-area-inset-bottom, 0px) + ${BALKEN_HOEHE}) !important;
              right: ${cssVars.spacing.lg} !important;
              flex-direction: column !important;
              z-index: 100 !important;
            }

            /* Steht oben im Spielplan die Karte „Läuft / Nächstes Spiel“ (@ZP-109) oder ist der Spielplan nicht im Bearbeiten-Modus (data-actions-in-flow, ScheduleTab),
               schwebt die Leiste nie über Karte, Werkzeugen und Liste: sie bleibt im Fluss (wie ab Tablet-Breite, @OB-074), bei jeder Fensterhöhe ohne Messen.
               Nur im Bearbeiten-Modus schwebt sie wie bisher. */
            body:has([data-no-float-cover], [data-actions-in-flow]) .schedule-action-buttons {
              position: static !important;
              flex-direction: row !important;
            }

            .schedule-action-buttons button {
              min-width: calc(${cssVars.touchTargets.primary} * 2);
              box-shadow: ${cssVars.shadows.lg};
            }
          }
        `}</style>
      )}
    </>
  );
};
