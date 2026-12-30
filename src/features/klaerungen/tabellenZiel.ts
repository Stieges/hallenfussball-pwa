/**
 * Sprung zur Tabelle einer Gruppe (@LZ-102): `?ansicht=tabelle&gruppe=A`; bei „Jeder gegen jeden“ steht der Abschluss in der Ansicht
 * „Platzierung“ (`?ansicht=platzierung&gruppe=all`). Rein, ohne React.
 */
import { OVERALL_GROUP } from '../../core/models/standingsGroups';

export const GRUPPE_PARAM = 'gruppe';

export function tabellenSuche(gruppe: string): string {
  const overall = gruppe === OVERALL_GROUP;
  return new URLSearchParams({ ansicht: overall ? 'platzierung' : 'tabelle', [GRUPPE_PARAM]: overall ? 'all' : gruppe }).toString();
}

/** `data-testid` der Stelle, zu der die Tabelle rollt. */
export const tabellenAnker = (gruppe: string): string => (gruppe === 'all' ? 'group-head-all' : `group-state-${gruppe}`);
