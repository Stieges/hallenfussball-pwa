/**
 * RefereeTeam – „Schiedsrichter: FC Nord“ bei „Teams pfeifen“ (@W3-055). `short`: schmale Spalte, sichtbar nur der Name,
 * vorgelesen der ganze Satz (Muster `ShortLabel`). Der Name bricht an Wortgrenzen um (`HyphenSafe`) und wird nie gekürzt.
 */
import type { CSSProperties, ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { HyphenSafe } from './TeamName';
import styles from './ShortLabel.module.css';

export interface RefereeTeamProps {
  team: string;
  matchId?: string;
  short?: boolean;
}

const wrapStyle: CSSProperties = { overflowWrap: 'break-word', minWidth: 0 };

export function RefereeTeam({ team, matchId, short = false }: RefereeTeamProps): ReactElement {
  const { t } = useTranslation('tournament');
  const full = t('matchCard.refereeTeam', { team });
  const testId = matchId === undefined ? undefined : `referee-of-${matchId}`;
  if (!short) {
    return <span style={wrapStyle} data-testid={testId}><HyphenSafe text={full} /></span>;
  }
  return (
    <span style={wrapStyle} data-testid={testId}>
      <span aria-hidden="true" title={full}><HyphenSafe text={team} /></span>
      <span className={styles.nurVorlesen}>{full}</span>
    </span>
  );
}
