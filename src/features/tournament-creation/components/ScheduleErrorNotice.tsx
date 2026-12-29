/** Schritt „Übersicht“: warum kein Spielplan entsteht, mit Weg zurück (@GB-024: bei der Einteilung direkt zu „Teams“). */
import { useTranslation } from 'react-i18next';
import { Button, InlineNotice } from '../../../components/ui';
import { cssVars } from '../../../design-tokens';

export function ScheduleErrorNotice({ message, onBack }: { message: string; onBack: () => void }) {
  const { t } = useTranslation('wizard');
  return (
    <div style={{ marginBottom: cssVars.spacing.lg }}>
      <InlineNotice
        tone="error"
        data-testid="wizard-schedule-error"
        footer={<Button variant="secondary" onClick={onBack}>{t('scheduleError.back')}</Button>}
      >
        <h3 style={{ margin: 0, fontSize: cssVars.fontSizes.lg, fontWeight: cssVars.fontWeights.semibold }}>
          {t('scheduleError.title')}
        </h3>
        <p style={{ margin: 0, fontSize: cssVars.fontSizes.md }}>{message}</p>
      </InlineNotice>
    </div>
  );
}
