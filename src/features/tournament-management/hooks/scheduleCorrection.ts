/**
 * Korrektur eines beendeten Spiels im Spielplan und im Cockpit (Zweig „beendet“ von `useScheduleResultEntry`, ausgelagert nach
 * Zuständigkeit wie `scheduleEndMatch.ts`): sperren, Stand abgleichen, Folgen vorwarnen, Grund erfragen, Korrektur senden.
 *  - @EK-063: derselbe Weg für Spielplan und Cockpit (ein Dialog).
 *  - @FU-082 / @EK-032: Maßstab ist der Stand beim Öffnen des Dialogs; Abweichung → nichts speichern, Hinweis mit neuem Stand.
 *  - @EK-015 / @EK-017: Hängen angepfiffene oder gespielte Folgespiele am Sieger, nennt der Grund-Dialog sie vor dem Speichern
 *    (`folgen`); bleibt der Sieger, steht dort nichts. Speichern bleibt möglich.
 *  - @EK-018 / @EK-065: Ein K.-o.-Spiel auf Unentschieden fragt vor dem Grund das Strafstoßergebnis ab (vorbelegt mit dem
 *    bisherigen), bietet bei Verlängerung/Golden Goal den Weg zurück zum Endstand und, wo erlaubt, „Wieder öffnen“ (@EK-066).
 *    Ausnahme @EK-067: beide nicht angetreten, 0:0 bleibt 0:0.
 *  - @EK-032: auch eine Änderung während einer Rückfrage speichert nichts; der neue Stand wird gezeigt.
 * Rein bis auf die übergebenen Abhängigkeiten (kein React).
 */
import type { TFunction } from 'i18next';
import { effectiveScoreFor, type MatchState, type TiebreakMode } from '../../../core/match';
import { doubleForfeitStands } from '../../../core/match/resultEntryShootout';
import type { MatchCommands } from '../../../core/match/client';
import { countingShootout } from '../../../core/match/client/cacheColumns';
import { binnenGrenze, NACHLESE_GRENZE_MS } from '../../../core/utils/serverGrenze';
import { koFolgenVorschau, type KoStand } from '../../../core/view';
import type { ValidMatchEntry } from '../../../hooks/engineMatchModel';
import type { Match, Tournament } from '../../../types/tournament';

export { NACHLESE_GRENZE_MS };

/**
 * @EK-033 / @EK-032: nach einer Rückfrage beim Server nachlesen, ohne die Korrektur daran zu hängen. Ohne Netz gar nicht, mit Netz
 * höchstens `NACHLESE_GRENZE_MS`; danach gilt der lokal bekannte Stand (eine veraltete Korrektur weist der Server über `basedOn` ab).
 * Eine spätere Antwort oder ein später Fehler bleibt ohne Folgen.
 */
export async function leseNach(nachlesen: () => Promise<void>): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }
  await binnenGrenze(nachlesen().catch(() => undefined));
}

/** Der angezeigte Stand beim Öffnen der Korrektur (Tore Team A : Tore Team B, dazu das geltende Strafstoßergebnis) */
export interface KnownScore {
  a: number;
  b: number;
  penalty?: { a: number; b: number };
}

const gleicherStand = (x: KnownScore, y: KnownScore): boolean => x.a === y.a && x.b === y.b && x.penalty?.a === y.penalty?.a && x.penalty?.b === y.penalty?.b;

/**
 * Der Korrekturdialog öffnet wieder: Stand inzwischen geändert (@EK-032, Hinweis mit Namen) oder zurück aus der Strafstoß-Abfrage
 * (@EK-018, ohne Hinweis). `now` = geltender Stand (Team A : Team B).
 */
export interface StaleInfo {
  /** Hinweis über dem Dialog; fehlt beim Weg zurück aus der Strafstoß-Abfrage */
  message?: string;
  now: KnownScore;
  /** nur beim Weg zurück aus der Strafstoß-Abfrage: die getippte Eingabe; der Dialog öffnet wieder damit statt mit dem alten Stand */
  eingabe?: KnownScore;
}

/** Zusatz der Strafstoß-Abfrage, wenn sie zu einer Korrektur gehört (@EK-018); beim Direkteintrag fehlt er. */
export interface KorrekturStrafstoss {
  /** Entscheidungsart dieses Spiels laut Turnierregel: bestimmt den Satz über der Eingabe */
  regel: TiebreakMode;
  /** „Wieder öffnen“ anbieten (@EK-066) */
  wiederOeffnenErlaubt: boolean;
  /** Weg zurück zum Endstand (nur bei Verlängerung/Golden Goal und wenn es einen Dialog zum Zurückkehren gibt) */
  zurueckMoeglich?: boolean;
  /** @EK-065: das bisherige Strafstoßergebnis (Heim, Gast) */
  vorbelegt?: { home: number; away: number };
  /** @EK-069: der Endstand bleibt – gespeichert wird nur ein geändertes Strafstoßergebnis */
  endstandUnveraendert?: boolean;
}

