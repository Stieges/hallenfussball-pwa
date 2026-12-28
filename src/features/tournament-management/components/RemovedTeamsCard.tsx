/**
 * Liste der entfernten Teams mit „Wiederherstellen“ im Reiter „Teams“ (aus TeamsTab herausgeteilt).
 */
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, TeamAvatar } from '../../../components/ui';
import { cssVars } from '../../../design-tokens';
import type { Team } from '../../../types/tournament';
import type { TeamMatchAnalysis } from '../../../utils/teamHelpers';
import { badgeStyle, teamNameStyle } from '../teamsTabCardStyles';

interface RemovedTeamsCardProps {
  teams: Team[];
  analyses: Record<string, TeamMatchAnalysis>;
  canRestructure: boolean;
  onRestore: (teamId: string) => void;
}

const removedTeamStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: cssVars.spacing.md,
  borderBottom: `1px solid ${cssVars.colors.border}`,
  gap: cssVars.spacing.md,
  opacity: 0.6,
  background: cssVars.colors.neutralRowBg,
};

const teamInfoStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: cssVars.spacing.md,
  flex: 1,
};

const removedTeamNameStyle: CSSProperties = { ...teamNameStyle, textDecoration: 'line-through', color: cssVars.colors.textSecondary };

export const RemovedTeamsCard: React.FC<RemovedTeamsCardProps> = ({ teams, analyses, canRestructure, onRestore }) => {
  const { t } = useTranslation('tournament');
  return (
    <Card style={{ marginTop: cssVars.spacing.lg }}>
      <h3 style={{ color: cssVars.colors.textSecondary, margin: '0 0 16px 0' }}>
        {t('teams.removedTeams', { count: teams.length })}
      </h3>
      <p style={{ color: cssVars.colors.textSecondary, fontSize: cssVars.fontSizes.sm, marginBottom: '16px' }}>
        {t('teams.removedTeamsInfo')}
      </p>

      {teams.map(team => {
        const analysis = analyses[team.id];

        return (
          <div key={team.id} style={removedTeamStyle}>
            <div style={teamInfoStyle}>
              <TeamAvatar team={team} size="sm" style={{ opacity: 0.5 }} />
              <span style={removedTeamNameStyle}>{team.name}</span>
              {analysis.matchesWithResults > 0 && (
                <span style={badgeStyle(cssVars.colors.textSecondary, cssVars.colors.neutralBadgeBg)}>
                  {t('teams.historicResults', { count: analysis.matchesWithResults })}
                </span>
              )}
              {team.removedAt && (
                <span style={{ fontSize: cssVars.fontSizes.xs, color: cssVars.colors.textSecondary }}>
                  {t('teams.removedAt', { date: new Date(team.removedAt).toLocaleDateString('de-DE') })}
                </span>
              )}
            </div>
            {canRestructure && <button
              style={{
                padding: '6px 12px',
                fontSize: cssVars.fontSizes.sm,
                borderRadius: cssVars.borderRadius.sm,
                border: `1px solid ${cssVars.colors.borderControl}`,
                cursor: 'pointer',
                background: 'transparent',
                color: cssVars.colors.textSecondary,
              }}
              onClick={() => onRestore(team.id)}
            >
              ↩️ {t('teams.restore')}
            </button>}
          </div>
        );
      })}
    </Card>
  );
};
