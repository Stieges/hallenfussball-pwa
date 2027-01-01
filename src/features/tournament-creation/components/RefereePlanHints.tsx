/** Was die Vorschau (und „Neuplanung prüfen“) zur Schiedsrichter-Zuteilung sagt: offene Spiele, ungleiche Einsätze. */
import type { RefereeConfig, Team } from '../../../types/tournament';
import { OpenRefereeHint } from './OpenRefereeHint';
import { UnevenRefereeHint } from './UnevenRefereeHint';

interface RefereePlanHintsProps {
  config: RefereeConfig | undefined;
  teams: readonly Team[];
  matches: ReadonlyArray<{ id: string; referee?: number; phase?: string; isFinal?: boolean }>;
  chosenWithout?: readonly string[];
}

export const RefereePlanHints: React.FC<RefereePlanHintsProps> = ({ config, teams, matches, chosenWithout }) => (
  <>
    <OpenRefereeHint config={config} matches={matches} chosenWithout={chosenWithout} />
    <UnevenRefereeHint config={config} teams={teams} matches={matches} />
  </>
);