export interface ShootoutPromptData {
  kind: 'shootout';
  matchNumber: number;
  score: string;
  homeName: string;
  awayName: string;
  korrektur?: KorrekturStrafstoss;
}

/** Antworten der Strafstoß-Abfrage neben dem Ergebnis `'4:3'` und `null` (Abbruch). */
export const ANTWORT_WIEDER_OEFFNEN = 'reopen';
export const ANTWORT_ZURUECK = 'zurueck';

/** Antwort der Strafstoß-Abfrage `'4:3'` → Stand je Team (Heim = Team A). */
export const shootoutOf = (answer: string, teamAId: string, teamBId: string): Record<string, number> => {
  const [home, away] = answer.split(':').map(Number);
  return { [teamAId]: home, [teamBId]: away };
};

/** Rückfrage „Grund der Korrektur“, mit den Folgen für angepfiffene oder gespielte Folgespiele (@EK-015) */
export interface ReasonPromptData {
  kind: 'reason';
  matchNumber: number;
  before: string;
  after: string;
  /** Strafstoßergebnis zum bisherigen bzw. neuen Stand („4:3“), wo es eins gibt: eine geänderte Angabe steht vor dem Speichern da (B6.1) */
  beforeShootout?: string;
  afterShootout?: string;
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
  ask: (prompt: ReasonPromptData | ShootoutPromptData) => Promise<string | null>;
  /** Neuer Abgleich nach einer Rückfrage: der aktuelle Zustand (@EK-032), höchstens `NACHLESE_GRENZE_MS` lang (`leseNach`) */
  refresh: () => Promise<MatchState | undefined>;
  /** Entscheidungsart des Spiels laut Turnierregel */
  regel: TiebreakMode;
  /** „Wieder öffnen“: fehlt, wenn der Aufrufer nicht ins Cockpit führen kann; `erlaubt` = Regel D */
  wiederOeffnen?: { erlaubt: () => boolean; oeffne: () => void };
  warn: (message: string) => void;
  staleText: (entry: ValidMatchEntry, now: string) => Promise<string>;
  onStale?: (info: StaleInfo) => void;
  t: TFunction<'tournament'>;
}

const score = (a: number, b: number): string => `${a}:${b}`;

/** „1:1“ bzw. mit Strafstoßergebnis „1:1 (4:3 i. E.)“ -- die Form der Grund-Abfrage. */
export function standText(stand: KnownScore, t: TFunction<'tournament'>): string {
  const ergebnis = score(stand.a, stand.b);
  return stand.penalty === undefined ? ergebnis : `${ergebnis} (${score(stand.penalty.a, stand.penalty.b)} ${t('matchResult.penaltyShort')})`;
}

const KNOWN_ART = ['final', 'thirdPlace', 'fifthSixth', 'seventhEighth'] as const;

/** Stand samt geltendem Strafstoßergebnis (geleitet oder eingetragen) -- dieselbe Ableitung wie die gespeicherten Spalten. */
function standOf(state: MatchState, entry: ValidMatchEntry): KoStand {
  const { teamAId, teamBId } = entry.ctx;
  const penalty = countingShootout(state, entry.ctx);
  return { a: effectiveScoreFor(state, teamAId), b: effectiveScoreFor(state, teamBId), ...(penalty === undefined ? {} : { penalty }) };
}

