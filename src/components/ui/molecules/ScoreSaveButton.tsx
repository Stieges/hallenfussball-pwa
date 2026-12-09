/**
 * ScoreSaveButton – „Ergebnis speichern“ unter den Tor-Feldern (@FU-101). Gespeichert wird nur über diese Taste, nie beim
 * Tippen oder Verlassen eines Feldes. Beim laufenden Spiel heißt sie in der Zeile kurz „Beenden“, ihr Name für den
 * Bildschirmleser bleibt „Spiel beenden und Ergebnis eintragen“; sie ist nur mit vollständigem Ergebnis frei, darunter steht
 * sonst klein „Erst Ergebnis eintragen“ (@FU-145, @FU-112). Das Aktionsmenü behält den langen Text.
 * Zweittaste (variant secondary, VISUAL-DESIGN Regel 8: eine Haupttaste je Ansicht), bis G3 die Eingabe ins Blatt verlegt.
 */
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../../design-tokens';
import { Button } from '../Button';

interface ScoreSaveButtonProps {
  testId: string;
  disabled: boolean;
  /** Laufendes Spiel: Beschriftung „Beenden“ (Name „Spiel beenden und Ergebnis eintragen“) */
  ending?: boolean;
  /** Laufendes Spiel: ein Feld oder beide sind leer bzw. ungültig, der Hinweis „Erst Ergebnis eintragen“ steht darunter */
  incomplete?: boolean;
  onSave: () => void;
}

export const ScoreSaveButton: React.FC<ScoreSaveButtonProps> = ({ testId, disabled, ending = false, incomplete = false, onSave }) => {
  const { t } = useTranslation('tournament');
  const hintId = useId();
  const showHint = ending && incomplete;
  const button = (
    <Button
      variant="secondary"
      size="md"
      disabled={disabled}
      onClick={onSave}
      data-testid={testId}
      aria-label={ending ? t('matchExpand.liveInfo.endAndEnter') : undefined}
      aria-describedby={showHint ? hintId : undefined}
    >
      {ending ? t('scoreCell.end') : t('scoreCell.save')}
    </Button>
  );
  // Beim laufenden Spiel bleibt die Hülle immer stehen, damit die Taste beim Füllen der Felder nicht neu aufgebaut wird (Fokus)
  if (!ending) { return button; }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: cssVars.spacing.xs }}>
      {button}
      {showHint && <span id={hintId} data-testid={`${testId}-hint`} style={{ color: cssVars.colors.textSecondary, fontSize: cssVars.fontSizes.sm, fontWeight: cssVars.fontWeights.normal, textAlign: 'center' }}>
        {t('scoreCell.endFirst')}
      </span>}
    </div>
  );
};
