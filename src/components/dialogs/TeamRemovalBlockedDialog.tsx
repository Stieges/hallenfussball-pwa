/**
 * Warum sich ein Team nicht entfernen lässt (@ET-073) – Reiter „Teams“ und Assistent.
 */
import { useId, useRef, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../ui';
import { DialogSurface } from '../ui/molecules/DialogSurface';
import { cssVars, dialogWidths } from '../../design-tokens';
import type { FinalRoundRemovalBlock } from '../../utils/teamHelpers';

export interface BlockedTeamRemoval {
  name: string;
  stage: FinalRoundRemovalBlock;
}

interface TeamRemovalBlockedDialogProps {
  blocked: BlockedTeamRemoval | null;
  onClose: () => void;
}

const bodyStyle: CSSProperties = { padding: cssVars.spacing.xl };
const titleStyle: CSSProperties = { margin: `0 0 ${cssVars.spacing.md} 0`, color: cssVars.colors.textPrimary };
const textStyle: CSSProperties = { margin: `0 0 ${cssVars.spacing.md} 0`, color: cssVars.colors.textSecondary };
const actionsStyle: CSSProperties = { display: 'flex', justifyContent: 'flex-end', marginTop: cssVars.spacing.lg };
const buttonStyle: CSSProperties = { minHeight: cssVars.touchTargets.minimum };

export const TeamRemovalBlockedDialog: React.FC<TeamRemovalBlockedDialogProps> = ({ blocked, onClose }) => {
  const { t } = useTranslation('tournament');
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const textId = useId();

  if (!blocked) { return null; }

  const { name, stage } = blocked;
  return (
    <DialogSurface
      isOpen
      onClose={onClose}
      maxWidth={dialogWidths.md}
      labelledBy={titleId}
      describedBy={textId}
      testId="team-removal-blocked-dialog"
      initialFocusRef={closeRef}
    >
      <div style={bodyStyle}>
        <h3 id={titleId} style={titleStyle}>{t('teams.removalBlocked.title')}</h3>
        <div id={textId}>
          <p style={textStyle}>{t('teams.removalBlocked.reason', { name })}</p>
          {/* Während das Spiel läuft, gibt es noch keinen Ausweg zu nennen. */}
          {stage !== 'running' && <p style={textStyle}>{t(`teams.removalBlocked.${stage}`, { name })}</p>}
        </div>
        <div style={actionsStyle}>
          <Button ref={closeRef} variant="primary" onClick={onClose} style={buttonStyle} data-testid="team-removal-blocked-close">
            {t('teams.removalBlocked.close')}
          </Button>
        </div>
      </div>
    </DialogSurface>
  );
};
