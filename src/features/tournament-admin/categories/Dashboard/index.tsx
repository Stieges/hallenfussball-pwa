/**
 * DashboardCategory - Admin Center Dashboard
 *
 * Quick overview of tournament status, stats, and quick actions.
 *
 * @see docs/concepts/TOURNAMENT-ADMIN-CENTER-KONZEPT-v1.2.md Section 5.1
 */

import { useMemo, CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { cssVars, iconSizeValues } from '../../../../design-tokens';
import { CategoryPage, CollapsibleSection } from '../shared';
import { WasFehltNochEinstieg } from '../../../vorbereiten/ui/WasFehltNochEinstieg';
import type { Tournament, Match } from '../../../../types/tournament';
import { slotLabel } from '../../../../core/models/slotLabel';
import { effectiveFieldCount, effectiveGroupCount } from '../../../../core/view';
import { lifecycleOf } from '../../../../core/services/lifecycle';
import { FinishTournamentSection } from '../../../tournament-finish/components/FinishTournamentSection';
import { Versus } from '../../../../components/ui/atoms';
import { AdminCategoryIcon } from '../../components/AdminCategoryIcon';
import { Icons } from '../../../../components/ui/Icons';

// =============================================================================
// PROPS
// =============================================================================

interface DashboardCategoryProps {
  tournamentId: string;
  tournament: Tournament;
  onTournamentUpdate: (tournament: Tournament) => void;
  /** Turnier frisch aus der Cloud neu laden (nach dem Abschluss, R3-4). */
  onReload?: () => Promise<void> | void;
}

// =============================================================================
// STYLES
// =============================================================================

const styles = {
  statusBanner: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: cssVars.spacing.lg,
    borderRadius: cssVars.borderRadius.lg,
    marginBottom: cssVars.spacing.lg,
  } as CSSProperties,

  statusBannerLive: {
    background: cssVars.colors.successLight,
    border: `1px solid ${cssVars.colors.successHover}`,
  } as CSSProperties,

  statusBannerActive: {
    background: cssVars.colors.primarySubtle,
    border: `1px solid ${cssVars.colors.primaryBorder}`,
  } as CSSProperties,

  statusBannerDraft: {
    background: cssVars.colors.surfaceHover,
    border: `1px solid ${cssVars.colors.border}`,
  } as CSSProperties,

  statusBannerCompleted: {
    background: cssVars.colors.infoLight,
    border: `1px solid ${cssVars.colors.infoBorder}`,
  } as CSSProperties,

  statusInfo: {
    display: 'flex',
    alignItems: 'center',
    gap: cssVars.spacing.md,
  } as CSSProperties,

  statusDot: {
    width: 12,
    height: 12,
    borderRadius: '50%',
    animation: 'pulse 2s ease-in-out infinite',
  } as CSSProperties,

  statusText: {
    fontSize: cssVars.fontSizes.titleMd,
    fontWeight: cssVars.fontWeights.semibold,
  } as CSSProperties,

  statusSubtext: {
    fontSize: cssVars.fontSizes.bodySm,
    color: cssVars.colors.textSecondary,
    marginTop: 2,
  } as CSSProperties,

  statsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
    gap: cssVars.spacing.md,
    marginBottom: cssVars.spacing.lg,
  } as CSSProperties,

  statCard: {
    background: cssVars.colors.surface,
    border: `1px solid ${cssVars.colors.border}`,
    borderRadius: cssVars.borderRadius.lg,
    padding: cssVars.spacing.md,
    textAlign: 'center',
  } as CSSProperties,

  statLabel: {
    fontSize: cssVars.fontSizes.labelSm,
    color: cssVars.colors.textSecondary,
    marginBottom: cssVars.spacing.xs,
  } as CSSProperties,

  statValue: {
    fontSize: cssVars.fontSizes.headlineMd,
    fontWeight: cssVars.fontWeights.bold,
    color: cssVars.colors.textPrimary,
  } as CSSProperties,

  statSubvalue: {
    fontSize: cssVars.fontSizes.labelSm,
    color: cssVars.colors.textMuted,
    marginTop: 2,
  } as CSSProperties,

  progressBar: {
    height: 6,
    background: cssVars.colors.surfaceHover,
    borderRadius: cssVars.borderRadius.full,
    marginTop: cssVars.spacing.sm,
    overflow: 'hidden',
  } as CSSProperties,

  progressFill: {
    height: '100%',
    background: cssVars.colors.primary,
    borderRadius: cssVars.borderRadius.full,
    transition: 'width 0.3s ease',
  } as CSSProperties,

  quickActions: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
    gap: cssVars.spacing.sm,
  } as CSSProperties,

  actionButton: {
    display: 'flex',
    alignItems: 'center',
    gap: cssVars.spacing.sm,
    padding: cssVars.spacing.md,
    background: cssVars.colors.surface,
    border: `1px solid ${cssVars.colors.borderControl}`,
    borderRadius: cssVars.borderRadius.md,
    color: cssVars.colors.textPrimary,
    fontSize: cssVars.fontSizes.bodySm,
    fontWeight: cssVars.fontWeights.medium,
    cursor: 'pointer',
    transition: 'all 0.15s ease',
    textAlign: 'left',
  } as CSSProperties,

  actionIcon: {
    display: 'flex',
    flexShrink: 0,
  } as CSSProperties,

  nextMatchCard: {
    background: cssVars.colors.surface,
    border: `1px solid ${cssVars.colors.border}`,
    borderRadius: cssVars.borderRadius.lg,
    padding: cssVars.spacing.lg,
    marginBottom: cssVars.spacing.md,
  } as CSSProperties,

  nextMatchHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: cssVars.spacing.md,
  } as CSSProperties,

  nextMatchLabel: {
    fontSize: cssVars.fontSizes.labelSm,
    color: cssVars.colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
  } as CSSProperties,

  nextMatchTime: {
    fontSize: cssVars.fontSizes.bodySm,
    color: cssVars.colors.primary,
    fontWeight: cssVars.fontWeights.medium,
  } as CSSProperties,

  nextMatchTeams: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: cssVars.spacing.lg,
    fontSize: cssVars.fontSizes.titleMd,
    fontWeight: cssVars.fontWeights.semibold,
  } as CSSProperties,

  nextMatchVs: {
    color: cssVars.colors.textMuted,
    fontSize: cssVars.fontSizes.bodySm,
  } as CSSProperties,

  nextMatchField: {
    textAlign: 'center',
    marginTop: cssVars.spacing.sm,
    fontSize: cssVars.fontSizes.bodySm,
    color: cssVars.colors.textSecondary,
  } as CSSProperties,

  runningMatchesList: {
    display: 'flex',
    flexDirection: 'column',
    gap: cssVars.spacing.sm,
  } as CSSProperties,

  runningMatchItem: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: cssVars.spacing.md,
    background: cssVars.colors.successLight,
    border: `1px solid ${cssVars.colors.successHover}`,
    borderRadius: cssVars.borderRadius.md,
  } as CSSProperties,

  runningMatchTeams: {
    fontSize: cssVars.fontSizes.bodyMd,
    fontWeight: cssVars.fontWeights.medium,
  } as CSSProperties,

  runningMatchScore: {
    fontSize: cssVars.fontSizes.titleMd,
    fontWeight: cssVars.fontWeights.bold,
    color: cssVars.colors.success,
  } as CSSProperties,

  runningMatchField: {
    fontSize: cssVars.fontSizes.labelSm,
    color: cssVars.colors.textSecondary,
  } as CSSProperties,
} as const;

