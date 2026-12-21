/**
 * StrafstossFlaeche – Fläche im Zustand „Strafstoßschießen“ (@SL-103, @SL-104, Befund C-KO-ENTSCHEIDUNG-HAENGT).
 *
 * Statt der Torspalten steht hier der Stand im Strafstoßschießen und der Dialog `PenaltyShootoutDialog`, in dem Tom jeden Schuss erfasst.
 * Die Schüsse kommen aus der Engine-Ansicht (`PhaseView.shootout`): ein Schuss steht erst in der Tabelle, wenn die Engine ihn angenommen hat;
 * ob der Sieger feststeht, sagt die Engine (Schützenzahl der Spielregel). Schließt Tom den Dialog, bleibt Stand und „Schüsse erfassen“ stehen.
 * Steht der Sieger fest, sendet das Gerät, dessen eigener Schuss der letzte der Ansicht ist (Ereignis-ID), das Ende selbst, einmal (@SL-104, Präzisierung 18.10.).
 * Solange ein Schuss unterwegs ist, und eine Sekunde nach dem Tipp (`DOPPELTIPP_SPERRE_MS`, Muster @SL-108), zählt ein weiterer Tipp nicht (@SL-289, kein Doppeltipp).
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../../design-tokens';
import { Button } from '../../ui/Button';
import type { PhaseShootout } from '../../../core/match/client/phaseView';
import type { LiveMatch } from '../types';
import { PenaltyShootoutDialog } from '../components/Tiebreaker/PenaltyShootoutDialog';
import { PenaltyKeyChip } from '../components/Tiebreaker/PenaltyKeyChip';
import { useFeinerZeiger } from '../hooks/useFeinerZeiger';
import { useStrafstossOeffnenTaste } from '../hooks/useStrafstossOeffnenTaste';
import { OEFFNEN_TASTE } from '../model/strafstossTaste';
import { shotsOf } from './strafstossShots';
import { DOPPELTIPP_SPERRE_MS } from '../model/doppeltippSperre';

export interface StrafstossFlaecheProps {
  match: Pick<LiveMatch, 'homeTeam' | 'awayTeam'>;
  shootout: PhaseShootout | null;
  /** Nur mit Steuerrecht: ohne es zeigt die Fläche nur den Stand. */
  kannSteuern: boolean;
  onShot: (team: 'home' | 'away', scored: boolean, shooterNumber?: number) => unknown;
  onFinish: (homeScore: number, awayScore: number) => void;
  /** „Letzten Schuss korrigieren“: nimmt den letzten Schuss in der Engine zurück. */
  onUndoShot?: () => void;
  /** Tasten sind an (@SL-286: Schalter „Tastenkürzel“, Laptop): die Öffnen-Taste (`OEFFNEN_TASTE`) öffnet den Dialog, im Dialog gelten seine Tasten (@SL-281 bis @SL-285). */
  tasten?: boolean;
}

const flaecheStil: CSSProperties = {
  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: cssVars.spacing.md, padding: cssVars.spacing.lg,
  background: cssVars.colors.surfaceDark, borderRadius: cssVars.borderRadius.lg,
};
const standStil: CSSProperties = { fontSize: cssVars.fontSizes.xl, fontWeight: cssVars.fontWeights.bold, color: cssVars.colors.textPrimary, fontVariantNumeric: 'tabular-nums' };
const knopfStil: CSSProperties = { position: 'relative', minHeight: cssVars.touchTargets.primary };

export function StrafstossFlaeche({ match, shootout, kannSteuern, onShot, onFinish, onUndoShot, tasten = false }: StrafstossFlaecheProps): ReactElement {
  const { t } = useTranslation('cockpit');
  const { t: tSport } = useTranslation('sport');
  const [dialogOffen, setDialogOffen] = useState(true);
  const hinweise = useFeinerZeiger() && tasten && kannSteuern;
  useStrafstossOeffnenTaste(tasten && kannSteuern && !dialogOffen, () => { setDialogOffen(true); });
  const shots = useMemo(() => shotsOf(shootout, match.homeTeam.id, match.awayTeam.id), [shootout, match.homeTeam.id, match.awayTeam.id]);
  const tore = (id: string): number => shootout?.goals[id] ?? 0;

  // Schuss unterwegs: synchron per Ref (zweiter Tipp im selben Takt), für die Anzeige per State.
  const unterwegs = useRef(false);
  /** Zeitpunkt des letzten gezählten Tipps (@SL-289): lokaler Schutz vor Doppeltipps, keine Frist der Spiel-Uhr. */
  const letzterTipp = useRef(Number.NEGATIVE_INFINITY);
  const [busy, setBusy] = useState(false);
  /** Ereignis-ID des letzten eigenen, von der Engine angenommenen Schusses (abgelehnt/ohne Antwort: `null`). */
  const [eigenerSchuss, setEigenerSchuss] = useState<string | null>(null);
  const endeFuer = useRef<string | null>(null);
  const schiesse = (team: 'home' | 'away', scored: boolean, schuetze?: number): void => {
    const jetzt = Date.now();
    if (unterwegs.current || jetzt - letzterTipp.current < DOPPELTIPP_SPERRE_MS) { return; }
    letzterTipp.current = jetzt;
    unterwegs.current = true;
    setBusy(true);
    void Promise.resolve(onShot(team, scored, schuetze))
      .then((id) => { setEigenerSchuss(typeof id === 'string' ? id : null); })
      .finally(() => { unterwegs.current = false; setBusy(false); });
  };
  const sieger = shootout?.winner ?? null;
  const letzterSchuss = shootout?.entries.at(-1)?.id ?? null;
  useEffect(() => {
    // Das Ende sendet nur das Gerät, dessen eigener Schuss der entscheidende (= letzte) ist, genau einmal je Schuss.
    if (sieger !== null && kannSteuern && eigenerSchuss !== null && letzterSchuss === eigenerSchuss && endeFuer.current !== eigenerSchuss) {
      endeFuer.current = eigenerSchuss;
      onFinish(0, 0);
    }
  }, [sieger, kannSteuern, eigenerSchuss, letzterSchuss, onFinish]);
  return (
    <div style={flaecheStil} data-testid="strafstoss-flaeche">
      <strong>{tSport('events.penaltyShootout')}</strong>
      <span style={standStil}>{tore(match.homeTeam.id)} : {tore(match.awayTeam.id)}</span>
      {kannSteuern && (
        <Button variant="primary" style={knopfStil} data-testid="penalty-open" onClick={() => { setDialogOffen(true); }} aria-keyshortcuts={tasten ? OEFFNEN_TASTE : undefined}>
          {shootout?.winner ? t('strafstoss.entschieden') : t('strafstoss.erfassen')}
          {hinweise && <PenaltyKeyChip taste={OEFFNEN_TASTE} testId="penalty-taste-oeffnen" />}
        </Button>
      )}
      {kannSteuern && dialogOffen && (
        <PenaltyShootoutDialog
          homeTeamName={match.homeTeam.name} awayTeamName={match.awayTeam.name}
          shots={shots} entschieden={sieger !== null} busy={busy} tasten={tasten}
          rounds={shootout !== null && shootout.shooters > 0 ? shootout.shooters : undefined}
          onRecordShot={schiesse} onUndoShot={onUndoShot}
          onFinish={(heim, gast) => { onFinish(heim, gast); }} onCancel={() => { setDialogOffen(false); }}
        />
      )}
    </div>
  );
}
