/**
 * ScheduleShootoutPrompt (A-25a, @FU-094): Abfrage des Strafstoßergebnisses, wenn die Turnierleitung im Spielplan ein
 * Unentschieden für ein K.-o.-Spiel einträgt. Zwei Zahlen (Heim/Gast); „Ergebnis speichern“ bleibt gesperrt, solange
 * eine Angabe fehlt oder beide gleich sind – der Hinweis nennt den Grund. Abbruch speichert nichts.
 * In der Korrektur (`prompt.korrektur`, @EK-018, @EK-065, @EK-066): Die Frage setzt nicht voraus, dass schon geschossen wurde –
 * „Es fehlt ein Sieger“ mit dem Weg dorthin („Wieder öffnen“ bzw. nachholen); mit bisherigem Ergebnis ist es vorbelegt und wird
 * nur bestätigt. Bleibt der Endstand (@EK-069), muss sich das Strafstoßergebnis ändern. Satz zur Verlängerung bzw. zum Golden Goal mit „Endstand ändern“, „Wieder öffnen“ nur wo erlaubt; „Weiter“ führt
 * zum Grund.
 * Fläche `DialogSurface`, Fuß `DialogActions` (Haupttaste ≥ touchTargets.primary, am Handy allein unten, @FU-154), Eingaben über `Input` (Schrift ≥ 16 px).
 */
import { useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Input } from '../../../components/ui/Input';
import { DialogActions } from '../../../components/ui/molecules/DialogActions';
import { DialogSurface } from '../../../components/ui/molecules/DialogSurface';
import { cssVars, dialogWidths } from '../../../design-tokens';
import { useIsMobile } from '../../../hooks/useIsMobile';
import type { ResultEntryPrompt } from '../hooks/useScheduleResultEntry';
import { ANTWORT_WIEDER_OEFFNEN, ANTWORT_ZURUECK } from '../hooks/scheduleCorrection';

export interface ScheduleShootoutPromptProps {
  prompt: Extract<ResultEntryPrompt, { kind: 'shootout' }>;
  answerPrompt: (answer: string | null) => void;
}

const bodyStyle: CSSProperties = { padding: cssVars.spacing.lg, display: 'flex', flexDirection: 'column', gap: cssVars.spacing.md };
const titleStyle: CSSProperties = { margin: 0, fontSize: cssVars.fontSizes.lg, fontWeight: cssVars.fontWeights.bold, color: cssVars.colors.textPrimary };
const textStyle: CSSProperties = { margin: 0, fontSize: cssVars.fontSizes.lg, color: cssVars.colors.textPrimary };
const rowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: cssVars.spacing.md };
const fieldStyle: CSSProperties = { flex: '1 1 0', minWidth: 0 };
const ruleStyle: CSSProperties = { margin: 0, color: cssVars.colors.textPrimary, fontSize: cssVars.fontSizes.md };
const hintStyle: CSSProperties = { margin: 0, color: cssVars.colors.textSecondary, fontSize: cssVars.fontSizes.md };

const asCount = (value: string): number | null => (/^\d+$/.test(value.trim()) ? Number(value.trim()) : null);