/** Folgespiele, die schon laufen oder gespielt sind und durch die Korrektur einen anderen Sieger bekämen (@EK-015). */
function folgenZeilen(input: CorrectionInput, neu: KoStand): FolgenZeile[] {
  const { tournament, entry, state, t } = input;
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

/** Meldet, dass sich das Spiel inzwischen geändert hat: nichts speichern, neuen Stand zeigen (@FU-082, @EK-032). */
async function meldeVeraltet(input: CorrectionInput, state: MatchState): Promise<null> {
  const { entry, onStale } = input;
  const now = standOf(state, entry);
  const message = await input.staleText(entry, standText(now, input.t));
  if (onStale) {
    onStale({ message, now }); // @EK-032: der Dialog bleibt offen und zeigt den neuen Stand
  } else {
    input.warn(message);
  }
  return null;
}

/** Stellt eine Rückfrage; `null` = abgebrochen oder das Spiel hat sich währenddessen geändert. */
async function frage(input: CorrectionInput, prompt: ReasonPromptData | ShootoutPromptData): Promise<string | null> {
  const answer = await input.ask(prompt);
  if (!answer) {
    return null;
  }
  const nachher = await input.refresh();
  if (nachher && (nachher.lastScoreEventId !== input.state.lastScoreEventId || nachher.status !== input.state.status)) {
    return meldeVeraltet(input, nachher);
  }
  return answer;
}

/**
 * @EK-018: das Strafstoßergebnis einer Korrektur auf K.-o.-Gleichstand. `null` = nichts speichern (Abbruch, „Wieder öffnen“,
 * zurück zum Endstand, veralteter Stand).
 */
async function strafstossDerKorrektur(input: CorrectionInput): Promise<Record<string, number> | null> {
  const { entry, state, entered, regel, onStale, wiederOeffnen } = input;
  const stand = standOf(state, entry);
  const bisher = stand.penalty;
  const endstandUnveraendert = bisher !== undefined && stand.a === entered.home && stand.b === entered.away;
  const answer = await frage(input, {
    kind: 'shootout', matchNumber: entry.meta.number, score: score(entered.home, entered.away),
    homeName: entry.meta.homeTeam.name, awayName: entry.meta.awayTeam.name,
    korrektur: {
      regel,
      wiederOeffnenErlaubt: wiederOeffnen?.erlaubt() ?? false,
      zurueckMoeglich: regel !== 'shootout' && onStale !== undefined,
      ...(bisher === undefined ? {} : { vorbelegt: { home: bisher.a, away: bisher.b } }),
      ...(endstandUnveraendert ? { endstandUnveraendert } : {}),
    },
  });
  if (answer === null) {
    return null;
  }
  if (answer === ANTWORT_WIEDER_OEFFNEN) {
    wiederOeffnen?.oeffne(); // @EK-066: von der Korrektur wird nichts gespeichert
    return null;
  }
  if (answer === ANTWORT_ZURUECK) {
    onStale?.({ now: stand, eingabe: { a: entered.home, b: entered.away } });
    return null;
  }
  return shootoutOf(answer, entry.ctx.teamAId, entry.ctx.teamBId);
}

/** `null` = nichts gespeichert (Sperre, veralteter Stand, Abbruch); sonst die Kennung des gesendeten Eintrags. */
export async function correctFromSchedule(input: CorrectionInput): Promise<{ eventId: string | null } | null> {
  const { entry, state, entered, t } = input;
  if (input.lockFinishedResults) {
    input.warn(t('actions.matchAlreadyFinished'));
    return null;
  }
  const bisher = standOf(state, entry);
  // @FU-082: Maßstab ist der Stand beim Öffnen des Dialogs, den die Turnierleitung sah (`knownScore`, eingefroren) -- weder die beim
  // Absenden angezeigte Zahl noch die lokale Kopie, die frisch geöffnet leer oder alt sein kann (@EK-063, D12).
  const changed = input.knownScore !== undefined
    ? !gleicherStand(input.knownScore, bisher)
    : input.basedOn !== state.lastScoreEventId;
  if (changed) {
    return meldeVeraltet(input, state); // M-1: inzwischen geändert -- keine Rückfrage
  }
  const doubleForfeit = doubleForfeitStands(state, entry.ctx);
  let shootout: Record<string, number> | undefined;
  // @EK-067: beide nicht angetreten, 0:0 bleibt 0:0 -- ohne Strafstoßschießen
  if (input.knockout && entered.home === entered.away && !(doubleForfeit && entered.home === 0)) {
    const antwort = await strafstossDerKorrektur(input);
    if (antwort === null) {
      return null;
    }
    shootout = antwort;
  }
  const penalty = shootout === undefined ? undefined : { a: shootout[entry.ctx.teamAId], b: shootout[entry.ctx.teamBId] };
  const neu: KoStand = { a: entered.home, b: entered.away, ...(penalty === undefined ? {} : { penalty }) };
  // @EK-068: nach beantworteter Abfrage weder Endstand noch Strafstoßergebnis geändert -- nichts senden
  if (shootout !== undefined && gleicherStand(neu, bisher)) {
    return null;
  }
  const folgen = folgenZeilen(input, neu);
  const reason = await frage(input, {
    kind: 'reason', matchNumber: entry.meta.number, before: score(bisher.a, bisher.b), after: score(neu.a, neu.b),
    ...(bisher.penalty === undefined ? {} : { beforeShootout: score(bisher.penalty.a, bisher.penalty.b) }),
    ...(neu.penalty === undefined ? {} : { afterShootout: score(neu.penalty.a, neu.penalty.b) }),
    ...(folgen.length > 0 ? { folgen } : {}),
  });
  if (reason === null) {
    return null;
  }
  return { eventId: await input.commands.correct(entry.matchId, entry.ctx, input.actor, input.scores, reason, state.lastScoreEventId, {
    knockout: input.knockout, doubleForfeit, ...(shootout === undefined ? {} : { shootout }),
  }) };
}
