/**
 * @W3-036: Hinweis, dass eine Hand-Zuteilung der Vorschau nicht mehr gilt, weil sich die Spiele geändert haben.
 * Kein Fehler (Ton „info“).
 */
import { useTranslation } from 'react-i18next';
import { Button, InlineNotice } from '../../../components/ui';
import { cssVars } from '../../../design-tokens';

interface HandRefereeHintProps {
  /** Zahl der Wahlen, die nicht mehr gelten; 0 = kein Hinweis */
  count: number;
  /** Überholte Wahlen verwerfen; ohne die Angabe gibt es keine Taste */
  onDismiss?: () => void;
}

export const HandRefereeHint: React.FC<HandRefereeHintProps> = ({ count, onDismiss }) => {
  const { t } = useTranslation('wizard');
  if (count === 0) { return null; }
  return (
    <div style={{ marginBottom: cssVars.spacing.md }}>
      <InlineNotice
        tone="info"
        data-testid="referee-hand-stale-hint"
        footer={onDismiss && (
          <Button variant="secondary" onClick={onDismiss} style={{ alignSelf: 'flex-start', minHeight: cssVars.touchTargets.minimum }} data-testid="referee-hand-stale-dismiss">
            {t('refereeHand.dismiss')}
          </Button>
        )}
      >
        {t('refereeHand.stale', { count })}
      </InlineNotice>
    </div>
  );
};
