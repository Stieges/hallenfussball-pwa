/**
 * Sätze der Folgen-Hinweise (Plan B2b Abschnitt 5, K1): aus den Spalten, die `bracket_notices` wirklich trägt – Art, Seite,
 * `origin_team_id` (was die Herkunft jetzt ergibt; fehlt = kein Team mehr) und `current_team_id` (was dort steht bzw. stand).
 * Das frühere Herkunftsteam steht nirgends und kommt deshalb in keinem Satz vor. Dazu kommen aus dem Turnier: Name des Spiels,
 * Stand des Folgespiels (läuft/gespielt) und die Herkunft der Seite (Spielergebnis oder Gruppenplatz, wie im Spielplan).
 * Wortlaut an @TM-073 angelehnt („… neu angesetzt werden müsste“). Fehlt das Spiel oder die Herkunft, steht ein neutraler Satz
 * statt eines falschen. Rein bis auf das übergebene `t`; Texte in `tournament:folgenhinweis.*`.
 */
import type { Match, Tournament } from '../../../types/tournament';
import type { SlotSource } from '../../../core/models/schemas/MatchSlotSchema';
import type { FolgenHinweis } from '../../../core/repositories/bracketNoticesCloud';
import { matchLabelText, slotLabel } from '../../../core/view/originText';

export type HinweisT = (key: string, options?: Record<string, unknown>) => string;
export type TournamentForHinweis = Pick<Tournament, 'id' | 'teams' | 'matches' | 'groups'>;

export interface HinweisBeschreibung {
  /** „Finale“, „Spiel um Platz 3“, „Spiel 7“; ohne Spiel „Folgespiel“. */
  spiel: string;
  /** „Heimseite“ / „Gastseite“. */
  seite: string;
  satz: string;
}

const FINAL_TYPES = ['final', 'thirdPlace', 'fifthSixth', 'seventhEighth'] as const;

/** Name eines Spiels für Listen und Sätze (auch vom Abschluss genutzt): Endspiel-Art, sonst Bezeichnung, sonst Nummer. */
export function folgenSpielName(match: Pick<Match, 'finalType' | 'label' | 'matchNumber'> | undefined, t: HinweisT): string {
  if (match === undefined) {
    return t('tournament:folgenhinweis.spielUnbekannt');
  }
  const finalType = FINAL_TYPES.find((known) => known === match.finalType);
  if (finalType !== undefined) {
    return t(`tournament:finals.labels.${finalType}`);
  }
  if (match.label !== undefined && match.label !== '') {
    return matchLabelText(match.label);
  }
  return match.matchNumber === undefined ? t('tournament:folgenhinweis.spielUnbekannt') : t('tournament:finish.item.match', { number: match.matchNumber });
}

/** „im Finale“ / „im Spiel 16“; Englisch mit Artikel nur bei Endspiel-Arten („in the Final“), sonst „in Game 16“. */
export function folgenImSpiel(match: Pick<Match, 'finalType' | 'label' | 'matchNumber'> | undefined, t: HinweisT): string {
  const spiel = folgenSpielName(match, t);
  const art = match !== undefined && FINAL_TYPES.some((known) => known === match.finalType);
  return t(art || match === undefined ? 'tournament:folgenhinweis.im' : 'tournament:folgenhinweis.imOhneArtikel', { spiel });
}

/**
 * Zeile im Abschluss (@LZ-029): „DJK Berg statt FC Nord im Finale“ – was die Herkunft jetzt ergibt statt dessen, was dort steht.
 * Nur bildbar, wenn beide Teams bekannt sind; sonst `null` (der Aufrufer nimmt den neutralen Satz). Das frühere Herkunftsteam
 * speichert `bracket_notices` nicht (Planreview K1).
 */
export function abschlussTeamsSatz(hinweis: FolgenHinweis, tournament: TournamentForHinweis, t: HinweisT): string | null {
  const find = (teamId: string | undefined) => (teamId === undefined ? undefined : tournament.teams.find((team) => team.id.toLowerCase() === teamId.toLowerCase()));
  const neu = find(hinweis.originTeamId);
  const aktuell = find(hinweis.currentTeamId);
  const match = tournament.matches.find((candidate) => candidate.id.toLowerCase() === hinweis.matchId.toLowerCase());
  if (neu === undefined || aktuell === undefined || match === undefined) {
    return null;
  }
  return t('tournament:finish.item.noticeOpenTeams', { neu: neu.name, aktuell: aktuell.name, im: folgenImSpiel(match, t) });
}

function sourceOf(match: Match, side: 'A' | 'B'): SlotSource | undefined {
  const origin = side === 'A' ? match.originA : match.originB;
  if (origin !== undefined) {
    return origin;
  }
  const slot = side === 'A' ? match.slotA : match.slotB;
  return slot.kind === 'pending' ? slot.source : slot.resolvedFrom;
}

export function describeFolgenHinweis(hinweis: FolgenHinweis, tournament: TournamentForHinweis, t: HinweisT): HinweisBeschreibung {
  const match = tournament.matches.find((candidate) => candidate.id.toLowerCase() === hinweis.matchId.toLowerCase());
  const spiel = folgenSpielName(match, t);
  const seite = t(`tournament:folgenhinweis.seite.${hinweis.side}`);
  const neutral = { spiel, seite, satz: t('tournament:folgenhinweis.satz.neutral') };
  if (match === undefined) {
    return neutral;
  }
  const name = (teamId: string | undefined): string => {
    const team = teamId === undefined ? undefined : tournament.teams.find((candidate) => candidate.id.toLowerCase() === teamId.toLowerCase());
    return team === undefined ? t('tournament:folgenhinweis.teamUnbekannt') : team.name;
  };
  const source = sourceOf(match, hinweis.side);
  const herkunft = source === undefined ? undefined : slotLabel({ kind: 'pending', source }, { teams: tournament.teams, matches: tournament.matches, groups: tournament.groups });
  const werte = {
    im: folgenImSpiel(match, t),
    aktuell: name(hinweis.currentTeamId),
    neu: name(hinweis.originTeamId),
    herkunft: herkunft ?? '',
  };
  const keinSieger = hinweis.originTeamId === undefined;
  // „läuft bereits“ nur bei laufendem/pausiertem, „gespielt“ nur bei beendetem Folgespiel; sonst (z. B. zurückgesetzt) neutral
  const stand = match.matchStatus === 'finished' ? 'beendet' : match.matchStatus === 'running' || match.matchStatus === 'paused' ? 'laeuft' : null;
  let key: string;
  switch (hinweis.kind) {
    case 'started_follow_up':
      if (stand === null) {
        return neutral;
      }
      key = `${keinSieger ? 'startedKein' : 'startedNeu'}.${stand}`;
      break;
    case 'manual_kept':
      key = keinSieger ? 'handKein' : 'handNeu';
      break;
    case 'released':
      key = 'offen';
      break;
  }
  const brauchtHerkunft = keinSieger || hinweis.kind === 'released';
  if (brauchtHerkunft && herkunft === undefined) {
    return neutral;
  }
  return { spiel, seite, satz: t(`tournament:folgenhinweis.satz.${key}`, werte) };
}
