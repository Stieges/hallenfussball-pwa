/**
 * Einhängepunkt der Marke „neu besetzt“ an den Spielkarten und Zeilen der Finalrunde (@TM-070, @TM-071, @TM-165).
 * Zeigt sie nur, wenn der Bereich der Turnierleitung (`NeuBesetztProvider`) das Spiel als markiert meldet; sonst nichts (kein leerer Platz).
 */
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../design-tokens';
import { NeuBesetztMarke } from '../ui/atoms';
import { useNeuBesetzt } from '../../hooks/neuBesetztContext';

/** `inline`: die Marke steht ohne eigene Zeile in einer vorhandenen Zeile (Karte „Nächstes Spiel“ oben im Spielplan). */
export function MatchNeuBesetztSlot({ matchId, zentriert = false, inline = false }: { matchId: string; zentriert?: boolean; inline?: boolean }) {
  const { t } = useTranslation('tournament');
  if (!useNeuBesetzt(matchId)) { return null; }
  if (inline) { return <NeuBesetztMarke testId={`match-neu-besetzt-${matchId}`}>{t('matchCard.neuBesetzt')}</NeuBesetztMarke>; }
  return (
    <div style={{ display: 'flex', justifyContent: zentriert ? 'center' : 'flex-start', marginTop: cssVars.spacing.xs, marginBottom: zentriert ? cssVars.spacing.xs : undefined }}>
      <NeuBesetztMarke testId={`match-neu-besetzt-${matchId}`}>{t('matchCard.neuBesetzt')}</NeuBesetztMarke>
    </div>
  );
}
