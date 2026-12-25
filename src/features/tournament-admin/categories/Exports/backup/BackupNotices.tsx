/** Hinweise unter der Sicherungs-Taste: „Stand vom Gerät“ (@TE-003, @TE-011, @TE-012) und Server ohne Antwort (@TE-013). */
import type { CSSProperties, ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars, iconSizeValues } from '../../../../../design-tokens';
import { Icons } from '../../../../../components/ui/Icons';
import { ArbeitsTaste } from '../../../../../components/ui/molecules/ArbeitsTaste';
import { HinweisMitTaste } from '../../../../../components/ui/molecules/HinweisMitTaste';
import { InlineNotice } from '../../../../../components/ui/molecules/InlineNotice';
import type { BackupNotice } from './useBackupDownload';

const wrap: CSSProperties = { marginTop: cssVars.spacing.md };

export function BackupNotices({ notice, busy, onFromDevice }: { notice: BackupNotice | null; busy: boolean; onFromDevice: () => void }): ReactElement | null {
  const { t } = useTranslation('admin');
  if (!notice) {
    return null;
  }
  return (
    <div style={wrap}>
      {notice.kind === 'unreachable' ? (
        <HinweisMitTaste
          data-testid="backup-unreachable"
          ton="fehler"
          symbol={<Icons.AlertTriangle size={iconSizeValues.sm} />}
          titel={t('exports.backupUnreachable')}
          zusatz={t('exports.backupNoFile')}
          taste={(
            <ArbeitsTaste imHinweis laeuft={busy} onClick={onFromDevice} data-testid="backup-from-device">
              {t('exports.backupFromDevice')}
            </ArbeitsTaste>
          )}
        />
      ) : (
        <InlineNotice data-testid="backup-device-notice" tone={notice.somethingMissing ? 'warn' : 'info'}>
          <strong>{t('exports.backupDeviceTitle')}</strong>
          {notice.lines.map((line) => <span key={line}>{line}</span>)}
        </InlineNotice>
      )}
    </div>
  );
}
