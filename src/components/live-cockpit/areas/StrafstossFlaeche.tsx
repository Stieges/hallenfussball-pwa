/**
 * StrafstossFlaeche – Fläche im Zustand „Strafstoßschießen“ (@SL-103, @SL-104, Befund C-KO-ENTSCHEIDUNG-HAENGT).
 *
 * Statt der Torspalten steht hier der Stand im Strafstoßschießen und der Dialog `PenaltyShootoutDialog`, in dem Tom jeden Schuss erfasst.
 * Die Schüsse kommen aus der Engine-Ansicht (`PhaseView.shootout`): ein Schuss steht erst in der Tabelle, wenn die Engine ihn angenommen hat;
 * ob der Sieger feststeht, sagt die Engine (Schützenzahl der Spielregel). Schließt Tom den Dialog, bleibt Stand und „Schüsse erfassen“ stehen.
 */
import { useMemo, useState, type CSSProperties, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../../design-tokens';
import { Button } from '../../ui/Button';
import type { PhaseShootout } from '../../../core/match/client/phaseView';
import type { LiveMatch } from '../types';
import { PenaltyShootoutDialog } from '../components/Tiebreaker/PenaltyShootoutDialog';
import { shotsOf } from './strafstossShots';

export interface StrafstossFlaecheProps {
  match: Pick<LiveMatch, 'homeTeam' | 'awayTeam'>;
  shootout: PhaseShootout | null;
  /** Nur mit Steuerrecht: ohne es zeigt die Fläche nur den Stand. */
  kannSteuern: boolean;
  onShot: (team: 'home' | 'away', scored: boolean) => void;
  onFinish: (homeScore: number, awayScore: number) => void;
  /** „Letzten Schuss korrigieren“: nimmt den letzten Schuss in der Engine zurück. */
  onUndoShot?: () => void;
}

const flaecheStil: CSSProperties = {
  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: cssVars.spacing.md, padding: cssVars.spacing.lg,
  background: cssVars.colors.surfaceDark, borderRadius: cssVars.borderRadius.lg,
};
const standStil: CSSProperties = { fontSize: cssVars.fontSizes.xl, fontWeight: cssVars.fontWeights.bold, color: cssVars.colors.textPrimary, fontVariantNumeric: 'tabular-nums' };
const knopfStil: CSSProperties = { minHeight: cssVars.touchTargets.primary };

export function StrafstossFlaeche({ match, shootout, kannSteuern, onShot, onFinish, onUndoShot }: StrafstossFlaecheProps): ReactElement {
  const { t } = useTranslation('cockpit');
  const { t: tSport } = useTranslation('sport');
  const [dialogOffen, setDialogOffen] = useState(true);
  const shots = useMemo(() => shotsOf(shootout, match.homeTeam.id, match.awayTeam.id), [shootout, match.homeTeam.id, match.awayTeam.id]);
  const tore = (id: string): number => shootout?.goals[id] ?? 0;
  return (
    <div style={flaecheStil} data-testid="strafstoss-flaeche">
      <strong>{tSport('events.penaltyShootout')}</strong>
      <span style={standStil}>{tore(match.homeTeam.id)} : {tore(match.awayTeam.id)}</span>
      {kannSteuern && (
        <Button variant="primary" style={knopfStil} data-testid="penalty-open" onClick={() => { setDialogOffen(true); }}>
          {shootout?.winner ? t('strafstoss.entschieden') : t('strafstoss.erfassen')}
        </Button>
      )}
      {kannSteuern && dialogOffen && (
        <PenaltyShootoutDialog
          homeTeamName={match.homeTeam.name} awayTeamName={match.awayTeam.name}
          shots={shots} entschieden={shootout?.winner !== null && shootout?.winner !== undefined}
          onRecordShot={onShot} onUndoShot={onUndoShot}
          onFinish={(heim, gast) => { onFinish(heim, gast); }} onCancel={() => { setDialogOffen(false); }}
        />
      )}
    </div>
  );
}