// =============================================================================
// HELPERS
// =============================================================================

/** Anzeigetext einer Spielseite (@TM-015): Team über die Team-ID, offene Seite über ihre Herkunft. */
function getSideName(tournament: Tournament, slot: Match['slotA']): string {
  return slotLabel(slot, { teams: tournament.teams, matches: tournament.matches, groups: tournament.groups });
}

function getFieldName(tournament: Tournament, fieldNumber: number): string {
  // Fields array uses string IDs like 'field-1', 'field-2'
  const fieldId = `field-${fieldNumber}`;
  const field = tournament.fields?.find(f => f.id === fieldId);
  return field?.customName ?? field?.defaultName ?? `Feld ${fieldNumber}`;
}

function formatTime(date: Date | undefined): string {
  if (!date) {return '';}
  try {
    return date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

// =============================================================================
// COMPONENT
// =============================================================================

export function DashboardCategory({
  tournamentId,
  tournament,
  onReload,
}: DashboardCategoryProps) {
  const { t, i18n } = useTranslation('admin');
  const navigate = useNavigate();
  // @OB-069: „Jeder gegen jeden“ ist immer eine Gruppe, auch wenn die Gruppenzahl aus dem Anlegen etwas anderes trägt
  const groupCount = effectiveGroupCount(tournament);

  // Calculate stats
  const stats = useMemo(() => {
    const totalMatches = tournament.matches.length;
    const completedMatches = tournament.matches.filter(
      (m) => m.matchStatus === 'finished'
    ).length;
    const runningMatches = tournament.matches.filter(
      (m) => m.matchStatus === 'running'
    );
    // Ohne gespeicherten Status gilt ein Spiel als geplant (`Match.matchStatus`, Standard „scheduled“)
    const scheduledMatches = tournament.matches.filter(
      (m) => (m.matchStatus ?? 'scheduled') === 'scheduled'
    );

    // @OB-069: Tore zählen nur aus beendeten Spielen (ein laufendes Spiel steht noch nicht fest)
    const totalGoals = tournament.matches
      .filter((m) => m.matchStatus === 'finished')
      .reduce((sum, m) => sum + (m.scoreA ?? 0) + (m.scoreB ?? 0), 0);

    // Find next scheduled match (sort by slot, then by scheduledTime)
    const sortedScheduled = scheduledMatches.sort((a, b) => {
      const aSlot = a.slot ?? 0;
      const bSlot = b.slot ?? 0;
      return aSlot - bSlot;
    });
    const nextMatch = sortedScheduled.length > 0 ? sortedScheduled[0] : null;

    // Calculate progress
    const progress = totalMatches > 0 ? (completedMatches / totalMatches) * 100 : 0;

    // Determine status
    // R3-1 (@LZ-006): „Abgeschlossen“ und „Läuft“ kommen aus dem gespeicherten Zustand, nie aus den Spielständen
    const lifecycle = lifecycleOf(tournament);
    const isCompleted = lifecycle === 'finished';
    // „Abgeschlossen“ geht vor „LIVE“ (@LZ-001): am Server abgeschlossen, auch wenn ein Spiel noch auf „läuft“ steht
    const isLive = runningMatches.length > 0 && !isCompleted;
    const isRunning = lifecycle === 'running';
    const allMatchesDone = completedMatches === totalMatches && totalMatches > 0;
    const isDraft = lifecycle === 'draft';

    return {
      totalMatches,
      completedMatches,
      runningMatches,
      scheduledMatches,
      totalGoals,
      nextMatch,
      progress,
      isLive,
      isCompleted,
      isRunning,
      allMatchesDone,
      isDraft,
    };
  }, [tournament]);

  // Get status banner style
  const getStatusBannerStyle = () => {
    if (stats.isCompleted) {return styles.statusBannerCompleted;}
    if (stats.isLive) {return styles.statusBannerLive;}
    if (stats.isDraft) {return styles.statusBannerDraft;}
    return styles.statusBannerActive;
  };

  // Get status text
  const getStatusText = () => {
    if (stats.isCompleted) {return t('dashboard.statusCompleted');}
    if (stats.isLive) {return t('dashboard.statusLive');}
    if (stats.isDraft) {return t('dashboard.statusDraft');}
    if (stats.isRunning) {return t('dashboard.statusRunning');}
    return t('dashboard.statusActive');
  };

  // Get status color
  const getStatusColor = () => {
    if (stats.isCompleted) {return cssVars.colors.info;}
    if (stats.isLive) {return cssVars.colors.success;}
    if (stats.isDraft) {return cssVars.colors.textMuted;}
    return cssVars.colors.primary;
  };

  return (
    <CategoryPage
      icon={<AdminCategoryIcon id="dashboard" />}
      title={t('dashboard.title')}
      description={t('dashboard.description')}
    >
      <WasFehltNochEinstieg tournamentId={tournament.id} />
      {/* Status Banner */}
      <div data-testid="admin-status-banner" style={{ ...styles.statusBanner, ...getStatusBannerStyle() }}>
        <div style={styles.statusInfo}>
          {stats.isLive && (
            <div
              style={{
                ...styles.statusDot,
                background: cssVars.colors.success,
              }}
            />
          )}
          <div>
            <div style={{ ...styles.statusText, color: getStatusColor() }}>
              {getStatusText()}
            </div>
            <div style={styles.statusSubtext}>
              {stats.isLive
                ? t('dashboard.gamesRunning', { count: stats.runningMatches.length })
                : stats.allMatchesDone
                  ? t('dashboard.allGamesFinished')
                  : t('dashboard.gamesPlayed', { completed: stats.completedMatches, total: stats.totalMatches })}
            </div>
          </div>
        </div>
      </div>

      {/* R3-4 (B-33): Turnier abschließen (Vorschlag, Knopf, Dialog) bzw. Zustand „abgeschlossen“ */}
      {onReload !== undefined && <FinishTournamentSection tournament={tournament} onReload={onReload} />}

      {/* Pulse animation for live status */}
      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }
      `}</style>

      {/* Stats Cards */}
      <div style={styles.statsGrid}>
        <div style={styles.statCard}>
          <div style={styles.statLabel}>{t('dashboard.progress')}</div>
          <div style={styles.statValue}>{Math.round(stats.progress)}%</div>
          <div style={styles.progressBar}>
            <div
              style={{
                ...styles.progressFill,
                width: `${stats.progress}%`,
              }}
            />
          </div>
        </div>

        <div style={styles.statCard}>
          <div style={styles.statLabel}>{t('dashboard.matches')}</div>
          <div style={styles.statValue}>
            {stats.completedMatches}/{stats.totalMatches}
          </div>
          <div style={styles.statSubvalue}>
            {t('dashboard.matchesPending', { count: stats.scheduledMatches.length })}
          </div>
        </div>

        <div style={styles.statCard}>
          <div style={styles.statLabel}>{t('dashboard.teams')}</div>
          <div style={styles.statValue}>{tournament.teams.length}</div>
          <div style={styles.statSubvalue}>
            {t('dashboard.groups', { count: groupCount })}
          </div>
        </div>

        <div style={styles.statCard}>
          <div style={styles.statLabel}>{t('dashboard.goals')}</div>
          <div style={styles.statValue}>{stats.totalGoals}</div>
          <div style={styles.statSubvalue}>
            {stats.completedMatches > 0
              ? t('dashboard.goalsPerMatch', { avg: (stats.totalGoals / stats.completedMatches).toLocaleString(i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) })
              : null}
          </div>
        </div>
      </div>

      {/* Running Matches */}
      {stats.runningMatches.length > 0 && (
        <CollapsibleSection title={t('dashboard.runningMatches', { count: stats.runningMatches.length })} defaultOpen>
          <div style={styles.runningMatchesList}>
            {stats.runningMatches.map((match: Match) => (
              <div key={match.id} style={styles.runningMatchItem}>
                <div>
                  <div style={styles.runningMatchTeams}>
                    {getSideName(tournament, match.slotA)} <Versus /> {getSideName(tournament, match.slotB)}
                  </div>
                  <div style={styles.runningMatchField}>
                    {getFieldName(tournament, match.field)}
                  </div>
                </div>
                <div style={styles.runningMatchScore}>
                  {match.scoreA ?? 0} : {match.scoreB ?? 0}
                </div>
              </div>
            ))}
          </div>
        </CollapsibleSection>
      )}

      {/* Next Match */}
      {stats.nextMatch && (
        <CollapsibleSection title={t('dashboard.nextMatch')} defaultOpen>
          <div style={styles.nextMatchCard}>
            <div style={styles.nextMatchHeader}>
              <span style={styles.nextMatchLabel}>{t('dashboard.upcoming')}</span>
              {stats.nextMatch.scheduledTime && (
                <span style={styles.nextMatchTime}>
                  {formatTime(stats.nextMatch.scheduledTime)}
                </span>
              )}
            </div>
            <div style={styles.nextMatchTeams}>
              <span>{getSideName(tournament, stats.nextMatch.slotA)}</span>
              <span style={styles.nextMatchVs}><Versus /></span>
              <span>{getSideName(tournament, stats.nextMatch.slotB)}</span>
            </div>
            <div style={styles.nextMatchField}>
              {getFieldName(tournament, stats.nextMatch.field)}
            </div>
          </div>
        </CollapsibleSection>
      )}

      {/* Quick Actions */}
      <CollapsibleSection title={t('dashboard.quickActions')} defaultOpen>
        <div style={styles.quickActions}>
          <button
            style={styles.actionButton}
            onClick={() => { void navigate(`/tournament/${tournamentId}`); }}
          >
            <span style={styles.actionIcon}><Icons.Calendar size={iconSizeValues.md} /></span>
            <span>{t('dashboard.openSchedule')}</span>
          </button>
          <button
            style={styles.actionButton}
            onClick={() => { void navigate(`/tournament/${tournamentId}/admin/visibility`); }}
          >
            <span style={styles.actionIcon}><Icons.Eye size={iconSizeValues.md} /></span>
            <span>{t('dashboard.visibility')}</span>
          </button>
          <button
            style={styles.actionButton}
            onClick={() => { void navigate(`/tournament/${tournamentId}/admin/exports`); }}
          >
            <span style={styles.actionIcon}><Icons.FileDown size={iconSizeValues.md} /></span>
            <span>{t('dashboard.export')}</span>
          </button>
          <button
            style={styles.actionButton}
            onClick={() => { void navigate(`/tournament/${tournamentId}/admin/activity-log`); }}
          >
            <span style={styles.actionIcon}><Icons.History size={iconSizeValues.md} /></span>
            <span>{t('dashboard.activityLog')}</span>
          </button>
        </div>
      </CollapsibleSection>

      {/* Tournament Info */}
      <CollapsibleSection title={t('dashboard.tournamentInfo')}>
        <div style={{ display: 'grid', gap: cssVars.spacing.sm }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: cssVars.colors.textSecondary }}>{t('dashboard.infoDate')}</span>
            <span>{tournament.startDate ?? tournament.date}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: cssVars.colors.textSecondary }}>{t('dashboard.infoStartTime')}</span>
            {/* eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- Empty time should use fallback */}
            <span>{tournament.startTime || tournament.timeSlot || '-'}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: cssVars.colors.textSecondary }}>{t('dashboard.infoLocation')}</span>
            <span>{tournament.location.name || '-'}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: cssVars.colors.textSecondary }}>{t('dashboard.infoFields')}</span>
            <span>{effectiveFieldCount(tournament)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: cssVars.colors.textSecondary }}>{t('dashboard.infoMode')}</span>
            <span>
              {tournament.groupSystem === 'roundRobin'
                ? t('dashboard.modeRoundRobin')
                : t('dashboard.modeGroupsFinals')}
            </span>
          </div>
        </div>
      </CollapsibleSection>
    </CategoryPage>
  );
}

export default DashboardCategory;
