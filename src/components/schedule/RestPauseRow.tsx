/**
 * Zeile „Pause 11:27–11:39“ der Finalrunde – mit „· Mindestpause“ nur für die Turnierleitung (`withReason`) – (@W4-010, @TM-174): Tabellenzeile (Laptop, Druck) und schmale
 * Zeile zwischen den Karten. Sie steht vor dem ersten Spiel mit Anstoß am Ende der Pause – nur, wenn davor ein früheres
 * Spiel angezeigt wird (Filter). Kein Spiel: nicht ziehbar, nicht antippbar.
 */
import { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../design-tokens';
import { formatTime } from '../../core/generators/scheduleHelpers';
import type { RestPause } from '../../core/generators/knockoutRestGaps';
import type { ScheduledMatch } from '../../core/generators';
import type { PhasePause } from '../../core/generators/finalsPhasePause';

interface RestPauseProps {
  /** Die angezeigten Spiele, nach Anstoß sortiert; `index` = das Spiel, vor dem die Zeile stehen kann */
  matches: readonly ScheduledMatch[];
  index: number;
  pauses?: readonly RestPause[];
  /** Den Grund nennen (nur Turnierleitung). */
  withReason?: boolean;
}

function usePauseText({ matches, index, pauses, withReason }: RestPauseProps): { key: string; text: string } | null {
  const { t } = useTranslation('tournament');
  const kickoff = matches[index].startTime.getTime();
  const pause = pauses?.find((p) => p.to.getTime() === kickoff);
  if (pause === undefined || index === 0 || matches[index - 1].startTime.getTime() >= kickoff) {
    return null;
  }
  const times = { from: formatTime(pause.from), to: formatTime(pause.to) };
  return { key: times.to, text: withReason ? t('finals.restPause', times) : t('finals.restPausePlain', times) };
}

const textStyle: CSSProperties = {
  textAlign: 'center',
  padding: cssVars.spacing.sm,
  color: cssVars.colors.textSecondary,
  fontSize: cssVars.fontSizes.sm,
};

export const RestPauseTableRow: React.FC<RestPauseProps & { columns: number }> = ({ columns, ...props }) => {
  const pause = usePauseText(props);
  return pause === null ? null : (
    <tr data-testid={`rest-pause-row-${pause.key}`}>
      <td colSpan={columns} style={{ ...textStyle, borderBottom: `1px solid ${cssVars.colors.border}` }}>{pause.text}</td>
    </tr>
  );
};

export const RestPauseCard: React.FC<RestPauseProps> = (props) => {
  const pause = usePauseText(props);
  return pause === null ? null : (
    <div data-testid={`rest-pause-card-${pause.key}`} style={{ ...textStyle, marginBottom: cssVars.spacing.sm }}>{pause.text}</div>
  );
};

interface PhasePauseProps {
  pause?: PhasePause;
  withReason?: boolean;
}

/** @W4-026: die Pause zwischen Gruppenphase und Finalrunde, vor dem Block der Finalrunde. */
function usePhasePauseText({ pause, withReason }: PhasePauseProps): string | null {
  const { t } = useTranslation('tournament');
  if (pause === undefined) {
    return null;
  }
  const times = { from: formatTime(pause.from), to: formatTime(pause.to) };
  return withReason && pause.mindestpause ? t('finals.restPause', times) : t('finals.restPausePlain', times);
}

export const PhasePauseTableRow: React.FC<PhasePauseProps & { columns: number }> = ({ columns, ...props }) => {
  const text = usePhasePauseText(props);
  return text === null ? null : (
    <tr data-testid="phase-pause-row">
      <td colSpan={columns} style={{ ...textStyle, borderBottom: `1px solid ${cssVars.colors.border}` }}>{text}</td>
    </tr>
  );
};

export const PhasePauseCard: React.FC<PhasePauseProps> = (props) => {
  const text = usePhasePauseText(props);
  return text === null ? null : (
    <div data-testid="phase-pause-card" style={{ ...textStyle, marginBottom: cssVars.spacing.sm }}>{text}</div>
  );
};
