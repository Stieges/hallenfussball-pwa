/** Auslösen der Sicherung: ein frischer Lauf je Klick (`collectBackup`), Datei speichern, Hinweise für die Oberfläche. */
import { useCallback, useContext, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ITournamentRepository } from '../../../../../core/repositories/ITournamentRepository';
import { RepositoryContext } from '../../../../../core/contexts/RepositoryContext';
import { isSupabaseConfigured, supabase } from '../../../../../lib/supabase';
import { captureFeatureError } from '../../../../../lib/sentry';
import { useMatchEngineContextOptional } from '../../../../match-engine/useMatchEngineContext';
import type { Tournament } from '../../../../../types/tournament';
import type { BackupFile } from './buildBackup';
import { BackupError, collectBackup } from './collectBackup';
import { backupFileName, downloadJson } from './backupFile';

export type BackupNotice =
  | { kind: 'unreachable' }
  | { kind: 'device'; lines: string[]; somethingMissing: boolean };

export interface BackupFeedback {
  /** Vorhandenes Fehler- bzw. Erfolgsfeld der Exporte. */
  onError: (message: string | null) => void;
  onSuccess: (message: string) => void;
}

/** Frisches Turnier; der stille Rückfall auf die lokale Kopie zählt als „nicht erreichbar“ (@TE-013). */
async function loadFresh(repository: ITournamentRepository | undefined, tournamentId: string): Promise<Tournament> {
  const outcome = { fellBack: false, timedOut: false };
  const fresh = await repository?.get(tournamentId, {
    fresh: true,
    onLocalFallback: () => { outcome.fellBack = true; },
    onServerOutcome: (result) => { outcome.timedOut = result === 'abgelaufen'; },
  });
  if (outcome.fellBack || outcome.timedOut) {
    throw new BackupError('unreachable', 'Turnier nicht frisch geladen');
  }
  if (!fresh) {
    throw new BackupError('incomplete', 'Turnier nicht lesbar');
  }
  return fresh;
}

export function useBackupDownload(tournament: Tournament, { onError, onSuccess }: BackupFeedback) {
  const { t } = useTranslation('admin');
  const context = useMatchEngineContextOptional();
  // Ohne Provider (Prüfstand) gibt es kein frisches Turnier; mit Netz entsteht dann keine Datei.
  const repository = useContext(RepositoryContext)?.tournamentRepository;
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<BackupNotice | null>(null);

  const deviceNotice = useCallback((file: BackupFile): { lines: string[]; somethingMissing: boolean } => {
    const missing = file.matchEntries.filter((match) => match.missingOnDevice).length;
    const noStandings = file.tournament.lifecycleStatus === 'finished';
    const lines = [t('exports.backupDeviceText')];
    if (noStandings) { lines.push(t('exports.backupDeviceNoStandings')); }
    if (missing > 0) { lines.push(t('exports.backupDeviceMissing', { count: missing })); }
    return { lines, somethingMissing: noStandings || missing > 0 };
  }, [t]);

  const run = useCallback(async (fromDevice: boolean): Promise<void> => {
    setBusy(true);
    setNotice(null);
    onError(null);
    try {
      if (!context) {
        throw new Error('Kein Engine-Kontext verfügbar.');
      }
      let file = await collectBackup(tournament, {
        context,
        client: isSupabaseConfigured ? supabase : null,
        online: typeof navigator === 'undefined' || navigator.onLine,
        fromDevice,
        loadFreshTournament: () => loadFresh(repository, tournament.id),
      });
      const device = file.source === 'device' ? deviceNotice(file) : null;
      // @TE-003, @TE-011: in der Datei steht derselbe Vermerk, den die Turnierleitung liest; was nie enthalten ist, immer.
      const hints = device ? [t('exports.backupDeviceTitle'), ...device.lines] : [];
      file = { ...file, hints: [...hints, t('exports.backupNotIncluded')] };
      downloadJson(backupFileName(tournament.title, new Date(file.exportedAt)), file);
      if (device) {
        setNotice({ kind: 'device', ...device });
      } else {
        onSuccess(t('exports.backupSuccess'));
      }
    } catch (error) {
      if (error instanceof BackupError && error.kind === 'unreachable') {
        setNotice({ kind: 'unreachable' });
        return;
      }
      captureFeatureError(error instanceof Error ? error : new Error(String(error)), 'tournament', 'backupDownload');
      if (error instanceof BackupError) {
        onError(t(error.kind === 'stale' ? 'exports.backupStale' : 'exports.backupIncomplete'));
      } else {
        onError(t('exports.backupError'));
      }
    } finally {
      setBusy(false);
    }
  }, [context, repository, tournament, deviceNotice, onError, onSuccess, t]);

  return { busy, notice, run };
}
