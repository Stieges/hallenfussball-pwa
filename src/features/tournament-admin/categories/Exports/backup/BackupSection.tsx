/**
 * Bereich „Turnier sichern“: Sichern mit Datenschutz-Hinweis davor (@TE-009), Rückmeldungen der Seite, darunter das
 * Wiederherstellen (`children`). Das Recht fragt die Seite (`useCan`), nicht dieser Baustein.
 */
import { useState, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars, iconSizeValues } from '../../../../../design-tokens';
import { Icons } from '../../../../../components/ui/Icons';
import { ConfirmDialog } from '../../../../../components/ui/ConfirmDialog';
import type { Tournament } from '../../../../../types/tournament';
import { CollapsibleSection } from '../../shared';
import { HinweisSymbol } from '../../shared/HinweisSymbol';
import { BackupNotices } from './BackupNotices';
import { useBackupDownload, type BackupFeedback } from './useBackupDownload';
import { backupStyles } from './backupStyles';

interface BackupSectionProps extends BackupFeedback {
  tournament: Tournament;
  /** Sichern nur mit Turniereinstellungen, auch nach dem Abschluss (@TE-007, @TE-008). */
  canBackup: boolean;
  /** Ein anderer Lauf der Seite ist unterwegs. */
  exporting: boolean;
  success: string | null;
  error: string | null;
  children: ReactNode;
}

export function BackupSection({ tournament, canBackup, exporting, success, error, onError, onSuccess, children }: BackupSectionProps): ReactElement {
  const { t } = useTranslation('admin');
  const backup = useBackupDownload(tournament, { onError, onSuccess });
  const [asking, setAsking] = useState(false);
  const paragraph: CSSProperties = { color: cssVars.colors.textSecondary, marginBottom: cssVars.spacing.md };

  return (
    <CollapsibleSection title={t('exports.backupTitle')} defaultOpen>
      {canBackup && (
        <>
          <p style={paragraph}>{t('exports.backupDescription')}</p>
          <p style={paragraph}>{t('exports.backupNotIncluded')}</p>
          <button
            type="button"
            data-testid="backup-download"
            style={{
              ...backupStyles.button,
              minHeight: cssVars.touchTargets.minimum,
              ...(exporting || backup.busy ? backupStyles.buttonDisabled : {}),
            }}
            onClick={() => setAsking(true)}
            disabled={exporting || backup.busy}
          >
            {backup.busy ? t('exports.exporting') : <><Icons.Download size={iconSizeValues.sm} />{t('exports.downloadBackup')}</>}
          </button>
          <ConfirmDialog
            isOpen={asking}
            variant="info"
            title={t('exports.backupConfirmTitle')}
            message={t('exports.backupConfirmText')}
            confirmText={t('exports.backupConfirmSave')}
            onCancel={() => setAsking(false)}
            onConfirm={() => { setAsking(false); void backup.run(false); }}
          />
          <BackupNotices notice={backup.notice} busy={backup.busy} onFromDevice={() => void backup.run(true)} />
        </>
      )}

      {success && (
        <div style={backupStyles.success}>
          <HinweisSymbol><Icons.CheckCircle size={iconSizeValues.sm} /></HinweisSymbol>
          <span>{success}</span>
        </div>
      )}

      {error && (
        <div style={backupStyles.warning}>
          <HinweisSymbol><Icons.CircleX size={iconSizeValues.sm} /></HinweisSymbol>
          <span>{error}</span>
        </div>
      )}

      {children}
    </CollapsibleSection>
  );
}
