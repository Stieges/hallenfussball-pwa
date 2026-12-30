/**
 * @W3-036, @W3-049: Hinweis, dass eine Hand-Zuteilung nicht mehr gilt bzw. beim Neuplanen entfällt, weil sich die
 * Spiele geändert haben. Kein Fehler (Ton „info“).
 */
import { useTranslation } from 'react-i18next';
import { Button, InlineNotice } from '../../../components/ui';
import { cssVars } from '../../../design-tokens';

interface HandRefereeHintProps {
  /** Zahl der betroffenen Wahlen; 0 = kein Hinweis */
  count: number;
  /** Betroffene Spiele; lässt sich eines nicht benennen (`null`), bleibt es bei der Zahl */
  games?: ReadonlyArray<string | null>;
  /** @W3-049: beim Neuplanen entfallende Wahlen */
  lost?: boolean;
  /** Schiedsrichter sind ausgeschaltet: im Spielplan gibt es nichts neu einzuteilen */
  refereesOff?: boolean;
  /** Überholte Wahlen verwerfen (Vorschau); ohne die Angabe („Neuplanung prüfen“) gibt es hier nichts einzuteilen */
  onDismiss?: () => void;
}

/** So viele Spiele nennt der Hinweis, der Rest wird gezählt. */
const NAMED_GAMES = 3;

export const HandRefereeHint: React.FC<HandRefereeHintProps> = ({ count, games, lost, refereesOff, onDismiss }) => {
  const { t } = useTranslation('wizard');
  if (count === 0) { return null; }
  const named = (games && !games.includes(null) ? [...new Set(games)] : []).slice(0, NAMED_GAMES);
  const listed = named.join(', ');
  // gezählt werden Wahlen, nicht Namen: zwei Spiele derselben Teams heißen gleich
  const more = count - named.length;
  const lostKey = refereesOff ? 'refereeHand.lostOff' : 'refereeHand.lost';
  const replanKey = lost ? lostKey : 'refereeHand.staleReplan';
  return (
    <div style={{ marginBottom: cssVars.spacing.md }}>
      <InlineNotice
        tone="info"
        data-testid={lost ? 'referee-hand-lost-hint' : 'referee-hand-stale-hint'}
        footer={onDismiss && (
          <Button variant="secondary" onClick={onDismiss} style={{ alignSelf: 'flex-start', minHeight: cssVars.touchTargets.minimum }} data-testid="referee-hand-stale-dismiss">
            {t('refereeHand.dismiss')}
          </Button>
        )}
      >
        {t(onDismiss ? 'refereeHand.stale' : replanKey, { count })}
        {listed && (
          <span style={{ display: 'block' }} data-testid="referee-hand-games">
            {more > 0 ? t('refereeHand.affectedMore', { games: listed, count: more }) : t('refereeHand.affected', { games: listed })}
          </span>
        )}
      </InlineNotice>
    </div>
  );
};
