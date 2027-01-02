/**
 * SchiriZeile: „Schiedsrichter: <Team>“ im Cockpit bei „Teams pfeifen“ (@W3-055). Den Platz bestimmt `LegacyPlayArea`:
 * er darf Tafel und Tasten nicht verschieben (@SL-187).
 */
import type { CSSProperties, ReactElement } from 'react';
import { cssVars } from '../../../design-tokens';
import { RefereeTeam } from '../../ui/atoms/RefereeTeam';

const stil: CSSProperties = { margin: 0, textAlign: 'center', fontSize: cssVars.fontSizes.sm, color: cssVars.colors.textSecondary, overflowWrap: 'break-word' };

export function SchiriZeile({ team, matchId }: { team: string | undefined; matchId: string }): ReactElement | null {
  if (!team) { return null; }
  return <p style={stil}><RefereeTeam team={team} matchId={`cockpit-${matchId}`} /></p>;
}
