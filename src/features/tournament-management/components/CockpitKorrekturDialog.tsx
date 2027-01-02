/**
 * CockpitKorrekturDialog (B-10a2, @SL-159, @EK-070): erster Schritt der Korrektur aus Cockpit und Spielplan – das bisherige
 * Ergebnis, die Felder für den Endstand und bei einem K.-o.-Gleichstand darunter die für das Strafstoßschießen. Getippte
 * Strafstöße bleiben erhalten, wenn die Felder verschwinden und wieder erscheinen. Beide nicht angetreten, 0:0: keine Felder
 * (@EK-067); solange nicht nachgelesen ist (`lageGeladen`), bei 0:0 noch keine. „Weiter“ führt in die Grund-Auswahl (`ScheduleResultEntryPrompt`, Grundpflicht @EK-004); solange es gesperrt ist,
 * nennt der feste Fuß direkt über den Tasten den Grund (@EK-069). Wo erlaubt, führt „Wieder öffnen“ ins Cockpit (@EK-066). Abbruch speichert nichts.
 * @EK-032: lehnt das Speichern ab, weil jemand das Spiel inzwischen geändert hat, bleibt der Dialog offen (`staleHint` mit Namen, „bisher“ = neuer Stand).
 * Fläche `DialogSurface`, Fuß `DialogActions` im festen Fuß (@OB-062), Eingaben über `ShootoutScoreInput` (Schrift ≥ 16 px).
 */
