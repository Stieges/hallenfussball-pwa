/**
 * Einhängepunkt der Marke „neu besetzt“ an den Spielkarten und Zeilen der Finalrunde (@TM-070, @TM-071, @TM-165).
 * Zeigt sie nur, wenn der Bereich der Turnierleitung (`NeuBesetztProvider`) das Spiel als markiert meldet; sonst nichts (kein leerer Platz).
 */
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../design-tokens';
import { NeuBesetztMarke } from '../ui/atoms';
import { useNeuBesetzt } from '../../hooks/neuBesetztContext';

export function MatchNeuBesetztSlot({ matchId, zentriert = false }: { matchId: string; zentriert?: boolean }) {
  const { t } = useTranslation('tournament');
  if (!useNeuBesetzt(matchId)) { return null; }
  return (
    <div style={{ display: 'flex', justifyContent: zentriert ? 'center' : 'flex-start', marginTop: cssVars.spacing.xs, marginBottom: zentriert ? cssVars.spacing.xs : undefined }}>
      <NeuBesetztMarke testId={`match-neu-besetzt-${matchId}`}>{t('matchCard.neuBesetzt')}</NeuBesetztMarke>
    </div>
  );
}
