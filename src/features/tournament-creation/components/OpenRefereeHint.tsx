/**
 * @W3-046, @W3-010: Hinweis in der Vorschau, wie viele Spiele noch keinen Schiedsrichter haben. Kein Fehler (Ton
 * „info“), Fertigstellen bleibt möglich.
 */
import { useTranslation } from 'react-i18next';
import { InlineNotice } from '../../../components/ui';
import { isOpenRefereeGame } from '../../../core/generators/refereeMatch';
import { cssVars } from '../../../design-tokens';
import type { RefereeConfig } from '../../../types/tournament';

interface OpenRefereeHintProps {
  config: RefereeConfig | undefined;
  matches: ReadonlyArray<{ id: string; referee?: number; phase?: string; isFinal?: boolean }>;
  /** Spiele mit „Kein Schiedsrichter“ von Hand: eine Wahl, nicht offen (@W3-048) */
  chosenWithout?: readonly string[];
}

export const OpenRefereeHint: React.FC<OpenRefereeHintProps> = ({ config, matches, chosenWithout }) => {
  const { t } = useTranslation('wizard');
  const count = !config || config.mode === 'none'
    ? 0
    : matches.filter((match) => isOpenRefereeGame(config, match) && !chosenWithout?.includes(match.id)).length;
  if (count === 0) { return null; }
  return (
    <div style={{ marginBottom: cssVars.spacing.md }}>
      <InlineNotice tone="info" data-testid="referee-open-hint">{t('refereeOpen', { count })}</InlineNotice>
    </div>
  );
};
