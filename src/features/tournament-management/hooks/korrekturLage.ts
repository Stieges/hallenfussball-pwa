/**
 * Was der Korrekturdialog über ein beendetes Spiel wissen muss, um Endstand und Strafstoßschießen gemeinsam zu zeigen
 * (@EK-070): K.-o. oder Gruppe, die Turnierregel der Runde (@EK-018), „beide nicht angetreten“ (@EK-067) und ob „Wieder
 * öffnen“ erlaubt ist (@EK-066). Rein bis auf die übergebenen Abhängigkeiten (kein React).
 * `lies` nimmt den lokal bekannten Stand (sofort, ohne „Wieder öffnen“), `lade` liest vorher beim Server nach.
 */
import { doubleForfeitStands } from '../../../core/match/resultEntryShootout';
import type { TiebreakMode } from '../../../core/match';
import { buildValidMatches, type ValidMatchEntry } from '../../../hooks/engineMatchModel';
import { serverRulesFor } from '../../../hooks/engineServerRules';
import type { useMatchEngineContextOptional } from '../../match-engine/useMatchEngineContext';
import type { Tournament } from '../../../types/tournament';
import { reopenAllowedOf, type ReopenAllowedInput } from '../../../components/schedule/actionMenu/reopenAllowed';
import { leseNach } from './scheduleCorrection';

export interface KorrekturLage {
  knockout: boolean;
  regel: TiebreakMode;
  beideNichtAngetreten: boolean;
  /** Fehlt, wo „Wieder öffnen“ nicht erlaubt oder das Cockpit nicht erreichbar ist */
  wiederOeffnen?: () => void;
}

export interface KorrekturLageQuelle {
  lies: (matchId: string) => KorrekturLage;
  lade: (matchId: string) => Promise<KorrekturLage>;
}

export interface KorrekturLageInput {
  tournament: Tournament;
  engine: NonNullable<ReturnType<typeof useMatchEngineContextOptional>>['engine'] | undefined;
  onWiederOeffnen?: (matchId: string) => void;
  liveMatches?: ReopenAllowedInput['liveMatches'];
}

export function korrekturLageQuelle({ tournament, engine, onWiederOeffnen, liveMatches }: KorrekturLageInput): KorrekturLageQuelle {
  const entryOf = (matchId: string): ValidMatchEntry | undefined => buildValidMatches(tournament).find((entry) => entry.externalId === matchId);

  const lies = (matchId: string): KorrekturLage => {
    const rules = serverRulesFor(tournament, tournament.matches.find((match) => match.id === matchId));
    const entry = entryOf(matchId);
    const state = entry === undefined ? undefined : engine?.view(entry.matchId)?.result.state;
    return {
      knockout: rules.knockout,
      regel: state?.tiebreakMode ?? rules.tiebreak ?? 'shootout',
      beideNichtAngetreten: entry !== undefined && state !== undefined && doubleForfeitStands(state, entry.ctx),
    };
  };

  const lade = async (matchId: string): Promise<KorrekturLage> => {
    const entry = entryOf(matchId);
    if (entry === undefined || engine === undefined) {
      return lies(matchId);
    }
    try {
      await engine.ensureMatch(entry.matchId, entry.ctx, tournament.id);
      await leseNach(() => engine.catchUp(entry.matchId));
    } catch {
      return lies(matchId); // ohne Kopie bleibt „Wieder öffnen“ weg; Speichern prüft den Stand selbst
    }
    const erlaubt = onWiederOeffnen !== undefined && reopenAllowedOf(matchId, {
      matches: tournament.matches, liveMatches: liveMatches ?? new Map(), turnierSpiele: tournament.matches,
      engine: { view: (other) => engine.view(other.toLowerCase()), serverNow: () => engine.serverNow() },
    });
    return { ...lies(matchId), ...(erlaubt ? { wiederOeffnen: () => onWiederOeffnen(matchId) } : {}) };
  };

  return { lies, lade };
}
