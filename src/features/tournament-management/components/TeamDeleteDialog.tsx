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

  // @W5-009: Warnung im Lösch-Dialog (i18n-Schlüssel), gleiche Aufteilung wie deleteTeamSafely.
  const deletionWarning = getTeamDeletionWarning(request.analysis, toLooseTranslate(t));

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
          {t('teams.deleteDialog.title')}
        </h3>

        <div style={{ marginBottom: '16px' }}>
          <p style={{ color: cssVars.colors.textSecondary, margin: '0 0 12px 0' }}>
            {deletionWarning ?? t('teams.deleteDialog.confirmMessage', { name: request.team.name })}
          </p>

          {/* @ET-076: nur wenn das Team wiederherstellbar bleibt und offene Spiele wegfallen */}
          {request.analysis.matchesProtected > 0 && request.analysis.matchesUnprotected > 0 && (
            <p style={{ color: cssVars.colors.textPrimary, margin: `0 0 ${cssVars.spacing.md} 0` }}>
              {t('teams.deleteDialog.openMatchesGone', { count: request.analysis.matchesUnprotected })}
            </p>
          )}

          {request.analysis.matchesProtected > 0 && (
            <div style={{
              padding: cssVars.spacing.md,
              background: cssVars.colors.warningBannerBgStrong,
              borderRadius: cssVars.borderRadius.sm,
              marginTop: '12px',
            }}>
              <p style={{ margin: 0, color: cssVars.colors.warning, fontSize: cssVars.fontSizes.sm }}>
                ⚠️ {t('teams.deleteDialog.markedAsRemoved')}
              </p>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
          <Button ref={cancelRef} variant="secondary" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="primary"
            onClick={onConfirm}
            style={{ background: cssVars.colors.error }}
          >
            {request.analysis.matchesWithResults > 0
              ? t('teams.deleteDialog.markAsRemoved')
              : t('teams.delete')}
          </Button>
        </div>
      </div>
    </DialogSurface>
  );
};
