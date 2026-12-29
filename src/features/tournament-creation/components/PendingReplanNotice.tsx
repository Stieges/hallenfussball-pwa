/** @GB-028: Solange eine Neuplanung aussteht, sagt jeder Schritt des Assistenten, dass nichts gespeichert ist. */
import { useTranslation } from 'react-i18next';
import { InlineNotice } from '../../../components/ui';
import { cssVars } from '../../../design-tokens';

export function PendingReplanNotice() {
  const { t } = useTranslation('wizard');
  return (
    <div style={{ marginBottom: cssVars.spacing.md }}>
      <InlineNotice tone="info" data-testid="wizard-pending-replan">
        {t('pendingReplan.hint', { action: t('replan.title') })}
      </InlineNotice>
    </div>
  );
}