import { useId, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { InlineNotice } from '../../../components/ui/molecules/InlineNotice';
import { DialogActions } from '../../../components/ui/molecules/DialogActions';
import { DialogSurface } from '../../../components/ui/molecules/DialogSurface';
import { ShootoutScoreInput } from '../../../components/ui/molecules/ShootoutScoreInput';
import { cssVars, dialogWidths } from '../../../design-tokens';
import type { TiebreakMode } from '../../../core/match';
import { useIsMobile } from '../../../hooks/useIsMobile';
import { TeamName } from '../../../components/ui/atoms/TeamName';
import { standText } from '../hooks/scheduleCorrection';

export interface CockpitKorrekturDialogProps {
  matchNumber: number;
  homeName: string;
  awayName: string;
  /** Das bisher geltende Ergebnis (ohne Strafstoßschießen). */
  scoreHome: number;
  scoreAway: number;
  /** Das geltende Strafstoßergebnis, wo es eins gibt (@EK-068). */
  penalty?: { a: number; b: number };
  /** K.-o.-Spiel: ein Unentschieden braucht ein Strafstoßergebnis. */
  knockout: boolean;
  /** Turnierregel der Runde (@EK-018). */
  regel: TiebreakMode;
  /** @EK-067: beide nicht angetreten. */
  beideNichtAngetreten: boolean;
  /** Ist nachgelesen, ob beide nicht angetreten sind? Vorher bei 0:0 keine Strafstoßfelder. */
  lageGeladen: boolean;
  /** Fehlt, wo „Wieder öffnen“ nicht erlaubt ist (@EK-066). */
  wiederOeffnen?: () => void;
  /** @EK-032: Hinweis „Spiel 7 wurde inzwischen von Olli geändert. Jetzt: 2:2“; `scoreHome`/`scoreAway` zeigen dann schon den neuen Stand. */
  staleHint?: string;
  /** @TM-252: nach gescheitertem Speichern: die zuletzt getippten Zahlen. */
  eingabe?: { home: number; away: number; penalty?: { a: number; b: number } };
  onWeiter: (home: number, away: number, shootout?: { a: number; b: number }) => void;
  onAbbrechen: () => void;
}

// seitlich `xl` wie der Fuß, damit Felder und Tasten bündig stehen
const bodyStyle: CSSProperties = { padding: `${cssVars.spacing.lg} ${cssVars.spacing.xl}`, display: 'flex', flexDirection: 'column', gap: cssVars.spacing.md };
const titleStyle: CSSProperties = { margin: 0, fontSize: cssVars.fontSizes.lg, fontWeight: cssVars.fontWeights.bold, color: cssVars.colors.textPrimary };
const textStyle: CSSProperties = { margin: 0, fontSize: cssVars.fontSizes.lg, color: cssVars.colors.textPrimary };
const pairingStyle: CSSProperties = { ...textStyle, display: 'flex', flexWrap: 'wrap', columnGap: cssVars.spacing.sm };
const teamStyle: CSSProperties = { minWidth: 0, textWrap: 'balance' };
const scoreStyle: CSSProperties = { whiteSpace: 'nowrap' };
const ruleStyle: CSSProperties = { margin: 0, color: cssVars.colors.textPrimary, fontSize: cssVars.fontSizes.md };
const hintStyle: CSSProperties = { margin: `0 0 ${cssVars.spacing.sm}`, color: cssVars.colors.textSecondary, fontSize: cssVars.fontSizes.md };

const ENDSTAND_IDS = { group: 'cockpit-korrektur-endstand', fields: ['cockpit-korrektur-home', 'cockpit-korrektur-away'], error: 'cockpit-korrektur-endstand-error' } as const;
const PENALTY_IDS = { group: 'cockpit-korrektur-penalty', fields: ['cockpit-korrektur-penalty-home', 'cockpit-korrektur-penalty-away'], error: 'cockpit-korrektur-penalty-error' } as const;

const asCount = (value: string): number | null => (/^\d+$/.test(value.trim()) ? Number(value.trim()) : null);
const paar = (a: number | undefined, b: number | undefined): [string, string] => [a === undefined ? '' : String(a), b === undefined ? '' : String(b)];
const ersetze = (index: 0 | 1, value: string) => ([a, b]: [string, string]): [string, string] => (index === 0 ? [value, b] : [a, value]);

export function CockpitKorrekturDialog({ matchNumber, homeName, awayName, scoreHome, scoreAway, penalty, knockout, regel, beideNichtAngetreten, lageGeladen, wiederOeffnen, staleHint, eingabe, onWeiter, onAbbrechen }: CockpitKorrekturDialogProps) {
  const { t } = useTranslation('tournament');
  const isMobile = useIsMobile();
  const hintId = useId();
  const [endstand, setEndstand] = useState(() => paar(eingabe?.home ?? scoreHome, eingabe?.away ?? scoreAway));
  const [schuesse, setSchuesse] = useState(() => paar(eingabe?.penalty?.a ?? penalty?.a, eingabe?.penalty?.b ?? penalty?.b));
  const home = asCount(endstand[0]);
  const away = asCount(endstand[1]);
  const fehlt = home === null || away === null;
  const gleichstand = knockout && !fehlt && home === away && !(home === 0 && (beideNichtAngetreten || !lageGeladen));
  const penaltyHome = asCount(schuesse[0]);
  const penaltyAway = asCount(schuesse[1]);
  const schiessenFehlt = gleichstand && (penaltyHome === null || penaltyAway === null);
  const schiessenGleich = gleichstand && penaltyHome !== null && penaltyHome === penaltyAway;
  const endstandBleibt = home === scoreHome && away === scoreAway;
  const unveraendert = endstandBleibt && (!gleichstand || (penaltyHome === penalty?.a && penaltyAway === penalty?.b));
  const hint = fehlt ? t('correctionDialog.validation.missing')
    : schiessenGleich ? t('schedule.resultEntry.shootoutNoWinner') // die ausführliche Meldung steht an den Feldern, die wegscrollen können
      : schiessenFehlt ? t('schedule.resultEntry.shootoutMissing')
        : !unveraendert ? null
          : penalty === undefined ? t('correctionDialog.validation.mustDiffer') : t('schedule.resultEntry.shootoutMustDiffer');
  const gesperrt = hint !== null;
  const sides = [{ id: 'home', name: homeName }, { id: 'away', name: awayName }] as const;

  const weiter = () => {
    if (home === null || away === null) { return; }
    onWeiter(home, away, gleichstand && penaltyHome !== null && penaltyAway !== null ? { a: penaltyHome, b: penaltyAway } : undefined);
  };
  const oeffnen = gleichstand && wiederOeffnen !== undefined
    ? [{ label: t('schedule.resultEntry.shootoutReopen'), onClick: wiederOeffnen, 'data-testid': 'cockpit-korrektur-reopen' }]
    : [];

  return (
    <DialogSurface
      isOpen onClose={onAbbrechen} maxWidth={dialogWidths.md} accent={cssVars.colors.warning} labelledBy="cockpit-korrektur-title" testId="cockpit-korrektur-dialog"
      moreBelowHint
      footer={(
        // data-overlap-ok: der feste Fuß steht unter dem Scrollbereich; was die Messung darunter sieht, ist vom Scrollbereich abgeschnitten
        <div data-overlap-ok="Fester Fuß unter dem scrollenden Inhalt des Dialogs, keine Überdeckung (Scroll-Bereich schneidet ab)">
          {hint !== null && <p id={hintId} role="status" data-testid="cockpit-korrektur-hint" style={hintStyle}>{hint}</p>}
          <DialogActions
            primaryOwnRow={oeffnen.length > 0 || (gleichstand && isMobile)}
            secondary={[{ label: t('correctionDialog.cancel'), onClick: onAbbrechen, 'data-testid': 'cockpit-korrektur-cancel' }, ...oeffnen]}
            primary={{ label: t('correctionDialog.next'), onClick: weiter, disabled: gesperrt, describedBy: hint === null ? undefined : hintId, 'data-testid': 'cockpit-korrektur-weiter' }}
          />
        </div>
      )}
    >
      <div style={bodyStyle}>
        <h2 id="cockpit-korrektur-title" style={titleStyle}>{t('correctionDialog.titleMatch', { number: matchNumber })}</h2>
        {staleHint !== undefined && <InlineNotice tone="warn" data-testid="cockpit-korrektur-stale">{staleHint}</InlineNotice>}
        <div>
          <p style={textStyle}>{t('correctionDialog.currentResult')}: </p>
          <p style={pairingStyle}>
            <span style={teamStyle}><TeamName name={homeName} /></span>{' '}
            <span style={scoreStyle}>{standText({ a: scoreHome, b: scoreAway, penalty }, t)}</span>{' '}
            <span style={teamStyle}><TeamName name={awayName} /></span>
          </p>
        </div>
        <ShootoutScoreInput
          legend={t('correctionDialog.finalScore')} hitsLabel={t('correctionDialog.goals')} sides={sides} values={endstand}
          onChange={(index, value) => setEndstand(ersetze(index, value))} testIds={ENDSTAND_IDS}
        />
        {gleichstand && (
          <>
            {penalty === undefined && (
              <p style={ruleStyle} data-testid="cockpit-korrektur-not-shot">
                {t(wiederOeffnen !== undefined ? 'schedule.resultEntry.shootoutNotShotReopen' : 'schedule.resultEntry.shootoutNotShotCatchUp')}
              </p>
            )}
            {regel !== 'shootout' && (
              <p style={ruleStyle} data-testid="cockpit-korrektur-rule">
                {t(regel === 'goldenGoal' ? 'schedule.resultEntry.shootoutRuleGoldenGoal' : 'schedule.resultEntry.shootoutRuleOvertime')}
              </p>
            )}
            <ShootoutScoreInput
              legend={t('schedule.resultEntry.shootoutTitle')} hitsLabel={t('standingsTie.dialog.hits')} sides={sides} values={schuesse}
              onChange={(index, value) => setSchuesse(ersetze(index, value))} testIds={PENALTY_IDS}
              error={schiessenGleich ? t('schedule.resultEntry.shootoutTie') : undefined}
            />
          </>
        )}
      </div>
    </DialogSurface>
  );
}
