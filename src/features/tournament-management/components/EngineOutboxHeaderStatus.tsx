/**
 * EngineOutboxHeaderStatus (A-08f3e3, M-1): wartende und nicht übernommene Einträge im Kopf der
 * Turnierverwaltung -- auch im Spielplan. Datenquelle wie `AdminHeader.tsx` (useRejectedOutboxDialog +
 * RejectedOutboxDialog); bewusst OHNE den Realtime-Hinweis von SyncStatusIndicator (@FU-087). Im Live-Tab zeigt
 * das Cockpit denselben Status selbst. Szenarien: @FU-002 („1 Eintrag wartet“), @FU-004 (Ablehnung mit Details).
 * Seit @FU-126/@FU-157 zählen auch die wartenden Turnierdaten mit; abgelehnte Turnierdaten und Wartegründe stehen
 * in der Zeile unter dem Kopf (`TournamentSyncLine`).
 * Fixrunde 1: unter 400 px nur Symbol mit Zahl (Text als aria-label/Tooltip, Muster Offline-Marke @OB-021, I-4);
 * die Ablehnungsliste nennt Spiel und Teams (M-4).
 */
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useToast } from '../../../components/ui/Toast';
import { cssVars, iconSizeValues } from '../../../design-tokens';
import { Icons } from '../../../components/ui/Icons';
import type { Tournament } from '../../../types/tournament';
import { useCompactHeader } from '../../../hooks/useCompactHeader';
import { SyncRejectedHint } from '../../collaboration/components/SyncRejectedHint';
import { RejectedOutboxDialog } from '../../collaboration/outbox/RejectedOutboxDialog';
import { useRejectedOutboxDialog } from '../../collaboration/outbox/useRejectedOutboxDialog';
import { useOutboxMatchFor } from '../hooks/useOutboxMatchFor';
import { showsWaitLine, useTournamentDataSync } from '../hooks/useTournamentDataSync';

const wrapStyle: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: cssVars.spacing.xs, marginRight: cssVars.spacing.sm, flexShrink: 0 };

const waitingStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: cssVars.spacing.xs,
  fontSize: cssVars.fontSizes.sm,
  color: cssVars.colors.textPrimary,
  background: cssVars.colors.warningBannerBg,
  border: `1px solid ${cssVars.colors.warningBannerBorder}`,
  borderRadius: cssVars.borderRadius.sm,
  padding: `${cssVars.spacing.xs} ${cssVars.spacing.sm}`,
  whiteSpace: 'nowrap',
};

const rejectedStyle: CSSProperties = {
  ...waitingStyle,
  minHeight: cssVars.touchTargets.minimum,
  background: cssVars.colors.errorLight,
  border: `1px solid ${cssVars.colors.error}`,
  fontWeight: cssVars.fontWeights.semibold,
  cursor: 'pointer',
};

const compactStyle: CSSProperties = { minWidth: cssVars.touchTargets.minimum, minHeight: cssVars.touchTargets.minimum, paddingLeft: 0, paddingRight: 0 };

export function EngineOutboxHeaderStatus({ tournament }: { tournament: Tournament }) {
  const { t } = useTranslation('common');
  const { showError } = useToast();
  const kompakt = useCompactHeader();
  const outbox = useRejectedOutboxDialog(tournament.id, showError);
  const matchFor = useOutboxMatchFor(tournament);
  // Turnierdaten und Spielereignisse: ein Hinweis je Zustand. Steht die Zeile unter dem Kopf (`TournamentSyncLine`), entfällt die Marke.
  const data = useTournamentDataSync(tournament.id);
  const pendingCount = showsWaitLine(data) ? 0 : outbox.pendingCount + data.badgeCount;
  const rejectedCount = data.failed.length > 0 ? 0 : outbox.rejectedCount;
  const waitingText = t('syncStatus.waiting', { count: pendingCount });
  const rejectedText = t('outbox.rejected.countLabel', { count: rejectedCount });

  return (
    <span style={wrapStyle} data-testid="engine-outbox-status">
      {pendingCount > 0 && (
        <span role="status" data-testid="engine-outbox-waiting" aria-label={waitingText} title={waitingText} style={kompakt ? { ...waitingStyle, ...compactStyle } : waitingStyle}>
          {kompakt ? <><Icons.Upload size={iconSizeValues.xs} /><span aria-hidden="true">{pendingCount}</span></> : waitingText}
        </span>
      )}
      {rejectedCount > 0 && !kompakt && (
        <SyncRejectedHint count={rejectedCount} style={rejectedStyle} onShowRejected={outbox.show} />
      )}
      {rejectedCount > 0 && kompakt && (
        <button type="button" data-testid="sync-status-rejected" data-rejected={rejectedCount} aria-label={rejectedText} title={rejectedText} style={{ ...rejectedStyle, ...compactStyle }} onClick={outbox.show}>
          <Icons.AlertTriangle size={iconSizeValues.xs} /><span aria-hidden="true">{rejectedCount}</span>
        </button>
      )}
      <RejectedOutboxDialog isOpen={outbox.isOpen} onClose={outbox.close} entries={outbox.entries} onDismiss={outbox.handleDismiss} matchFor={matchFor} />
    </span>
  );
}
