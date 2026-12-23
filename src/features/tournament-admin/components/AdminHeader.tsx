/**
 * AdminHeader - Admin Center Header Component
 *
 * Header with back navigation, title, and optional search.
 * Used for both desktop (with sidebar) and mobile spoke views.
 *
 * @see docs/concepts/TOURNAMENT-ADMIN-CENTER-KONZEPT-v1.2.md Section 2.3
 */

import { useState, CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars, iconSizeValues } from '../../../design-tokens';
import { Icons } from '../../../components/ui/Icons';
import type { AdminHeaderProps } from '../types/admin.types';
import { ADMIN_LAYOUT } from '../constants/admin.constants';
import { AwaitingServerCopyLine, SyncStatusIndicator } from '../../collaboration';
import { useRejectedOutboxDialog } from '../../collaboration/outbox/useRejectedOutboxDialog';
import { RejectedOutboxDialog } from '../../collaboration/outbox/RejectedOutboxDialog';
import { useToast } from '../../../components/ui/Toast/ToastContext';
import { HallStatusZeile } from '../../hallenton/ui/HallStatusZeile';

// =============================================================================
// STYLES
// =============================================================================

const styles = {
  header: {
    display: 'flex',
    alignItems: 'center',
    gap: cssVars.spacing.md,
    height: ADMIN_LAYOUT.headerHeight,
    padding: `0 ${cssVars.spacing.lg}`,
    background: cssVars.colors.surface,
    borderBottom: `1px solid ${cssVars.colors.border}`,
    position: 'sticky',
    top: 0,
    zIndex: 20,
  } as CSSProperties,

  backButton: {
    display: 'flex',
    alignItems: 'center',
    gap: cssVars.spacing.xs,
    padding: `${cssVars.spacing.xs} ${cssVars.spacing.sm}`,
    background: 'transparent',
    border: 'none',
    borderRadius: cssVars.borderRadius.md,
    color: cssVars.colors.textSecondary,
    fontSize: cssVars.fontSizes.bodySm,
    cursor: 'pointer',
    transition: 'all 0.15s ease',
    whiteSpace: 'nowrap',
  } as CSSProperties,

  backButtonMobile: {
    width: ADMIN_LAYOUT.itemHeight, // @OB-022: mindestens 44 × 44
    height: ADMIN_LAYOUT.itemHeight,
    padding: 0,
    justifyContent: 'center',
  } as CSSProperties,

  title: {
    flex: 1,
    fontSize: cssVars.fontSizes.titleMd,
    fontWeight: cssVars.fontWeights.semibold,
    color: cssVars.colors.textPrimary,
    textAlign: 'center',
  } as CSSProperties,

  titleDesktop: {
    textAlign: 'left',
  } as CSSProperties,

  searchContainer: {
    display: 'flex',
    alignItems: 'center',
    gap: cssVars.spacing.sm,
  } as CSSProperties,

  searchButton: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: ADMIN_LAYOUT.itemHeight,
    height: ADMIN_LAYOUT.itemHeight,
    background: 'transparent',
    border: 'none',
    borderRadius: cssVars.borderRadius.md,
    color: cssVars.colors.textSecondary,
    cursor: 'pointer',
    transition: 'all 0.15s ease',
  } as CSSProperties,

  searchInput: {
    width: 200,
    padding: `${cssVars.spacing.xs} ${cssVars.spacing.sm}`,
    background: cssVars.colors.inputBg,
    border: `1px solid ${cssVars.colors.borderControl}`,
    borderRadius: cssVars.borderRadius.md,
    color: cssVars.colors.textPrimary,
    fontSize: cssVars.fontSizes.bodySm,
    outline: 'none',
    transition: 'all 0.15s ease',
  } as CSSProperties,

  searchInputExpanded: {
    width: 280,
    borderColor: cssVars.colors.primary,
  } as CSSProperties,

  spacer: {
    width: ADMIN_LAYOUT.itemHeight, // so breit wie der Zurück-Pfeil, damit der Titel mittig bleibt
  } as CSSProperties,
} as const;

// =============================================================================
// COMPONENT
// =============================================================================

