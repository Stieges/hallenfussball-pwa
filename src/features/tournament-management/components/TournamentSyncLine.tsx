/**
 * Zeile unter dem Kopf der Turnierverwaltung (@FU-126, @FU-004, @FU-158, @FU-109), in jedem Reiter außer „Live“:
 * „Nicht übernommen“ mit Grund und Liste (Turnierdaten und Spieleinträge in EINEM Hinweis), der Grund, warum Einträge
 * festhängen, und nach „Verwerfen“ das Warten auf den Stand des Servers. Ohne Problem rendert sie nichts.
 * Sie steht im normalen Fluss: der Inhalt rückt nach unten, nichts wird verdeckt.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars, iconSizeValues } from '../../../design-tokens';
import { Icons } from '../../../components/ui/Icons';
import { useToast } from '../../../components/ui/Toast';
import type { Tournament } from '../../../types/tournament';
import { AwaitingServerCopyLine } from '../../collaboration/components/AwaitingServerCopyLine';
import { SyncFailedList } from '../../collaboration/components/SyncFailedList';
import { syncFailedReasonKey } from '../../collaboration/components/syncFailedReason';
import { WAITING_KEY_BY_REASON } from '../../collaboration/components/syncStatusDisplay';
import { RejectedOutboxDialog } from '../../collaboration/outbox/RejectedOutboxDialog';
import { useRejectedOutboxDialog } from '../../collaboration/outbox/useRejectedOutboxDialog';
import { useOutboxMatchFor } from '../hooks/useOutboxMatchFor';
import { showsWaitLine, useTournamentDataSync, type TournamentDataSync } from '../hooks/useTournamentDataSync';

const lineStyle = (tone: 'error' | 'warning'): CSSProperties => ({
  position: 'relative',
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: cssVars.spacing.sm,
  padding: `${cssVars.spacing.sm} ${cssVars.spacing.lg}`,
  background: tone === 'error' ? cssVars.colors.errorLight : cssVars.colors.warningBannerBg,
  borderBottom: `${cssVars.borderWidth.thin} solid ${tone === 'error' ? cssVars.colors.error : cssVars.colors.warningBannerBorder}`,
  color: cssVars.colors.textPrimary,
  fontSize: cssVars.fontSizes.bodySm,
});
const iconStyle = (tone: 'error' | 'warning'): CSSProperties => ({
  display: 'flex', flexShrink: 0, color: tone === 'error' ? cssVars.colors.error : cssVars.colors.warning,
});
// Text und Taste in einer Zeile; passt die Taste nicht daneben, rutscht sie rechtsbündig darunter
const textStyle: CSSProperties = { flex: '1 1 0', minWidth: '60%', overflowWrap: 'break-word', textWrap: 'pretty' };
const moreStyle: CSSProperties = { color: cssVars.colors.textSecondary };
// Bezug der Liste: sie schließt rechts mit der Taste ab, nicht mit dem Fensterrand
const anchorStyle: CSSProperties = { position: 'relative', display: 'flex', marginLeft: 'auto' };
const buttonStyle: CSSProperties = {
  minHeight: cssVars.touchTargets.minimum,
  minWidth: cssVars.touchTargets.minimum,
  padding: `${cssVars.spacing.xs} ${cssVars.spacing.md}`,
  background: 'transparent',
  border: `${cssVars.borderWidth.thin} solid ${cssVars.colors.borderControl}`,
  borderRadius: cssVars.borderRadius.md,
  color: cssVars.colors.textPrimary,
  fontSize: cssVars.fontSizes.bodySm,
  fontWeight: cssVars.fontWeights.semibold,
  cursor: 'pointer',
};

/** @FU-158: „Anmelden“ neben dem Hinweis, in derselben Lage wie „Ansehen“. Wohin es geht, entscheidet der Bildschirm (@FU-161). */
function LoginButton({ onLogin }: { onLogin: () => void }) {
  const { t } = useTranslation('common');
  return (
    <span style={anchorStyle}>
      <button type="button" style={buttonStyle} onClick={onLogin} data-testid="sync-status-login">
        {t('syncStatus.login')}
      </button>
    </span>
  );
}

export function TournamentSyncLine({ tournament, onLogin }: { tournament: Tournament; onLogin: () => void }) {
  const data = useTournamentDataSync(tournament.id);
  // Ohne Befund an den Turnierdaten nichts aufbauen (Spieleinträge allein bleiben die Marke im Kopf)
  if (data.failed.length === 0 && !showsWaitLine(data) && !data.awaitingCopy) { return null; }
  return <SyncLines tournament={tournament} data={data} onLogin={onLogin} />;
}

