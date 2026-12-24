/**
 * Korrektur eines beendeten Spiels im Spielplan und im Cockpit (Zweig „beendet“ von `useScheduleResultEntry`, ausgelagert nach
 * Zuständigkeit wie `scheduleEndMatch.ts`): sperren, Stand abgleichen, Folgen vorwarnen, Grund erfragen, Korrektur senden.
 *  - @EK-063: derselbe Weg für Spielplan und Cockpit (ein Dialog).
 *  - @FU-082 / @EK-032: Maßstab ist der Stand beim Öffnen des Dialogs; Abweichung → nichts speichern, Hinweis mit neuem Stand.
 *  - @EK-015 / @EK-017: Hängen angepfiffene oder gespielte Folgespiele am Sieger, nennt der Grund-Dialog sie vor dem Speichern
 *    (`folgen`); bleibt der Sieger, steht dort nichts. Speichern bleibt möglich.
 *  - @EK-018 (Zwischenschutz, T3a): Ein K.-o.-Spiel auf Unentschieden zu korrigieren weist das Gerät ab -- das Strafstoßergebnis
 *    in der Korrektur folgt mit dem Server-Update; bis dahin schützt diese Sperre vor einem Remis ohne Sieger.
 * Rein bis auf die übergebenen Abhängigkeiten (kein React).
 */
import type { TFunction } from 'i18next';
import { effectiveScoreFor, enteredShootoutStatus, type MatchState } from '../../../core/match';
import { doubleForfeitStands } from '../../../core/match/resultEntryShootout';
import type { MatchCommands } from '../../../core/match/client';
import { koFolgenVorschau, type KoStand } from '../../../core/view';
import type { ValidMatchEntry } from '../../../hooks/engineMatchModel';
import type { Match, Tournament } from '../../../types/tournament';

/** Der angezeigte Stand beim Öffnen der Korrektur (Tore Team A : Tore Team B, ohne Strafstoßschießen) */
export interface KnownScore {
  a: number;
  b: number;
}

/** Der Stand hat sich seit dem Öffnen der Korrektur geändert (@EK-032): Hinweis mit Namen und der neue Stand (Team A : Team B). */
export interface StaleInfo {
  message: string;
  now: KnownScore;
  /** nur beim Zwischenschutz (T3a): die getippte Eingabe; der Dialog öffnet wieder damit statt mit dem alten Stand */
  eingabe?: KnownScore;
}

/** Rückfrage „Grund der Korrektur“, mit den Folgen für angepfiffene oder gespielte Folgespiele (@EK-015) */
export interface ReasonPromptData {
  kind: 'reason';
  matchNumber: number;
  before: string;
  after: string;
  folgen?: FolgenZeile[];
}

/** Eine Zeile des Warnblocks: „Finale (Spiel 14): SG Mitte käme statt FC Nord“, mit Stand des Folgespiels. */
export interface FolgenZeile {
  /** eindeutige Kennung (Folgespiel und Seite) */
  key: string;
  label: string;
  neu: string;
  bisher: string;
  status: 'running' | 'finished';
}

export interface CorrectionInput {
  tournament: Tournament;
  entry: ValidMatchEntry;
  state: MatchState;
  commands: Pick<MatchCommands, 'correct'>;
  actor: Parameters<MatchCommands['correct']>[2];
  scores: Record<string, number>;
  /** das korrigierte Ergebnis (Heim, Gast) */
  entered: { home: number; away: number };
  knockout: boolean;
  lockFinishedResults: boolean;
  knownScore?: KnownScore;
  /** Stand beim Absenden vor dem Abgleich (für die Prüfung ohne `knownScore`) */
  basedOn: string | null;
  ask: (prompt: ReasonPromptData) => Promise<string | null>;
  warn: (message: string) => void;
  staleText: (entry: ValidMatchEntry, now: string) => Promise<string>;
  onStale?: (info: StaleInfo) => void;
  t: TFunction<'tournament'>;
}

const score = (a: number, b: number): string => `${a}:${b}`;

const KNOWN_ART = ['final', 'thirdPlace', 'fifthSixth', 'seventhEighth'] as const;