export function AdminHeader({
  title,
  showBackToHub = false,
  hideBackButton = false,
  onBackToHub,
  onBackToTournament,
  onSearch,
  tournamentId,
  showSyncStatus = false,
  ohneLautsprecherEintrag = false,
}: AdminHeaderProps) {
  const { t } = useTranslation('admin');
  const { showError: showToastError } = useToast();
  const [isSearchExpanded, setIsSearchExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  // W1 (Nachtrag C3a-2a): rejectedCount/reviewCount aus dem echten Sender statt der bisherigen
  // Default-Nullen -- "onShowRejected" oeffnet den Dialog mit der Liste, "Verstanden" nimmt einen
  // Eintrag ueber `dismiss` (store.dismissRejected + m7-Benachrichtigung) heraus. P8/Fixrunde 3:
  // gemeinsamer Hook statt doppeltem Code (s. LiveCockpit.tsx).
  const rejectedOutbox = useRejectedOutboxDialog(tournamentId, showToastError);

  const handleSearchToggle = () => {
    if (isSearchExpanded && searchQuery) {
      // Clear search when closing
      setSearchQuery('');
      onSearch?.('');
    }
    setIsSearchExpanded(!isSearchExpanded);
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    onSearch?.(value);
  };

  const handleBackClick = () => {
    if (showBackToHub && onBackToHub) {
      onBackToHub();
    } else {
      onBackToTournament();
    }
  };

  // Desktop layout: no back button (sidebar has it), title left-aligned, search on right
  // Mobile layout: back arrow, centered title, search icon

  return (
    <>
    <header style={styles.header}>
      {/* Back Button - hidden on desktop (sidebar has the back button) */}
      {!hideBackButton && (
        <button
          style={{
            ...styles.backButton,
            ...(showBackToHub ? styles.backButtonMobile : {}),
          }}
          onClick={handleBackClick}
          aria-label={showBackToHub ? t('header.backToHub') : undefined} // nur Symbol: braucht einen Namen (@OB-038)
          onMouseEnter={(e) => {
            e.currentTarget.style.background = cssVars.colors.surfaceHover;
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'transparent';
          }}
        >
          <Icons.ChevronLeft size={iconSizeValues.sm} />
          {!showBackToHub && <span>{t('header.backToTournament')}</span>}
        </button>
      )}

      {/* Title */}
      <div
        style={{
          ...styles.title,
          ...(hideBackButton || !showBackToHub ? styles.titleDesktop : {}),
        }}
      >
        {showBackToHub ? title : t('header.title')}
      </div>

      {/* Sync Status */}
      {showSyncStatus && (
        <SyncStatusIndicator
          tournamentId={tournamentId}
          compact
          rejectedCount={rejectedOutbox.rejectedCount}
          reviewCount={rejectedOutbox.reviewCount}
          onShowRejected={rejectedOutbox.show}
          enginePendingCount={rejectedOutbox.pendingCount}
        />
      )}
      {showSyncStatus && (
        <RejectedOutboxDialog
          isOpen={rejectedOutbox.isOpen}
          onClose={rejectedOutbox.close}
          entries={rejectedOutbox.entries}
          onDismiss={rejectedOutbox.handleDismiss}
        />
      )}

      {/* Search */}
      {onSearch && (
        <div style={styles.searchContainer}>
          {isSearchExpanded && (
            <input
              type="text"
              placeholder={t('header.searchPlaceholder')}
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              style={{
                ...styles.searchInput,
                ...(searchQuery ? styles.searchInputExpanded : {}),
              }}
              autoFocus
              onBlur={() => {
                if (!searchQuery) {
                  setIsSearchExpanded(false);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setSearchQuery('');
                  onSearch('');
                  setIsSearchExpanded(false);
                }
              }}
            />
          )}
          <button
            style={styles.searchButton}
            onClick={handleSearchToggle}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = cssVars.colors.surfaceHover;
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'transparent';
            }}
            aria-label={isSearchExpanded ? t('header.closeSearch') : t('header.search')}
          >
            {isSearchExpanded ? <Icons.X size={iconSizeValues.sm} /> : <Icons.Search size={iconSizeValues.sm} />}
          </button>
        </div>
      )}

      {/* Spacer for mobile layout balance (when no search) */}
      {!onSearch && showBackToHub && <div style={styles.spacer} />}
    </header>
    {/* @FU-109: Statuszeile im normalen Fluss unter dem Kopf – der Inhalt rückt nach, nichts wird verdeckt (R1) */}
    {showSyncStatus && tournamentId && (
      <AwaitingServerCopyLine tournamentId={tournamentId} stickyTop={ADMIN_LAYOUT.headerHeight} zIndex={cssVars.zIndex.raised} />
    )}
    {/* H4-5 (@HT-045): Statuszeile des Hallentons unter dem Kopf, nur mit Recht manageScreens und nur mit Lautsprecher */}
    {tournamentId && <HallStatusZeile tournamentId={tournamentId} ohneLautsprecher={ohneLautsprecherEintrag} />}
    </>
  );
}

export default AdminHeader;
