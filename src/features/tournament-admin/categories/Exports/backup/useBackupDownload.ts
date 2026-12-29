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
import { BackupError, collectBackup, type BackupErrorKind } from './collectBackup';
import { backupFileName, downloadJson } from './backupFile';

export type BackupNotice =
  /** Keine Datei: die Turnierleitung kann es noch einmal versuchen oder den Stand vom Gerät sichern (@TE-013, @TE-019). */
  | { kind: BackupErrorKind }
  /** Gespeichert, mit Vermerken, die stehen bleiben (@TE-003, @TE-017, @TE-018). */
  | { kind: 'saved'; device: boolean; lines: string[]; somethingMissing: boolean };

export interface BackupFeedback {
  /** Vorhandenes Fehler- bzw. Erfolgsfeld der Exporte. */
  onError: (message: string | null) => void;
  onSuccess: (message: string) => void;
}

/** Frisches Turnier; der stille Rückfall auf die lokale Kopie zählt als „nicht erreichbar“ (@TE-013). */
async function loadFresh(repository: ITournamentRepository | undefined, tournamentId: string): Promise<Tournament> {
  const outcome = { fellBack: false, failed: false };
  const fresh = await repository?.get(tournamentId, {
    fresh: true,
    onLocalFallback: () => { outcome.fellBack = true; },
    onServerOutcome: (result) => { outcome.failed = result !== 'ok'; },
  });
  if (outcome.fellBack || outcome.failed) {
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

  /** „… warten hier 2 Einträge (Spiel 8, Spiel 11)“ (@TE-017); `null` ohne Einträge anderer Konten. */
  const otherAccountLine = useCallback((file: BackupFile): string | null => {
    const waiting = new Map(file.matchEntries.map((match) => [match.matchId, match.entries.filter((entry) => entry.otherAccount).length]));
    const count = [...waiting.values()].reduce((sum, entries) => sum + entries, 0);
    if (count === 0) { return null; }
    const matches = file.tournament.matches
      .flatMap((match, index) => (waiting.get(match.id) ? [match.matchNumber ?? index + 1] : []))
      .sort((a, b) => a - b)
      .map((number) => t('exports.backupMatchLabel', { number }))
      .join(', ');
    return t('exports.backupOtherAccount', { count, matches });
  }, [t]);

  const run = useCallback(async (fromDevice: boolean): Promise<void> => {
    setBusy(true);
    setNotice(null);
    onError(null);
    try {
      if (!context) {
        throw new Error('Kein Engine-Kontext verfügbar.');
      }
      const { file, changePending } = await collectBackup(tournament, {
        context,
        client: isSupabaseConfigured ? supabase : null,
        online: typeof navigator === 'undefined' || navigator.onLine,
        fromDevice,
        loadFreshTournament: () => loadFresh(repository, tournament.id),
      });
      const device = file.source === 'device' ? deviceNotice(file) : null;
      const foreign = otherAccountLine(file);
      const lines = [...(device?.lines ?? []), ...(changePending ? [t('exports.backupChangePending')] : []), ...(foreign ? [foreign] : [])];
      // @TE-003, @TE-011: in der Datei steht derselbe Vermerk, den die Turnierleitung liest; was nie enthalten ist, immer.
      const hints = [...(device ? [t('exports.backupDeviceTitle')] : []), ...lines, t('exports.backupNotIncluded')];
      downloadJson(backupFileName(tournament.title, new Date(file.exportedAt)), { ...file, hints });
      if (lines.length > 0) {
        const somethingMissing = (device?.somethingMissing ?? false) || changePending || foreign !== null;
        setNotice({ kind: 'saved', device: device !== null, lines, somethingMissing });
      }
      if (!device) {
        onSuccess(t('exports.backupSuccess'));
      }
    } catch (error) {
      if (!(error instanceof BackupError && error.kind === 'unreachable')) {
        captureFeatureError(error instanceof Error ? error : new Error(String(error)), 'tournament', 'backupDownload');
      }
      if (error instanceof BackupError) {
        setNotice({ kind: error.kind });
      } else {
        onError(t('exports.backupError'));
      }
    } finally {
      setBusy(false);
    }
  }, [context, repository, tournament, deviceNotice, otherAccountLine, onError, onSuccess, t]);

  return { busy, notice, run };
}
