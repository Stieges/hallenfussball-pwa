/**
 * Rückfrage „Konflikte gefunden“ beim Speichern (@ZP-102, @ZP-105): Tasten aus dem Dialog-Baustein `DialogActions`
 * (@OB-061, @ZP-118) – nebeneinander oder in voller Breite, „Trotzdem speichern“ als Haupttaste zuletzt.
 * Bei kritischen Fehlern liegt der Fokus auf „Zurück“ und Enter löst nichts aus (@OB-014).
 */
import { useEffect, useRef, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars, dialogWidths, iconSizeValues } from '../../../design-tokens';
import { DialogSurface } from '../../../components/ui/molecules/DialogSurface';
import { DialogActions } from '../../../components/ui/molecules/DialogActions';
import { Icons } from '../../../components/ui/Icons';
import type { ScheduleConflict } from '../../schedule-editor/types';
import { ScheduleConflictContent } from './ScheduleConflictContent';

interface ScheduleConflictDialogProps {
  isOpen: boolean;
  critical: ScheduleConflict[];
  warnings: ScheduleConflict[];
  onBack: () => void;
  onSaveAnyway: () => void;
}

const TITLE_ID = 'schedule-conflict-title';

export const ScheduleConflictDialog = ({ isOpen, critical, warnings, onBack, onSaveAnyway }: ScheduleConflictDialogProps) => {
  const { t } = useTranslation('tournament');
  const backRef = useRef<HTMLButtonElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const danger = critical.length > 0;

  // Nur Warnungen: Fokus auf die Haupttaste, wie bei den übrigen Rückfragen
  useEffect(() => {
    if (!isOpen || danger) { return undefined; }
    const timer = setTimeout(() => saveRef.current?.focus(), 50);
    return () => clearTimeout(timer);
  }, [isOpen, danger]);

  if (!isOpen) { return null; }

  const accent = danger ? cssVars.colors.error : cssVars.colors.warning;
  const headerStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: cssVars.spacing.md,
    padding: `${cssVars.spacing.lg} ${cssVars.spacing.xl}`,
    borderBottom: `${cssVars.borderWidth.thin} solid ${cssVars.colors.border}`,
    backgroundColor: danger ? cssVars.colors.errorLight : cssVars.colors.warningLight,
  };

  return (
    <DialogSurface
      isOpen={isOpen}
      onClose={onBack}
      zIndex={cssVars.zIndex.critical}
      maxWidth={dialogWidths.md}
      accent={accent}
      labelledBy={TITLE_ID}
      testId="schedule-conflict-dialog"
      initialFocusRef={danger ? backRef : undefined}
      suppressEnter={danger}
      header={
        <div style={headerStyle} className="dialog-surface-edge">
          <span style={{ display: 'flex', flexShrink: 0, color: accent }} aria-hidden="true">
            <Icons.AlertTriangle size={iconSizeValues.lg} />
          </span>
          <h2 id={TITLE_ID} style={{ fontSize: cssVars.fontSizes.lg, fontWeight: cssVars.fontWeights.bold, color: cssVars.colors.textPrimary, margin: 0 }}>
            {t('schedule.conflicts.title')}
          </h2>
        </div>
      }
      footer={
        <DialogActions
          secondary={[{ label: t('schedule.conflicts.backToEdit'), onClick: onBack, buttonRef: backRef, 'data-testid': 'confirm-dialog-cancel' }]}
          primary={{ label: t('schedule.conflicts.saveAnyway'), onClick: onSaveAnyway, buttonRef: saveRef, 'data-testid': 'confirm-dialog-confirm' }}
          primaryVariant={danger ? 'danger' : 'warning'}
          data-testid="schedule-conflict-actions"
        />
      }
    >
      <div className="dialog-surface-edge" style={{ padding: `${cssVars.spacing.lg} ${cssVars.spacing.xl} ${cssVars.spacing.md}`, color: cssVars.colors.textPrimary }}>
        <ScheduleConflictContent criticalConflicts={critical} warningConflicts={warnings} />
      </div>
    </DialogSurface>
  );
};
