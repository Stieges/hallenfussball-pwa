/**
 * @W3-056: Pfeift bei „Teams pfeifen“ ein Team viel öfter als andere (ab 3 Einsätzen Unterschied), sagt die Vorschau
 * das. Nur ein Hinweis, Fertigstellen bleibt möglich.
 */
import { useTranslation } from 'react-i18next';
import { InlineNotice } from '../../../components/ui';
import { cssVars } from '../../../design-tokens';
import type { RefereeConfig, Team } from '../../../types/tournament';

const UNEVEN_FROM = 3;

interface UnevenRefereeHintProps {
  config: RefereeConfig | undefined;
  /** die ganze Teamliste: die Schiedsrichter-Nummer ist der Platz darin ab 1 */
  teams: readonly Team[];
  matches: ReadonlyArray<{ referee?: number }>;
}

export const UnevenRefereeHint: React.FC<UnevenRefereeHintProps> = ({ config, teams, matches }) => {
  const { t } = useTranslation('wizard');
  if (config?.mode !== 'teams') { return null; }
  const counts = teams.flatMap((team, i) => (team.isRemoved
    ? []
    : [{ name: team.name, count: matches.filter((match) => match.referee === i + 1).length }]));
  if (counts.length === 0) { return null; }
  const most = counts.reduce((a, b) => (b.count > a.count ? b : a));
  const min = Math.min(...counts.map((c) => c.count));
  if (most.count - min < UNEVEN_FROM) { return null; }
  return (
    <div style={{ marginBottom: cssVars.spacing.md }}>
      <InlineNotice tone="info" data-testid="referee-uneven-hint">
        {t('refereeUneven', { team: most.name, max: most.count, min })}
      </InlineNotice>
    </div>
  );
};
