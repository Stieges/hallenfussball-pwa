/** Turnier-Infos im farbigen Kopf der Vorschau des Turnier-Assistenten. */
import { CSSProperties } from 'react';
import i18next from 'i18next';
import { useTranslation } from 'react-i18next';
import { cssVars, letterSpacing } from '../../../design-tokens';
import type { GeneratedSchedule } from '../../../core/generators';
import { formatScheduleClock } from '../../../components/schedule/formatScheduleClock';
import type { Tournament } from '../../../types/tournament';
import { activeTeams } from '../utils/replanTeams';

interface PreviewFactsProps {
  tournament: Tournament;
  schedule: GeneratedSchedule;
}

const infoGridStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
  gap: cssVars.spacing.md,
  marginTop: cssVars.spacing.md,
};

const infoItemStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: cssVars.spacing.xs,
};

const labelStyle: CSSProperties = {
  fontSize: cssVars.fontSizes.sm,
  textTransform: 'uppercase',
  letterSpacing: letterSpacing.wide,
  opacity: 0.7,
};

const valueStyle: CSSProperties = {
  fontSize: cssVars.fontSizes.lg,
  fontWeight: cssVars.fontWeights.semibold,
};

export const PreviewFacts: React.FC<PreviewFactsProps> = ({ tournament, schedule }) => {
  const { t } = useTranslation('tournament');
  // @W4-001: derselbe Wert wie im Turnierkopf (`schedule.endTime`); ohne gültigen Wert entfällt die Angabe.
  const hasEnd = schedule.endTime instanceof Date && !Number.isNaN(schedule.endTime.getTime());

  return (
    <div style={infoGridStyle} className="tournament-info-grid">
      <div style={infoItemStyle}>
        <span style={labelStyle}>Sportart</span>
        <span style={valueStyle}>
          {tournament.sport === 'football' ? 'Fußball' : 'Andere'}
        </span>
      </div>
      <div style={infoItemStyle}>
        <span style={labelStyle}>Modus</span>
        <span style={valueStyle}>
          {tournament.groupSystem === 'roundRobin' ? 'Jeder gegen Jeden' : 'Gruppen + Finale'}
        </span>
      </div>
      <div style={infoItemStyle}>
        <span style={labelStyle}>Teams</span>
        <span style={valueStyle}>{activeTeams(tournament.teams).length}</span>
      </div>
      <div style={infoItemStyle}>
        <span style={labelStyle}>Spiele</span>
        <span style={valueStyle}>{schedule.allMatches.length}</span>
      </div>
      <div style={infoItemStyle}>
        <span style={labelStyle}>Start</span>
        <span style={valueStyle}>{tournament.timeSlot}</span>
      </div>
      {hasEnd && (
        <div style={infoItemStyle} data-testid="preview-end-time">
          <span style={labelStyle}>{t('header.endTimeApprox')}</span>
          <span style={valueStyle}>{formatScheduleClock(schedule.endTime)}</span>
        </div>
      )}
      <div style={infoItemStyle}>
        <span style={labelStyle}>Spieldauer</span>
        <span style={valueStyle}>{i18next.t('sport:zeit.minuteCount', { count: tournament.groupPhaseGameDuration })}</span>
      </div>
    </div>
  );
};