export function ScheduleShootoutPrompt({ prompt, answerPrompt }: ScheduleShootoutPromptProps) {
  const { t } = useTranslation('tournament');
  const { korrektur } = prompt;
  const isMobile = useIsMobile();
  // @EK-065: bei einer Korrektur steht das bisherige Ergebnis schon in den Feldern
  const [home, setHome] = useState(korrektur?.vorbelegt === undefined ? '' : String(korrektur.vorbelegt.home));
  const [away, setAway] = useState(korrektur?.vorbelegt === undefined ? '' : String(korrektur.vorbelegt.away));
  const homeCount = asCount(home);
  const awayCount = asCount(away);
  const fehlt = homeCount === null || awayCount === null;
  const gleich = !fehlt && homeCount === awayCount;
  const vorbelegt = korrektur?.vorbelegt;
  const bekannt = vorbelegt !== undefined;
  const nurSchiessen = bekannt && korrektur?.endstandUnveraendert === true;
  const unveraendert = nurSchiessen && homeCount === vorbelegt.home && awayCount === vorbelegt.away;
  // Fehlt in der Korrektur ein Ergebnis ganz, sagt das schon der Satz darüber; unter den Feldern steht dann nur der Gleichstand-Fehler.
  const hint = gleich ? t('schedule.resultEntry.shootoutTie')
    : fehlt && (korrektur === undefined || bekannt) ? t('schedule.resultEntry.shootoutMissing')
      : unveraendert ? t('schedule.resultEntry.shootoutMustDiffer') : null;

  // Gesperrt, bis beide Zahlen gültig und verschieden sind.
  const stand = { number: prompt.matchNumber, score: prompt.score };
  const titel = t(bekannt ? 'schedule.resultEntry.shootoutTitle' : 'schedule.resultEntry.shootoutTitleMissing');
  const frage = korrektur === undefined ? t('schedule.resultEntry.shootoutEnded', stand)
    : nurSchiessen ? t('schedule.resultEntry.shootoutChange', stand)
      : t(bekannt ? 'schedule.resultEntry.shootoutStillValid' : 'schedule.resultEntry.shootoutStands', stand);
  const save = () => answerPrompt(`${homeCount}:${awayCount}`);

  const zusatz = [
    ...(korrektur?.wiederOeffnenErlaubt ? [{ label: t('schedule.resultEntry.shootoutReopen'), onClick: () => answerPrompt(ANTWORT_WIEDER_OEFFNEN), 'data-testid': 'result-entry-shootout-reopen' }] : []),
    ...(korrektur?.zurueckMoeglich ? [{ label: t('schedule.resultEntry.shootoutBack'), onClick: () => answerPrompt(ANTWORT_ZURUECK), 'data-testid': 'result-entry-shootout-back' }] : []),
  ];

  return (
    <DialogSurface isOpen onClose={() => answerPrompt(null)} maxWidth={dialogWidths.md} accent={cssVars.colors.warning} labelledBy="result-entry-shootout-title">
      <div style={bodyStyle} data-testid="result-entry-shootout-dialog">
        <h2 id="result-entry-shootout-title" style={titleStyle}>{titel}</h2>
        <p style={textStyle}>{frage}</p>
        {korrektur !== undefined && !bekannt && (
          <p style={ruleStyle} data-testid="result-entry-shootout-not-shot">
            {t(korrektur.wiederOeffnenErlaubt ? 'schedule.resultEntry.shootoutNotShotReopen' : 'schedule.resultEntry.shootoutNotShotCatchUp')}
          </p>
        )}
        {korrektur !== undefined && korrektur.regel !== 'shootout' && (
          <p style={ruleStyle} data-testid="result-entry-shootout-rule">
            {t(korrektur.regel === 'goldenGoal' ? 'schedule.resultEntry.shootoutRuleGoldenGoal' : 'schedule.resultEntry.shootoutRuleOvertime')}
          </p>
        )}
        <div style={rowStyle}>
          <div style={fieldStyle}>
            <Input label={prompt.homeName} type="number" min={0} step={1} value={home} onChange={setHome} data-testid="result-entry-shootout-home" />
          </div>
          <div style={fieldStyle}>
            <Input label={prompt.awayName} type="number" min={0} step={1} value={away} onChange={setAway} data-testid="result-entry-shootout-away" />
          </div>
        </div>
        {hint !== null && <p role="status" data-testid="result-entry-shootout-hint" style={hintStyle}>{hint}</p>}
        <DialogActions
          primaryOwnRow={zusatz.length > 0 || isMobile}
          secondary={[{ label: t('schedule.resultEntry.cancel'), onClick: () => answerPrompt(null), 'data-testid': 'result-entry-shootout-cancel' }, ...zusatz]}
          primary={{ label: t(korrektur === undefined ? 'schedule.resultEntry.shootoutSave' : 'correctionDialog.next'), onClick: save, disabled: fehlt || gleich || unveraendert, 'data-testid': 'result-entry-shootout-save' }}
        />
      </div>
    </DialogSurface>
  );
}
