/**
 * Rückfrage vor dem Entfernen eines Teams (aus TeamsTab herausgeteilt).
 */
import { useRef, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/ui';
import { DialogSurface } from '../../../components/ui/molecules/DialogSurface';
import { cssVars, dialogWidths } from '../../../design-tokens';
import { toLooseTranslate } from '../../../i18n/looseTranslate';
import type { Team } from '../../../types/tournament';
import { getTeamDeletionWarning, type TeamMatchAnalysis } from '../../../utils/teamHelpers';

export interface TeamDeleteRequest {
  team: Team;
  analysis: TeamMatchAnalysis;
}

interface TeamDeleteDialogProps {
  request: TeamDeleteRequest | null;
  onCancel: () => void;
  onConfirm: () => void;
}

const dialogStyle: CSSProperties = {
  padding: cssVars.spacing.xl,
};

export const TeamDeleteDialog: React.FC<TeamDeleteDialogProps> = ({ request, onCancel, onConfirm }) => {
  const { t } = useTranslation('tournament');
  // @OB-014: Fokus der Rückfrage liegt zuerst auf „Abbrechen", Enter löst nichts aus.
  // G2: explizites Start-Ziel statt DOM-Reihenfolge.
  const cancelRef = useRef<HTMLButtonElement>(null);

  if (!request) { return null; }

  // @W5-009/@ET-076: ein Text, gleiche Aufteilung wie deleteTeamSafely.
  const deletionText = getTeamDeletionWarning(request.analysis, toLooseTranslate(t));

  return (
    <DialogSurface
      isOpen
      onClose={onCancel}
      closeOnBackdropClick={false}
      maxWidth={dialogWidths.md}
      labelledBy="team-delete-dialog-title"
      testId="team-delete-dialog"
      initialFocusRef={cancelRef}
      suppressEnter
    >
      <div style={dialogStyle}>
        <h3 id="team-delete-dialog-title" style={{ margin: '0 0 16px 0', color: cssVars.colors.textPrimary }}>
          {t('teams.deleteDialog.title', { name: request.team.name })}
        </h3>

        <p style={{ color: cssVars.colors.textSecondary, margin: `0 0 ${cssVars.spacing.lg} 0` }}>
          {deletionText}
        </p>

        <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
          <Button ref={cancelRef} variant="secondary" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="primary"
            onClick={onConfirm}
            style={{ background: cssVars.colors.error }}
          >
            {t('teams.deleteDialog.confirm')}
          </Button>
        </div>
      </div>
    </DialogSurface>
  );
};
