/**
 * Erklärung über der Gesamtplatzierung: nach welcher Regel die Liste geordnet ist (Record Endstand, @ET-069).
 * Mit Finalrunde entscheiden zuerst die Finalspiele, dann der Gruppenplatz, dann die Werte je Spiel; der direkte Vergleich
 * zählt zwischen den Gruppen nicht. Bei mehreren Gruppen ohne Finalrunde zuerst der Gruppenplatz, dann die Werte je Spiel
 * (@ET-078). Sonst die eingestellte Wertungsreihenfolge.
 */
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../../design-tokens';
import type { PlacementCriterion } from '../../../types/tournament';
import { resolvePlacementCriterionLabel } from '../../tournament-creation/components/placementLogicLabels';

interface PlacementLogicBoxProps {
  criteria: readonly PlacementCriterion[];
  hasPlayoffs: boolean;
  /** Mehrere Gruppen ohne Finalrunde. */
  acrossGroups: boolean;
  isMobile: boolean;
}

export const PlacementLogicBox: React.FC<PlacementLogicBoxProps> = ({ criteria, hasPlayoffs, acrossGroups, isMobile }) => {
  const { t } = useTranslation('tournament');
  const { t: tWizard } = useTranslation('wizard');
  const shown = criteria.filter((c) => c.enabled && !((hasPlayoffs || acrossGroups) && c.id === 'directComparison'));
  const sentence = hasPlayoffs ? t('ranking.placementLogicFinals') : acrossGroups ? t('ranking.placementLogicGroups') : null;

  return (
    <div data-testid="placement-logic" style={{
      marginBottom: cssVars.spacing.lg,
      padding: isMobile ? cssVars.spacing.sm : cssVars.spacing.md,
      background: cssVars.colors.rankingPlacementBg,
      borderRadius: cssVars.borderRadius.md,
      border: `1px solid ${cssVars.colors.primaryBorderStrong}`,
    }}>
      <div style={{
        fontSize: cssVars.fontSizes.sm,
        fontWeight: cssVars.fontWeights.semibold,
        color: cssVars.colors.primary,
        marginBottom: '6px',
      }}>
        {t('ranking.placementLogic')}
      </div>
      {sentence !== null && (
        <div style={{ fontSize: cssVars.fontSizes.sm, color: cssVars.colors.textPrimary, marginBottom: cssVars.spacing.xs }}>
          {sentence}
        </div>
      )}
      <div style={{
        fontSize: isMobile ? '12px' : cssVars.fontSizes.sm,
        color: cssVars.colors.textSecondary,
        display: 'flex',
        flexWrap: 'wrap',
        gap: '4px',
        lineHeight: isMobile ? '1.6' : '1.5',
      }}>
        {shown.map((criterion, index) => (
          <span key={criterion.id} data-testid="placement-criterion">
            <strong style={{ color: cssVars.colors.textPrimary }}>
              {index + 1}. {resolvePlacementCriterionLabel(tWizard, criterion)}
            </strong>
            {index < shown.length - 1 && <span style={{ margin: '0 4px', color: cssVars.colors.primary }}>→</span>}
          </span>
        ))}
      </div>
    </div>
  );
};
