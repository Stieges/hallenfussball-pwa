/** „Sicherung wiederherstellen“: Dateiauswahl, Prüfung, Vorab-Sicherung, Speichern (@FU-091, @TE-016). */
import { useCallback, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars, iconSizeValues } from '../../../../../design-tokens';
import { Icons } from '../../../../../components/ui/Icons';
import { useMatchEntryGuard } from '../../../../../hooks/useMatchEntryGuard';
import { captureFeatureError } from '../../../../../lib/sentry';
import type { Tournament } from '../../../../../types/tournament';
import { HinweisSymbol } from '../../shared/HinweisSymbol';
import { keepResultsOnRestore } from '../restoreKeepingResults';
import { downloadPreRestoreBackup, readBackupTournament } from './restoreBackupFile';
import { backupStyles } from './backupStyles';

const styles = {
  dropZone: {
    padding: cssVars.spacing.xl,
    border: `2px dashed ${cssVars.colors.borderControl}`,
    borderRadius: cssVars.borderRadius.lg,
    textAlign: 'center',
    color: cssVars.colors.textMuted,
    cursor: 'pointer',
    transition: 'all 0.15s ease',
  } as CSSProperties,
  dropZoneActive: {
    borderColor: cssVars.colors.primary,
    background: cssVars.colors.primarySubtle,
  } as CSSProperties,
  hiddenInput: { display: 'none' } as CSSProperties,
} as const;

interface RestoreSectionProps {
  tournament: Tournament;
  /** Speichert das wiederhergestellte Turnier. */
  save: (restored: Tournament) => void | Promise<void>;
  onBusy: (busy: boolean) => void;
  onError: (message: string | null) => void;
  onSuccess: (message: string) => void;
}

export function RestoreSection({ tournament, save, onBusy, onError, onSuccess }: RestoreSectionProps): ReactElement {
  const { t } = useTranslation('admin');
  const { t: tTournament } = useTranslation('tournament');
  const entryGuard = useMatchEntryGuard(); // A-08f3e4 (@FU-091)
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleRestore = useCallback(
    async (file: File) => {
      try {
        onBusy(true);
        onError(null);
        // Erst prüfen: eine kaputte Datei löst weder Vorab-Sicherung noch Speichern aus.
        const data = readBackupTournament(await file.text());
        if (!data) {
          onError(t('exports.invalidBackupFormat'));
          return;
        }
        downloadPreRestoreBackup(tournament);

        // Apply restored data (keep the current tournament ID). A-08f3e4 (@FU-091): Ergebnisse von Spielen mit Einträgen
        // bleiben (F2: bei Konto-Turnieren alle), Hinweis mit Anzahl; Spielplan-/Turnierdaten wie bisher über das Speichern.
        const { restored, keptCount, serverLedCount } = keepResultsOnRestore(tournament, { ...data, id: tournament.id, updatedAt: new Date().toISOString() },
          await entryGuard.read(tournament), entryGuard.isGuest);
        await save(restored);
        if (keptCount > 0) { entryGuard.notify(tTournament('schedule.entriesGuard.restoreKept', { count: keptCount })); }
        if (serverLedCount > 0) { entryGuard.notify(tTournament('schedule.entriesGuard.restoreServerLed')); } // F-c
        onSuccess(t('exports.restoreSuccess'));
      } catch (error) {
        captureFeatureError(error instanceof Error ? error : new Error(String(error)), 'tournament', 'backupRestore');
        onError(t('exports.restoreError'));
      } finally {
        onBusy(false);
      }
    },
    [tournament, save, entryGuard, t, tTournament, onBusy, onError, onSuccess],
  );

  const handleFileSelect = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (file) {
        void handleRestore(file);
      }
      // Reset input
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    },
    [handleRestore],
  );

  const handleDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      setIsDragOver(false);
      const file = event.dataTransfer.files[0];
      if (file?.type === 'application/json') {
        void handleRestore(file);
      } else {
        onError(t('exports.selectJsonOnly'));
      }
    },
    [handleRestore, onError, t],
  );

  const openFileDialog = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  return (
    <div style={{ marginTop: cssVars.spacing.xl }}>
      <h4 style={backupStyles.label}>{t('exports.restoreBackup')}</h4>
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleFileSelect}
        style={styles.hiddenInput}
      />
      <div
        style={{
          ...styles.dropZone,
          ...(isDragOver ? styles.dropZoneActive : {}),
        }}
        onClick={openFileDialog}
        onDragOver={(event) => { event.preventDefault(); setIsDragOver(true); }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleDrop}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            openFileDialog();
          }
        }}
      >
        <p>{t('exports.selectJsonFile')}</p>
        <p style={{ fontSize: cssVars.fontSizes.labelSm }}>{t('exports.orDragDrop')}</p>
      </div>
      <div style={backupStyles.warning}>
        <HinweisSymbol><Icons.AlertTriangle size={iconSizeValues.sm} /></HinweisSymbol>
        <span>{t('exports.restoreWarning')}</span>
      </div>
    </div>
  );
}
