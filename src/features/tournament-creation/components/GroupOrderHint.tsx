/**
 * Assistent, Schritt „Modus“, Tabellenregeln (@ET-079): Bei mehreren Gruppen ohne Finalrunde sagt ein Satz, wonach der
 * Endstand die Gruppen ordnet. Mit Finalrunde, mit nur einer Gruppe und bei „Jeder gegen jeden“ steht er nicht da.
 */
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../../design-tokens';
import type { Tournament } from '../../../types/tournament';

export function GroupOrderHint({ formData }: { formData: Partial<Tournament> }) {
  const { t } = useTranslation('wizard');
  // Voreinstellungen wie in Schritt 2: zwei Gruppen, keine Finalrunde
  const shown = formData.groupSystem === 'groupsAndFinals' && (formData.numberOfGroups ?? 2) > 1
    && (formData.finalsConfig?.preset ?? 'none') === 'none';
  if (!shown) {
    return null;
  }
  return (
    <p data-testid="group-order-hint" style={{ margin: `0 0 ${cssVars.spacing.md}`, color: cssVars.colors.textSecondary, fontSize: cssVars.fontSizes.md, lineHeight: cssVars.lineHeights.bodyMd }}>
      {t('groupOrderHint')}
    </p>
  );
}
