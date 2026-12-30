/**
 * Texte einer Klärung (@LZ-102): worum es geht („Gruppe A abschließen“, „Finale: Seiten tauschen“) und was passiert ist (ein Satz je
 * `conflict_code`). Ist die Gruppe oder das Spiel nicht mehr auffindbar, steht der Titel ohne Namen. Unbekannte Werte bekommen einen
 * neutralen Text. Rein bis auf das übergebene `t`; Texte in `tournament:offenePunkte.konflikte.*`.
 */
import type { Tournament } from '../../types/tournament';
import type { OffeneKlaerung } from '../../core/repositories/clarificationsCloud';
import { CONFLICT_CODES } from '../../core/repositories/groupCompletionCloud';
import { groupKeyOf, OVERALL_GROUP } from '../../core/models/standingsGroups';
import { groupMatches } from '../../core/services/GroupCompletionService';
import { getGroupDisplayName } from '../../utils/displayNames';
import { folgenSpielName, type HinweisT } from '../folgenhinweise/model/hinweisText';

export interface KlaerungBeschreibung {
  titel: string;
  satz: string;
  /** Was jetzt zu tun ist; die Karte zeigt ihn unter dem Satz. */
  hinweis: string;
  /** Nur bei einer Gruppen-Aktion, deren Gruppe es noch gibt: Ziel „Zur Tabelle“. */
  gruppe?: string;
}

const GRUPPEN_ARTEN = ['complete_group', 'reopen_group'] as const;
const SPIEL_ARTEN = ['set_slot', 'swap_sides', 'set_advancement', 'set_slot_source'] as const;

export function beschreibeKlaerung(
  klaerung: OffeneKlaerung,
  tournament: Pick<Tournament, 'matches' | 'groups'>,
  t: HinweisT,
): KlaerungBeschreibung {
  const code = CONFLICT_CODES.find((known) => known === klaerung.conflictCode) ?? 'unknown';
  const satz = t(`tournament:offenePunkte.konflikte.grund.${code}`);
  const was = (key: string, werte: Record<string, unknown> = {}): string => t(`tournament:offenePunkte.konflikte.was.${key}`, werte);

  const tu = (key: 'gruppe' | 'tabelle' | 'spiel' | 'sonst'): string => t(`tournament:offenePunkte.konflikte.hinweis.${key}`);

  const gruppenArt = GRUPPEN_ARTEN.find((art) => art === klaerung.kind);
  if (gruppenArt !== undefined) {
    const gruppe = groupKeyOf(klaerung.groupId);
    if (groupMatches(tournament, gruppe).length === 0) {
      return { titel: was(`${gruppenArt}_ohne`), satz, hinweis: tu('sonst') };
    }
    const titel = gruppe === OVERALL_GROUP
      ? was(`${gruppenArt}_tabelle`)
      : was(gruppenArt, { gruppe: getGroupDisplayName(gruppe, { groups: tournament.groups ?? [] }) });
    return { titel, satz, gruppe, hinweis: tu(gruppe === OVERALL_GROUP ? 'tabelle' : 'gruppe') };
  }

  const spielArt = SPIEL_ARTEN.find((art) => art === klaerung.kind) ?? 'unknown';
  const match = tournament.matches.find((candidate) => candidate.id.toLowerCase() === klaerung.matchId?.toLowerCase());
  const aktion = was(spielArt);
  return {
    titel: match === undefined ? aktion : was('amSpiel', { spiel: folgenSpielName(match, t), aktion }),
    satz,
    hinweis: tu(spielArt === 'unknown' ? 'sonst' : 'spiel'),
  };
}