function standOf(state: MatchState, entry: ValidMatchEntry): KoStand {
  const { teamAId, teamBId } = entry.ctx;
  const shootout = enteredShootoutStatus(state, entry.ctx);
  const penalty = shootout?.kind === 'counts' ? { a: shootout.shootout[teamAId] ?? 0, b: shootout.shootout[teamBId] ?? 0 } : undefined;
  return { a: effectiveScoreFor(state, teamAId), b: effectiveScoreFor(state, teamBId), ...(penalty === undefined ? {} : { penalty }) };
}

/** Folgespiele, die schon laufen oder gespielt sind und durch die Korrektur einen anderen Sieger bekämen (@EK-015). */
function folgenZeilen(input: CorrectionInput): FolgenZeile[] {
  const { tournament, entry, state, entered, t } = input;
  const neu: KoStand = { a: entered.home, b: entered.away };
  // geschützte Leerzeichen: ein Teamname bricht nicht zwischen „FC“ und „Nord“ um
  const teamName = (id: string): string => (tournament.teams.find((team) => team.id === id)?.name ?? '').replace(/ /g, '\u00A0');
  const label = (art: Match['finalType'] | null | undefined, number: number | null): string => {
    const base = t(`finals.labels.${art !== null && art !== undefined && KNOWN_ART.includes(art) ? art : 'finalMatch'}`);
    return number === null ? base : t('schedule.resultEntry.folgenSpiel', { spiel: base, number });
  };
  return koFolgenVorschau(tournament, entry.externalId, standOf(state, entry), neu).flatMap((folge) => (
    folge.status === 'scheduled'
      ? []
      : [{ key: `${folge.folgespielId}-${folge.seite}`, label: label(folge.art, folge.matchNumber), neu: teamName(folge.neuTeamId), bisher: teamName(folge.bisherTeamId), status: folge.status }]
  ));
}

/** `null` = nichts gespeichert (Sperre, veralteter Stand, Abbruch); sonst die Kennung des gesendeten Eintrags. */
export async function correctFromSchedule(input: CorrectionInput): Promise<{ eventId: string | null } | null> {
  const { entry, state, entered, t, onStale } = input;
  if (input.lockFinishedResults) {
    input.warn(t('actions.matchAlreadyFinished'));
    return null;
  }
  const currentA = effectiveScoreFor(state, entry.ctx.teamAId);
  const currentB = effectiveScoreFor(state, entry.ctx.teamBId);
  const before = score(currentA, currentB);
  // @FU-082: Maßstab ist der Stand beim Öffnen des Dialogs, den die Turnierleitung sah (`knownScore`, eingefroren) -- weder die beim
  // Absenden angezeigte Zahl noch die lokale Kopie, die frisch geöffnet leer oder alt sein kann (@EK-063, D12).
  const changed = input.knownScore !== undefined
    ? input.knownScore.a !== currentA || input.knownScore.b !== currentB
    : input.basedOn !== state.lastScoreEventId;
  if (changed) {
    const message = await input.staleText(entry, before); // M-1: inzwischen geändert -- keine Rückfrage
    if (onStale) {
      onStale({ message, now: { a: currentA, b: currentB } }); // @EK-032: der Dialog bleibt offen und zeigt den neuen Stand
    } else {
      input.warn(message);
    }
    return null;
  }
  if (input.knockout && entered.home === entered.away) {
    // @EK-018 (Zwischenschutz T3a): ein K.-o.-Spiel braucht einen Sieger. Im Dialog (Cockpit, „Ergebnis korrigieren“) öffnet er wieder, zeigt den
    // Hinweis wie bei „Stand veraltet“ und trägt die getippte Eingabe (`eingabe`) wieder ein, der Stand „bisher“ bleibt unverändert;
    // ohne Dialog (Eingabefeld im Spielplan) ein Hinweis am Rand.
    const message = t('schedule.resultEntry.koDrawBlocked');
    if (onStale) {
      onStale({ message, now: { a: currentA, b: currentB }, eingabe: { a: entered.home, b: entered.away } });
    } else {
      input.warn(message);
    }
    return null;
  }
  const folgen = folgenZeilen(input);
  const reason = await input.ask({
    kind: 'reason', matchNumber: entry.meta.number, before, after: score(entered.home, entered.away), ...(folgen.length > 0 ? { folgen } : {}),
  });
  if (!reason) {
    return null;
  }
  return { eventId: await input.commands.correct(entry.matchId, entry.ctx, input.actor, input.scores, reason, state.lastScoreEventId, {
    knockout: input.knockout, doubleForfeit: doubleForfeitStands(state, entry.ctx),
  }) };
}
