/**
 * @W3-046: Hinweis in der Vorschau, wie viele Spiele noch keinen Schiedsrichter haben (weniger Schiedsrichter als
 * Felder). Kein Fehler (Ton „info“), Fertigstellen bleibt möglich. Nur bei gestellten Schiedsrichtern: bei „Teams
 * pfeifen“ hat das erste Spiel je Feld bauartbedingt keinen.
 */
import { useTranslation } from 'react-i18next';
import { InlineNotice } from '../../../components/ui';
import { cssVars } from '../../../design-tokens';
import type { RefereeConfig } from '../../../types/tournament';

interface OpenRefereeHintProps {
  config: RefereeConfig | undefined;
  matches: ReadonlyArray<{ id: string; referee?: number }>;
  /** Spiele mit „Kein Schiedsrichter“ von Hand: eine Wahl, nicht offen (@W3-048) */
  chosenWithout?: readonly string[];
}

export const OpenRefereeHint: React.FC<OpenRefereeHintProps> = ({ config, matches, chosenWithout }) => {
  const { t } = useTranslation('wizard');
  const count = config?.mode === 'organizer' ? matches.filter((match) => match.referee === undefined && !chosenWithout?.includes(match.id)).length : 0;
  if (count === 0) { return null; }
  return (
    <div style={{ marginBottom: cssVars.spacing.md }}>
      <InlineNotice tone="info" data-testid="referee-open-hint">{t('refereeOpen', { count })}</InlineNotice>
    </div>
  );
};
