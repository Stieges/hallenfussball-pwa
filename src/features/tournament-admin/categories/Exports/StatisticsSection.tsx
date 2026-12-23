/** Abschnitt „Statistik-Bericht“ unter „Exporte“: führt in die Kapitelwahl (@DR-065). */
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../../../design-tokens';
import { Button } from '../../../../components/ui/Button';
import { CollapsibleSection } from '../shared';
import { useStatisticsRoute } from './useStatisticsRoute';

export function StatisticsSection() {
  const { t } = useTranslation('admin');
  const { show } = useStatisticsRoute();
  return (
    <CollapsibleSection title={t('exports.statistics.title')}>
      <p style={{ color: cssVars.colors.textSecondary, marginBottom: cssVars.spacing.md }}>
        {t('exports.statistics.description')}
      </p>
      <Button onClick={show} data-testid="statistik-bericht-oeffnen">{t('exports.statistics.open')}</Button>
    </CollapsibleSection>
  );
}
