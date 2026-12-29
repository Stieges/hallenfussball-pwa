/**
 * StorageWarningBanner - Shows warning when localStorage is full
 *
 * BUG-CRIT-003 FIX: Provides UI feedback for storage quota issues
 * Listens for 'storage-quota-warning' custom events
 */

import { useState, useEffect, CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars } from '../design-tokens'
import { checkStorageHealth } from '../utils/storageCleanup';

interface StorageWarningBannerProps {
  /** Im Fluss statt fest am oberen Rand (Cockpit-Rahmen, @SL-140: verdeckt weder Kopf noch Leiste, die Meldung geht nicht verloren). */
  imFluss?: boolean;
}

export const StorageWarningBanner: React.FC<StorageWarningBannerProps> = ({ imFluss = false }) => {
  const { t } = useTranslation('common');
  // Initialize warning from health check (runs once on mount)
  const [warning, setWarning] = useState<string | null>(() => {
    const health = checkStorageHealth();
    return (!health.isHealthy && health.message) ? health.message : null;
  });
  const [isDismissed, setIsDismissed] = useState(false);

  // Listen for quota warnings (event-based updates are allowed in useEffect)
  useEffect(() => {
    const handleQuotaWarning = (event: Event) => {
      const customEvent = event as CustomEvent<{ message: string; timestamp: number }>;
      setWarning(customEvent.detail.message);
      setIsDismissed(false);
    };

    window.addEventListener('storage-quota-warning', handleQuotaWarning);

    return () => {
      window.removeEventListener('storage-quota-warning', handleQuotaWarning);
    };
  }, []);

  if (!warning || isDismissed) {
    return null;
  }

  const festerStil: CSSProperties = {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    padding: `${cssVars.spacing.md} ${cssVars.spacing.lg}`,
    background: cssVars.colors.error,
    color: cssVars.colors.onError,
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: cssVars.spacing.md,
    // @OB-018: unter Dialogen und Blättern, sonst läge die Meldung auf deren Kopf und Schließen-Taste
    zIndex: cssVars.zIndex.navigation,
    fontSize: cssVars.fontSizes.sm,
    boxShadow: cssVars.shadows.md,
  };

  // Im Rahmen: im Fluss statt fest, ohne Schatten
  const bannerStyle: CSSProperties = imFluss ? { ...festerStil, position: 'static', flex: 'none', boxShadow: 'none' } : festerStil;

  const iconStyle: CSSProperties = {
    fontSize: cssVars.fontSizes.xl,
    flexShrink: 0,
  };

  const messageStyle: CSSProperties = {
    flex: 1,
  };

  const buttonStyle: CSSProperties = {
    background: 'rgba(255,255,255,0.2)',
    border: `${cssVars.borderWidth.thin} solid currentColor`,
    color: cssVars.colors.onError,
    padding: `${cssVars.spacing.xs} ${cssVars.spacing.md}`,
    borderRadius: cssVars.borderRadius.sm,
    cursor: 'pointer',
    fontSize: cssVars.fontSizes.sm,
    fontWeight: cssVars.fontWeights.medium,
    transition: 'background 0.2s',
    flexShrink: 0,
  };

  return (
    <div style={bannerStyle} role="alert">
      <span style={iconStyle}>!</span>
      <span style={messageStyle}>{warning}</span>
      <button
        onClick={() => setIsDismissed(true)}
        style={buttonStyle}
        onMouseOver={(e) => (e.currentTarget.style.background = 'rgba(255,255,255,0.3)')}
        onMouseOut={(e) => (e.currentTarget.style.background = 'rgba(255,255,255,0.2)')}
      >
        {t('actions.understood')}
      </button>
    </div>
  );
};
