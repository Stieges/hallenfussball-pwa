/**
 * Hinweise unter der Sicherungs-Taste: ohne Datei mit der Taste „Stand vom Gerät sichern“ (@TE-013, @TE-019), nach dem
 * Speichern die Vermerke, die auch in der Datei stehen (@TE-003, @TE-011, @TE-012, @TE-017, @TE-018).
 */
import type { CSSProperties, ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars, iconSizeValues } from '../../../../../design-tokens';
import { Icons } from '../../../../../components/ui/Icons';
import { ArbeitsTaste } from '../../../../../components/ui/molecules/ArbeitsTaste';
import { HinweisMitTaste } from '../../../../../components/ui/molecules/HinweisMitTaste';
import { InlineNotice } from '../../../../../components/ui/molecules/InlineNotice';
import type { BackupNotice } from './useBackupDownload';

const wrap: CSSProperties = { marginTop: cssVars.spacing.md };

const NO_FILE_TITLE = {
  unreachable: 'exports.backupUnreachable',
  incomplete: 'exports.backupIncomplete',
  stale: 'exports.backupStale',
} as const;

export function BackupNotices({ notice, busy, onFromDevice }: { notice: BackupNotice | null; busy: boolean; onFromDevice: () => void }): ReactElement | null {
  const { t } = useTranslation('admin');
  if (!notice) {
    return null;
  }
  return (
    <div style={wrap}>
      {notice.kind === 'saved' ? (
        <InlineNotice data-testid={notice.device ? 'backup-device-notice' : 'backup-hints-notice'} tone={notice.somethingMissing ? 'warn' : 'info'}>
          {notice.device && <strong>{t('exports.backupDeviceTitle')}</strong>}
          {notice.lines.map((line) => <span key={line}>{line}</span>)}
        </InlineNotice>
      ) : (
        <HinweisMitTaste
          data-testid={`backup-${notice.kind}`}
          ton="fehler"
          symbol={<Icons.AlertTriangle size={iconSizeValues.sm} />}
          titel={t(NO_FILE_TITLE[notice.kind])}
          zusatz={t(notice.kind === 'unreachable' ? 'exports.backupNoFile' : 'exports.backupNoFileRetry')}
          taste={(
            <ArbeitsTaste imHinweis laeuft={busy} onClick={onFromDevice} data-testid="backup-from-device">
              {t('exports.backupFromDevice')}
            </ArbeitsTaste>
          )}
        />
      )}
    </div>
  );
}
