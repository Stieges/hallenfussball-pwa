/**
 * @TM-177/@TM-245: sagt, dass der Assistent die Finalrunde selbst umgestellt hat. Steht in den Schritten „Modus“ und
 * „Teams“, ruhiger als der Gruppen-Hinweis, der eine Handlung verlangt. Verfällt, sobald der Stand nicht mehr passt.
 */
import { createContext, useContext } from 'react';
import { useTranslation } from 'react-i18next';
import { InlineNotice } from '../../../components/ui';
import { SpacedAbove } from '../../../components/ui/molecules/ChoiceGroup';
import type { Tournament } from '../../../types/tournament';
import type { FinalsNotice } from '../model/finalsSelection';

const FinalsNoticeContext = createContext<FinalsNotice | null>(null);
export const FinalsNoticeProvider = FinalsNoticeContext.Provider;

export function FinalsDefaultNotice({ formData }: { formData: Partial<Tournament> }) {
  const { t } = useTranslation('wizard');
  const notice = useContext(FinalsNoticeContext);
  if (notice === null || formData.groupSystem !== 'groupsAndFinals' || formData.finalsConfig?.preset !== notice.preset
    || formData.numberOfGroups !== notice.groups || formData.numberOfTeams !== notice.teams) {
    return null;
  }
  const choice = t(`finalsQuestion.choice.${notice.preset}`);
  const text = notice.kind === 'placements'
    ? t('finalsQuestion.noticePlaces', { places: notice.places.map((place) => t('finalsQuestion.place', { place })).join(', ') })
    : t(notice.kind === 'groups' ? 'finalsQuestion.noticeGroups' : 'finalsQuestion.noticeDefault', { groups: notice.groups, choice });
  return (
    <SpacedAbove space="md">
      <InlineNotice tone="neutral" data-testid="finals-default-notice">{text}</InlineNotice>
    </SpacedAbove>
  );
}