function SyncLines({ tournament, data, onLogin }: { tournament: Tournament; data: TournamentDataSync; onLogin: () => void }) {
  const { t } = useTranslation('common');
  const { showError } = useToast();
  const outbox = useRejectedOutboxDialog(tournament.id, showError);
  const matchFor = useOutboxMatchFor(tournament);
  const [listOpen, setListOpen] = useState(false);
  const lineRef = useRef<HTMLDivElement>(null);
  const hasData = data.failed.length > 0;

  useEffect(() => {
    if (!hasData) { setListOpen(false); }
  }, [hasData]);

  // Klick außerhalb schließt die Liste (wie `SyncStatusIndicator`); die Rückfrage liegt im Portal und zählt nicht als außen
  useEffect(() => {
    if (!listOpen) { return undefined; }
    const handler = (event: MouseEvent | TouchEvent) => {
      if (event.target instanceof Element && event.target.closest('.dialog-surface-scrim')) { return; }
      if (lineRef.current && !lineRef.current.contains(event.target as Node)) { setListOpen(false); }
    };
    document.addEventListener('mousedown', handler);
    document.addEventListener('touchstart', handler);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('touchstart', handler);
    };
  }, [listOpen]);

  const newest = data.failed.at(-1);
  const reasonKey = newest ? syncFailedReasonKey(newest) : null;
  // Die Gründe mit eigenem Satzanfang („Nicht übernommen – …“, „Klärung nötig: …“) stehen allein
  const reason = newest === undefined ? ''
    : reasonKey === null ? t('syncStatus.headerDisturbed')
    : reasonKey === 'syncStatus.conflictReason' ? t('syncStatus.headerNotAccepted', { reason: t(reasonKey) })
    : t(reasonKey);
  const more = data.failed.length - 1 + outbox.rejectedCount;
  const countLabel = t('outbox.rejected.countLabel', { count: data.failed.length + outbox.rejectedCount });
  const waiting = showsWaitLine(data) && data.waitReason !== null;

  return (
    <>
      {newest !== undefined && (
        <div ref={lineRef} style={lineStyle('error')} role="status" data-testid="tournament-sync-line">
          <span aria-hidden="true" style={iconStyle('error')}><Icons.AlertTriangle size={iconSizeValues.sm} /></span>
          <span style={textStyle}>
            {reason}
            {more > 0 && <span style={moreStyle}>{` · ${t('syncStatus.headerMore', { count: more })}`}</span>}
          </span>
          <span style={anchorStyle}>
            <button
              type="button" style={buttonStyle} onClick={() => { setListOpen((open) => !open); }}
              data-testid="sync-status-rejected" data-rejected={data.failed.length + outbox.rejectedCount}
              aria-label={`${countLabel} – ${t('syncStatus.headerShow')}`} aria-expanded={listOpen}
            >
              {t('syncStatus.headerShow')}
            </button>
            {listOpen && (
              <SyncFailedList
                items={data.failed} onRetry={data.retry} onDiscard={data.discard} onClose={() => { setListOpen(false); }}
                footer={outbox.rejectedCount > 0 ? (
                  <button type="button" style={{ ...buttonStyle, width: '100%' }} data-testid="sync-failed-match-entries" onClick={() => { setListOpen(false); outbox.show(); }}>
                    {t('syncStatus.headerShowMatchEntries', { count: outbox.rejectedCount })}
                  </button>
                ) : undefined}
              />
            )}
          </span>
        </div>
      )}
      {waiting && (
        <div style={lineStyle('warning')} role="status" data-testid="tournament-sync-line">
          <span aria-hidden="true" style={iconStyle('warning')}>
            {data.waitReason === 'authExpired' ? <Icons.Lock size={iconSizeValues.sm} /> : <Icons.AlertTriangle size={iconSizeValues.sm} />}
          </span>
          <span style={textStyle}>
            {data.waitReason !== null && t(WAITING_KEY_BY_REASON[data.waitReason], { count: data.pending + outbox.pendingCount })}
          </span>
          {data.waitReason === 'authExpired' && <LoginButton onLogin={onLogin} />}
        </div>
      )}
      {data.awaitingCopy && <AwaitingServerCopyLine tournamentId={tournament.id} />}
      <RejectedOutboxDialog isOpen={outbox.isOpen} onClose={outbox.close} entries={outbox.entries} onDismiss={outbox.handleDismiss} matchFor={matchFor} />
    </>
  );
}
