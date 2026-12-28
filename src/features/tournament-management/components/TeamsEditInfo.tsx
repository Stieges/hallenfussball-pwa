/**
 * Hinweiskasten im Reiter „Teams“: was Umbenennen und Löschen bewirken (aus TeamsTab herausgeteilt).
 */
import { useTranslation } from 'react-i18next';
import { Card } from '../../../components/ui';
import { cssVars } from '../../../design-tokens';

export const TeamsEditInfo: React.FC = () => {
  const { t } = useTranslation('tournament');
  return (
    <Card style={{ marginBottom: cssVars.spacing.lg, background: cssVars.colors.infoBannerBg }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: cssVars.spacing.md }}>
          <span style={{ fontSize: cssVars.fontSizes.xxl }}>ℹ️</span>
          <div>
            <h4 style={{ margin: '0 0 8px 0', color: cssVars.colors.textPrimary }}>
              {t('teams.editInfo.title')}
            </h4>
            <ul style={{ margin: 0, paddingLeft: '20px', color: cssVars.colors.textSecondary, fontSize: cssVars.fontSizes.sm }}>
              <li><strong>{t('teams.editInfo.renameLabel')}</strong> {t('teams.editInfo.renameDesc')}</li>
              <li><strong>{t('teams.editInfo.deleteNoResultsLabel')}</strong> {t('teams.editInfo.deleteNoResultsDesc')}</li>
              <li><strong>{t('teams.editInfo.deleteWithResultsLabel')}</strong> {t('teams.editInfo.deleteWithResultsDesc')}</li>
            </ul>
          </div>
        </div>
      </Card>
  );
};
