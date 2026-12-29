/**
 * OfflineBanner - Visual feedback for offline/online status
 *
 * US-PWA-OFFLINE: Phase 2 - Offline-UX
 *
 * Features:
 * - Shows banner when offline
 * - Shows "Reconnected" message when coming back online
 * - Future: Shows pending sync count (Phase 3)
 */

import { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useVerbinden } from '../features/match-engine/useVerbinden';
import { cssVars, iconSizeValues } from '../design-tokens';
import { Icons } from './ui/Icons';
import { messeBalken } from './offlineBalken';
interface OfflineBannerProps {
  /** Optional: Number of pending changes waiting to sync (Phase 3) */
  pendingSyncCount?: number;
}

export const OfflineBanner: React.FC<OfflineBannerProps> = ({
  pendingSyncCount = 0,
}) => {
  const { isOnline, wasOffline } = useOnlineStatus();
  // A-06h (Brief A9): Verbinden stoesst zusaetzlich die Uebertragung an (gemeinsamer Hook, auch im Cockpit-Kopf). Oben bei den
  // anderen Hooks, vor jedem fruehen return (Rules of Hooks).
  const verbinden = useVerbinden();
  const { t } = useTranslation('common');

  // Don't render if online and not recently reconnected and no pending syncs
  if (isOnline && !wasOffline && pendingSyncCount === 0) {
    return null;
  }

  const getBackgroundColor = (): string => {
    if (isOnline && wasOffline) {
      return cssVars.colors.success; // Green for reconnected
    } else if (isOnline && pendingSyncCount > 0) {
      return cssVars.colors.secondary; // Blue for syncing
    }
    return cssVars.colors.warning; // Orange for offline
  };

  const bannerStyle: CSSProperties = {
    position: 'fixed',
    bottom: 0,
    left: 0,
    right: 0,
    padding: `${cssVars.spacing.sm} ${cssVars.spacing.md}`,
    paddingBottom: `calc(${cssVars.spacing.sm} + env(safe-area-inset-bottom, 0px))`,
    textAlign: 'center',
    // @OB-018: unter jedem Dialog und Blatt (ab `navigation`); feste Leisten rücken über den Balken (offlineBalken.ts)
    zIndex: cssVars.zIndex.sticky,
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    gap: cssVars.spacing.sm,
    backgroundColor: getBackgroundColor(),
    color: cssVars.colors.onWarning,
    fontSize: cssVars.fontSizes.sm,
    fontWeight: cssVars.fontWeights.medium,
    boxShadow: cssVars.shadows.md,
    animation: 'slideUp 0.3s ease-out',
  };

  const badgeStyle: CSSProperties = {
    border: `${cssVars.borderWidth.thin} solid currentColor`,
    borderRadius: cssVars.borderRadius.full,
    padding: `0 ${cssVars.spacing.sm}`,
    fontSize: cssVars.fontSizes.xs,
  };

  const zeichenStyle: CSSProperties = { display: 'flex', flex: 'none' };

  // Offline state
  if (!isOnline) {
    return (
      <div ref={messeBalken} style={bannerStyle} role="status" aria-live="polite" data-testid="offline-banner">
        <span aria-hidden="true" style={zeichenStyle}><Icons.WifiOff size={iconSizeValues.sm} color="currentColor" /></span>
        <span>{t('offlineBanner.message')}</span>
        <button
          onClick={verbinden}
          data-testid="offline-banner-connect"
          style={{
            background: 'transparent',
            border: `${cssVars.borderWidth.thin} solid currentColor`,
            borderRadius: cssVars.borderRadius.sm,
            padding: `${cssVars.spacing.xs} ${cssVars.spacing.sm}`,
            color: 'inherit',
            fontSize: 'inherit',
            cursor: 'pointer',
            marginLeft: cssVars.spacing.sm,
            minHeight: cssVars.touchTargets.minimum,
          }}
        >
          {t('actions.connect')}
        </button>
        {pendingSyncCount > 0 && (
          <span style={badgeStyle}>
            {t('offlineBanner.pending', { count: pendingSyncCount })}
          </span>
        )}
      </div>
    );
  }

  // Just reconnected
  if (wasOffline) {
    return (
      <div ref={messeBalken} style={bannerStyle} role="status" aria-live="polite" data-testid="offline-banner">
        <span aria-hidden="true" style={zeichenStyle}><Icons.Check size={iconSizeValues.sm} color="currentColor" /></span>
        <span>{t('offlineBanner.reconnected')}</span>
        {pendingSyncCount > 0 && (
          <span style={badgeStyle}>
            {t('offlineBanner.syncing', { count: pendingSyncCount })}
          </span>
        )}
      </div>
    );
  }

  // Online with pending syncs (Phase 3)
  if (pendingSyncCount > 0) {
    return (
      <div ref={messeBalken} style={bannerStyle} role="status" aria-live="polite" data-testid="offline-banner">
        <span aria-hidden="true" style={zeichenStyle}><Icons.Refresh size={iconSizeValues.sm} color="currentColor" /></span>
        <span>
          {t('offlineBanner.syncing', { count: pendingSyncCount })}
        </span>
      </div>
    );
  }

  return null;
};
