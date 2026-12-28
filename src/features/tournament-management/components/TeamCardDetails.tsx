/**
 * Aufgeklappter Bereich einer Team-Karte im Reiter „Teams“: Umbenennen bzw. Logo, Trikotfarbe und Aktionen
 * (aus TeamsTab herausgeteilt, ohne Verhaltensänderung).
 */
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Input, Button } from '../../../components/ui';
import { primaryColorOf } from '../../../core/models/teamColors';
import { cssVars } from '../../../design-tokens';
import type { Team } from '../../../types/tournament';
import { buttonGroupStyle } from '../teamsTabCardStyles';
import { TeamColorField } from './TeamColorField';

interface TeamCardDetailsProps {
  team: Team;
  isEditing: boolean;
  editingName: string;
  onEditingNameChange: (name: string) => void;
  onCancelEdit: () => void;
  onSaveRename: () => void;
  canEditTeams: boolean;
  canRestructure: boolean;
  onLogo: () => void;
  onLogoRemove: () => void;
  onColor: (color: string | undefined) => void;
  onStartEdit: () => void;
  onDelete: () => void;
}

// Die Karte schneidet nicht ab (der Farbwähler ragt über sie hinaus): der graue Bereich trägt die unteren Rundungen selbst
const expandedSectionStyle: CSSProperties = { borderTop: `1px solid ${cssVars.colors.border}`, padding: cssVars.spacing.lg, background: cssVars.colors.surfaceVariant, borderRadius: `0 0 ${cssVars.borderRadius.lg} ${cssVars.borderRadius.lg}` };

const expandedRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: cssVars.spacing.lg,
  flexWrap: 'wrap',
  marginBottom: cssVars.spacing.md,
};

const expandedLabelStyle: CSSProperties = {
  fontSize: cssVars.fontSizes.sm,
  fontWeight: cssVars.fontWeights.medium,
  color: cssVars.colors.textSecondary,
  minWidth: '100px',
};

const editInputStyle: CSSProperties = { flex: 1, maxWidth: '300px' };

const actionButtonStyle = (variant: 'edit' | 'delete'): CSSProperties => ({
  padding: '6px 12px',
  fontSize: cssVars.fontSizes.sm,
  borderRadius: cssVars.borderRadius.sm,
  border: 'none',
  cursor: 'pointer',
  fontWeight: cssVars.fontWeights.medium,
  background: variant === 'edit' ? cssVars.colors.surface : cssVars.colors.dangerActionBg,
  color: variant === 'edit' ? cssVars.colors.textPrimary : cssVars.colors.error,
  transition: 'all 0.2s ease',
});

export const TeamCardDetails: React.FC<TeamCardDetailsProps> = ({
  team, isEditing, editingName, onEditingNameChange, onCancelEdit, onSaveRename,
  canEditTeams, canRestructure, onLogo, onLogoRemove, onColor, onStartEdit, onDelete,
}) => {
  const { t } = useTranslation('tournament');
  return (
    <div style={expandedSectionStyle}>
      {isEditing ? (
        // Edit Mode
        <div style={{ display: 'flex', alignItems: 'center', gap: cssVars.spacing.md, flexWrap: 'wrap' }}>
          <div style={editInputStyle}>
            <Input
              label={t('teams.teamName')}
              value={editingName}
              onChange={onEditingNameChange}
              placeholder={t('teams.teamName')}
              data-testid={`team-rename-input-${team.id}`}
            />
          </div>
          <div style={buttonGroupStyle} data-testid={`team-rename-buttons-${team.id}`}>
            <Button variant="secondary" onClick={onCancelEdit}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              onClick={onSaveRename}
              disabled={!editingName.trim() || editingName.trim() === team.name}
              data-testid={`team-rename-save-${team.id}`}
            >
              {t('common.save')}
            </Button>
          </div>
        </div>
      ) : (
        // View Mode - Expanded Details
        <>
          {/* Logo und Farbe: nur mit Recht teams */}
          {canEditTeams && <><div style={expandedRowStyle}>
            <span style={expandedLabelStyle}>{t('teams.logo.label')}</span>
            <Button
              variant="secondary"
              size="sm"
              onClick={onLogo}
            >
              {team.logo ? t('teams.logo.change') : t('teams.logo.upload')}
            </Button>
            {team.logo && (
              <Button
                variant="ghost"
                size="sm"
                onClick={onLogoRemove}
              >
                {t('teams.logo.remove')}
              </Button>
            )}
          </div>

          {/* Color Section */}
          <div style={expandedRowStyle}>
            <span style={expandedLabelStyle}>{t('teams.jerseyColorLabel')}</span>
            <TeamColorField value={primaryColorOf(team.colors)} onCommit={onColor} />
          </div></>}

          {/* Action Buttons */}
          <div style={{ ...expandedRowStyle, marginTop: cssVars.spacing.lg, marginBottom: 0 }}>
            {canEditTeams && <button
              style={actionButtonStyle('edit')}
              onClick={onStartEdit}
              data-testid={`team-edit-button-${team.id}`}
            >
              ✏️ {t('teams.rename')}
            </button>}
            {canRestructure && <button
              data-testid={`team-delete-button-${team.id}`}
              style={actionButtonStyle('delete')}
              onClick={onDelete}
            >
              🗑️ {t('teams.delete')}
            </button>}
          </div>
        </>
      )}
    </div>
  );
};
