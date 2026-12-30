/**
 * Hinweise zur Gruppeneinteilung: im Schritt „Teams“ EIN Kasten mit Grund und Taste (@GB-024, @GB-025), sonst die
 * Angaben zur Verteilung; im Schritt „Modus“ der Verweis auf „Teams“ nach geänderter Gruppenzahl (@GB-016).
 */
import { useTranslation } from 'react-i18next';
import { Button, InlineNotice } from '../../../components/ui';
import { groupAssignmentProblem } from '../../../core/models/groupAssignment';
import type { Tournament } from '../../../types/tournament';
import { cssVars } from '../../../design-tokens';
import { generateGroupLabels } from '../../../utils/groupHelpers';
import { groupAssignmentText } from '../utils/groupAssignmentText';
import { getGroupCustomName } from '../../../utils/displayNames';

export function GroupAssignmentModeHint({ formData }: { formData: Partial<Tournament> }) {
  const { t } = useTranslation('wizard');
  const hasTeams = (formData.teams ?? []).some((team) => !team.isRemoved);
  if (!hasTeams || groupAssignmentProblem(formData)?.kind !== 'unassigned') { return null; }
  return (
    <div style={{ marginTop: cssVars.spacing.md }}>
      <InlineNotice data-testid="wizard-group-assignment-hint">{t('groupAssignment.modeHint')}</InlineNotice>
    </div>
  );
}

/** Ungleiche Gruppengrößen bzw. Verteilung; nur bei sonst passender Einteilung. */
function BalanceNotice({ formData }: { formData: Partial<Tournament> }) {
  const { t } = useTranslation('wizard');
  const labels = generateGroupLabels(formData.numberOfGroups ?? 2);
  const counts = labels.map((label) => (formData.teams ?? []).filter((team) => !team.isRemoved && team.group === label).length);
  const spread = Math.max(...counts) - Math.min(...counts);
  if (Math.min(...counts) === 0 || spread === 0) { return null; }
  const uneven = spread >= 2;
  const distribution = labels.map((label, index) => `${getGroupCustomName(label, formData) ?? label}: ${String(counts[index])}`).join(', ');
  return (
    <InlineNotice tone={uneven ? 'warn' : 'info'}>
      <span>{t(uneven ? 'step4.warnings.unbalanced' : 'step4.warnings.distribution', { distribution })}</span>
      {uneven && <span style={{ color: cssVars.colors.textSecondary }}>{t('step4.warnings.unbalancedAction')}</span>}
    </InlineNotice>
  );
}

interface GroupAssignmentNoticeProps {
  formData: Partial<Tournament>;
  onDistribute: () => void;
}

export function GroupAssignmentNotice({ formData, onDistribute }: GroupAssignmentNoticeProps) {
  const { t } = useTranslation('wizard');
  const hasTeams = (formData.teams ?? []).some((team) => !team.isRemoved);
  if (formData.groupSystem !== 'groupsAndFinals' || !hasTeams) { return null; }
  const problem = groupAssignmentProblem(formData);
  return (
    <div style={{ marginTop: cssVars.spacing.md }} role="region" aria-label={t('step4.groupWarningsAriaLabel')}>
      {!problem && <BalanceNotice formData={formData} />}
      {problem && (
        <InlineNotice
          tone="error"
          data-testid={problem.kind === 'unassigned' ? 'wizard-teams-without-group' : 'wizard-group-assignment'}
          footer={problem.kind === 'tooFewTeams' ? undefined : (
            <Button onClick={onDistribute} variant="primary" data-testid="wizard-auto-assign-groups">
              {t('step4.autoAssignGroups')}
            </Button>
          )}
        >
          {groupAssignmentText(problem, t)}
        </InlineNotice>
      )}
    </div>
  );
}
