/**
 * MatchCommands (C3a-2a, RC1/2.1): baut `EngineEvent`s fuer die PC14-Aktionen (Anpfiff, Pause/
 * Weiter, Tor, Karten, Zeitstrafe, Foul, Wechsel, Abpfiff), prueft **lokal vor** (`applyEvent`
 * gegen die aktuelle Ansicht -- ungueltig -> `MatchCommandRejectedError`, nichts gespeichert),
 * schreibt **zuerst** in den Store (`addPending`, Gast: `addConfirmedLocal`) und **dann**
 * `sender.kick(matchId)`. `LocalStoreFullError` (aus `store.addPending`) laeuft ungefangen durch
 * (typisiert, W6 faengt sie im Hook).
 *
 * Framework-frei (LAYERING core/hooks) -- Akteursklasse (Rollenaufloesung, V6/K1) und Regeln
 * (`serverRules`) bestimmt die aufrufende Seite (Hook) und uebergibt sie hier nur.
 *
 * @see .superpowers/sdd/2026-09-26-pr-c-ausgang/task-C3a-brief.md (v2 Nachtrag, 2.1)
 */
import type { DetailField } from '../details';
import { ERROR_CODES, type Actor, type EngineEvent, type ErrorCode, type MatchContext, type MatchRules } from '../types';
import type { MatchEngineView } from './MatchEngine';
import { definedFields, splitFirstTap, timingClock } from './matchCommandStamp';
import { buildEvents, skipSpec, storeEvents, UNSKIP_SPEC } from './matchCommandsSkip';
import { correctionCommand, forfeitEntrySpec, resultEntryCommand } from '../resultEntryShootout';
import type {
  AmendFields,
  CardOptions,
  CommandSpec,
  CommandTiming,
  FoulOptions,
  GoalOptions,
  SubstitutionOptions,
  TeamScores,
  TiebreakChoice,
  TimePenaltyOptions,
} from './matchCommandTypes';
import { matchStartCommand, type StartKit } from './matchStartCommand';
import type { FortsetzenMerker } from './fortsetzenKorrektur';
import { PendingEntries } from './pendingEntries';
import { isRetractableType, undoTarget } from './retractTargets';
export type { AmendFields, CardOptions, CommandTiming, FoulOptions, GoalOptions, SubstitutionOptions, TeamScores, TiebreakChoice, TimePenaltyOptions } from './matchCommandTypes';

export interface MatchCommandsEngine {
  view(matchId: string): MatchEngineView | null;
  serverNow(): number;
  /** m7/RC1: Store wurde extern beschrieben -- Kopie neu einlesen + Aufrufer benachrichtigen. */
  notifyStoreChange(matchId: string): Promise<void>;
}

export interface MatchCommandsStore {
  addPending(accountId: string, matchId: string, event: EngineEvent): Promise<void>;
  addConfirmedLocal(accountId: string, matchId: string, event: EngineEvent): Promise<void>;
  /** B-07a: Stapel (>= 2 Eintraege) in EINER Transaktion -- nie ein halber Stapel (R12). */
  addPendingBatch(accountId: string, matchId: string, events: readonly EngineEvent[]): Promise<void>;
  addConfirmedLocalBatch(accountId: string, matchId: string, events: readonly EngineEvent[]): Promise<void>;
  /** @SL-147 (`fortsetzenKorrektur.ts`): nur mit Konto, ein Gast wartet nie. */
  merkeFortsetzen?(accountId: string, matchId: string, merker: FortsetzenMerker): Promise<void>;
}

export interface MatchCommandsSender {
  kick(matchId?: string): Promise<void>;
}

export interface MatchCommandsDeps {
  engine: MatchCommandsEngine;
  store: MatchCommandsStore;
  sender: MatchCommandsSender;
  /** V14: Gast (`'guest'`) schreibt sofort `confirmed`, kein Sender. */
  accountId: string;
}

/** RC1: die lokale Vorpruefung (`applyEvent`) hat das Ereignis abgelehnt -- nichts gespeichert. */
export class MatchCommandRejectedError extends Error {
  constructor(
    public readonly code: ErrorCode,
    public readonly detail?: unknown,
  ) {
    super(`Lokale Vorpruefung: Ereignis nicht zulaessig (${code})`);
    this.name = 'MatchCommandRejectedError';
  }
}

/** PR-7 (@SL-262): der zuletzt eingereihte Eintrag wurde nicht gespeichert -- „Rückgängig“ nimmt nichts zurück (nie einen älteren). */
export class PendingEntryNotSavedError extends Error {
  constructor(public readonly cause?: unknown) {
    super('Der zuletzt eingereihte Eintrag wurde nicht gespeichert');
    this.name = 'PendingEntryNotSavedError';
  }
}

/** PR-7: Ergebnis von `retractLatest` -- der Rücknahme-Eintrag und das, was er zurücknimmt. */
export interface RetractLatestResult {
  id: string;
  targetId: string;
  reason?: undefined;
}

/**
 * @SL-273 / @SL-274: „Rückgängig“ hat bewusst nichts zurückgenommen, und der Grund ist unterscheidbar.
 * `noEntry`: der wartende Befehl endete ohne neuen Eintrag (noop). `alreadyRetracted`: der wartende Eintrag war schon über Minus zurückgenommen.
 */
export interface RetractLatestSkipped {
  reason: 'noEntry' | 'alreadyRetracted';
  id?: undefined;
  targetId?: undefined;
}

/**
 * Befehle liefern die ID des gespeicherten Eintrags (S4/R4), `null`, wenn nichts gespeichert
 * wurde (noop). Eine Ablehnung wirft `MatchCommandRejectedError`.
 */
export type CommandResult = Promise<string | null>;

export class MatchCommands {
  /** A-08b3 (B1, @FU-070): letzter Aufruf je Spiel -- neue Aufrufe warten darauf. */
  private readonly chains = new Map<string, Promise<void>>();
  /** PR-7 (Entscheidung E): zuletzt eingereihter, noch nicht fertiger Eintrag je Spiel -- Ziel von `retractLatest`. */
  private readonly pending = new PendingEntries();

  constructor(private readonly deps: MatchCommandsDeps) {}

  start(matchId: string, ctx: MatchContext, actor: Actor, rules: MatchRules, kit?: StartKit): CommandResult {
    const built = matchStartCommand(rules, kit); // A-30a (@SL-137, @W3-028): getragene Farben fahren im Anpfiff mit
    return built.ok ? this.submit(matchId, ctx, actor, built.spec) : Promise.reject(new MatchCommandRejectedError(built.code, built.detail));
  }

  pause(matchId: string, ctx: MatchContext, actor: Actor): CommandResult {
    return this.submit(matchId, ctx, actor, { type: 'PAUSE', teamId: null, payload: {} });
  }

  resume(matchId: string, ctx: MatchContext, actor: Actor): CommandResult {
    return this.submit(matchId, ctx, actor, { type: 'RESUME', teamId: null, payload: {} });
  }

  /** B-07: `timing` nur fuer das automatische Ende an der exakten Grenze (§ B-08b). */
  finish(matchId: string, ctx: MatchContext, actor: Actor, timing?: CommandTiming): CommandResult {
    return this.submit(matchId, ctx, actor, { type: 'MATCH_END', teamId: null, payload: {}, clock: timingClock(timing) });
  }

  /** B-07: Abschnittsende (nicht im letzten Abschnitt -> abgelehnt `{reason: 'LAST_SECTION'}`). */
  endSection(matchId: string, ctx: MatchContext, actor: Actor, timing?: CommandTiming): CommandResult {
    return this.submit(matchId, ctx, actor, { type: 'SECTION_END', teamId: null, payload: {}, clock: timingClock(timing) });
  }

  startSection(matchId: string, ctx: MatchContext, actor: Actor): CommandResult {
    return this.submit(matchId, ctx, actor, { type: 'SECTION_START', teamId: null, payload: {} });
  }

  /** B-07: Uhr auf `clockMs` stellen; `previousClockMs` bleibt in der Roh-Payload (Muster `substitution`). */
  adjustClock(matchId: string, ctx: MatchContext, actor: Actor, clockMs: number, previousClockMs: number): CommandResult {
    return this.submit(matchId, ctx, actor, {
      type: 'CLOCK_ADJUST',
      teamId: null,
      payload: { previousClockMs },
      clock: { kind: 'set', clockMs, previousClockMs },
    });
  }

  chooseTiebreak(matchId: string, ctx: MatchContext, actor: Actor, choice: TiebreakChoice): CommandResult {
    return this.submit(matchId, ctx, actor, { type: 'TIEBREAK_CHOICE', teamId: null, payload: { choice } });
  }

  recordShot(
    matchId: string,
    ctx: MatchContext,
    actor: Actor,
    teamId: string,
    scored: boolean,
    shooterNumber?: number,
  ): CommandResult {
    return this.submit(matchId, ctx, actor, {
      type: 'SHOOTOUT_KICK',
      teamId,
      payload: definedFields({ scored, shooterNumber }),
    });
  }

  endShootout(matchId: string, ctx: MatchContext, actor: Actor): CommandResult {
    return this.submit(matchId, ctx, actor, { type: 'SHOOTOUT_END', teamId: null, payload: {} });
  }

  /**
   * `reason`: der Grund des späten „Wieder öffnen“ der Turnierleitung (@FU-133); er bleibt als Zusatzfeld in der Roh-Payload (wie `previousClockMs`
   * bei `adjustClock`), Rechenfunktion und Datenbank ignorieren ihn, er steht im gespeicherten Eintrag. Ohne Grund (Fortsetzen ≤ 30 s, Wertung zurücknehmen) bleibt die Payload leer.
   */
  reopen(matchId: string, ctx: MatchContext, actor: Actor, timing?: CommandTiming, reason?: string): CommandResult {
    return this.submit(matchId, ctx, actor, { type: 'REOPEN', teamId: null, payload: reason === undefined ? {} : { reason }, clock: timingClock(timing) });
  }

  /** B-07 (@FU-080): Ergebnis direkt eintragen; auf laufendem Spiel abgelehnt (@FU-081). A-25a (@FU-094): Strafstoß, K.-o.-Regel wie am Server. */
  enterResult(matchId: string, ctx: MatchContext, actor: Actor, scores: TeamScores, shootout: TeamScores | undefined, knockout: boolean): CommandResult {
    const built = resultEntryCommand(knockout, scores, shootout);
    return built.ok ? this.submit(matchId, ctx, actor, built.spec) : Promise.reject(new MatchCommandRejectedError(built.code, built.detail));
  }

  /**
   * Spiel beenden (@FU-112, @FU-114, @FU-116): Abpfiff und Ergebnis in EINEM Eintrag (RESULT_ENTRY aus einem angepfiffenen
   * Zustand, nur Leitung); `basedOn` = letzter Spielstand-Eintrag, den die Turnierleitung kannte (sonst STALE_BASE).
   */
  endWithResult(matchId: string, ctx: MatchContext, actor: Actor, scores: TeamScores, shootout: TeamScores | undefined, knockout: boolean, basedOn: string | null): CommandResult {
    const built = resultEntryCommand(knockout, scores, shootout);
    return built.ok
      ? this.submit(matchId, ctx, actor, { ...built.spec, payload: { ...built.spec.payload, basedOn } })
      : Promise.reject(new MatchCommandRejectedError(built.code, built.detail));
  }

  /**
   * B-12 (@W2A-022, @W2A-024): „nicht angetreten“ -- Wertung als Ergebniseintrag mit `forfeit.absent`; nur Leitung und nur
   * aus `scheduled` (@FU-119, wie am Server). Eine Wertung braucht nie ein Strafstoßergebnis, auch im K.-o. nicht.
   * Zurücknehmen: `reopen` (@W2A-026).
   */
  forfeit(matchId: string, ctx: MatchContext, actor: Actor, absent: 'A' | 'B' | 'both', result: { a: number; b: number }): CommandResult {
    return this.submit(matchId, ctx, actor, forfeitEntrySpec(ctx, absent, result));
  }

  /** B-07a (@FU-089): Spiel absetzen/ueberspringen -- nur Leitung, nur im Zustand `scheduled`. */
  skip(matchId: string, ctx: MatchContext, actor: Actor, reason?: string): CommandResult {
    return this.submit(matchId, ctx, actor, skipSpec(reason));
  }

  /** B-07a (@FU-071): wieder einplanen -- nur Leitung. */
  unskip(matchId: string, ctx: MatchContext, actor: Actor): CommandResult {
    return this.submit(matchId, ctx, actor, UNSKIP_SPEC);
  }

  /** B-07a (@FU-093): abgesetztes Spiel wieder einplanen UND Ergebnis eintragen -- ein Stapel (R12). A-08f3e4 Teil K (@FU-097): Strafstoß wie `enterResult`. */
  unskipAndEnterResult(matchId: string, ctx: MatchContext, actor: Actor, scores: TeamScores, shootout?: TeamScores, knockout = false): CommandResult {
    const built = resultEntryCommand(knockout, scores, shootout);
    return built.ok ? this.submit(matchId, ctx, actor, UNSKIP_SPEC, built.spec) : Promise.reject(new MatchCommandRejectedError(built.code, built.detail));
  }

  /** Korrektur eines beendeten Spiels. @EK-018/@EK-064: Strafstoßergebnis und K.-o.-Regel wie am Server (`correctionCommand`). */
  correct(
    matchId: string,
    ctx: MatchContext,
    actor: Actor,
    scores: TeamScores,
    reason: string,
    basedOn: string | null,
    rule: { knockout: boolean; shootout?: TeamScores; doubleForfeit?: boolean },
  ): CommandResult {
    const built = correctionCommand(rule.knockout, scores, reason, basedOn, rule.shootout, rule.doubleForfeit);
    return built.ok ? this.submit(matchId, ctx, actor, built.spec) : Promise.reject(new MatchCommandRejectedError(built.code, built.detail));
  }

  /** PC14: nur `+1` (Rueckgaengig/Minus -> RETRACT, `retract`, C3b-1). `own`: Eigentor (OWN_GOAL, K5/K-Regeln). */
  goal(matchId: string, ctx: MatchContext, actor: Actor, teamId: string, own: boolean, options?: GoalOptions): CommandResult {
    return this.submit(matchId, ctx, actor, { type: own ? 'OWN_GOAL' : 'GOAL', teamId, ...splitFirstTap(options) });
  }

  /**
   * @SL-022: aus dem gezählten Tor wird ein Eigentor -- Rücknahme und OWN_GOAL als EIN Stapel (R12): scheitert einer, ist
   * nichts gespeichert. `teamId` ist das Team, das das Eigentor schoss; OWN_GOAL folgt unmittelbar auf RETRACT (@SL-191).
   */
  replaceWithOwnGoal(matchId: string, ctx: MatchContext, actor: Actor, targetId: string, teamId: string, options?: GoalOptions): CommandResult {
    return this.submit(
      matchId, ctx, actor,
      { type: 'RETRACT', teamId: null, payload: {}, targetId },
      { type: 'OWN_GOAL', teamId, ...splitFirstTap(options) },
    );
  }

  card(
    matchId: string,
    ctx: MatchContext,
    actor: Actor,
    teamId: string,
    cardType: 'YELLOW_CARD' | 'YELLOW_RED_CARD' | 'RED_CARD',
    options?: CardOptions,
  ): CommandResult {
    return this.submit(matchId, ctx, actor, { type: cardType, teamId, ...splitFirstTap(options) });
  }

  timePenalty(matchId: string, ctx: MatchContext, actor: Actor, teamId: string, options?: TimePenaltyOptions): CommandResult {
    return this.submit(matchId, ctx, actor, { type: 'TIME_PENALTY', teamId, ...splitFirstTap(options) });
  }

  foul(matchId: string, ctx: MatchContext, actor: Actor, teamId: string, options?: FoulOptions): CommandResult {
    return this.submit(matchId, ctx, actor, { type: 'FOUL', teamId, payload: definedFields({ ...options }) });
  }

  /** K5: `playersIn`/`playersOut` unveraendert in die Payload (Schema strippt sie bei der
   * Vorpruefung, `event.payload` selbst bleibt aber vollstaendig -- `toRuntimeEvents` liest sie
   * aus der Roh-Payload). */
  substitution(
    matchId: string,
    ctx: MatchContext,
    actor: Actor,
    teamId: string,
    options?: SubstitutionOptions,
  ): CommandResult {
    return this.submit(matchId, ctx, actor, { type: 'SUBSTITUTION', teamId, payload: definedFields({ ...options }) });
  }

  /** C3b-1: nimmt ein angenommenes Ereignis zurueck (RETRACT, `teamId` null, Ziel in `targetId`). */
  retract(matchId: string, ctx: MatchContext, actor: Actor, targetId: string): CommandResult {
    return this.submit(matchId, ctx, actor, { type: 'RETRACT', teamId: null, payload: {}, targetId });
  }

  /**
   * PR-7 (Entscheidung E, @SL-260 bis @SL-262): „Rückgängig“ wartet in der Kette. Ziel ist der zuletzt eingereihte
   * Eintrag, aufgelöst NACH dessen Speichern; scheitert er, wird nichts zurückgenommen (`PendingEntryNotSavedError`,
   * nie ein älterer Eintrag). Wartet nichts, gilt der letzte zurücknehmbare Eintrag der frischen Ansicht (`undoTarget`,
   * nie Pause, Halbzeit oder Abpfiff). `null`: es gibt nichts zurückzunehmen.
   * @SL-273: endet der wartende Befehl ohne Eintrag, wird nichts zurückgenommen (`reason: 'noEntry'`, nie ein älterer Eintrag).
   * @SL-274: ist der wartende Eintrag schon zurückgenommen, wird nichts weiter zurückgenommen (`reason: 'alreadyRetracted'`).
   */
  retractLatest(matchId: string, ctx: MatchContext, actor: Actor): Promise<RetractLatestResult | RetractLatestSkipped | null> {
    const waiting = this.pending.waiting(ctx.matchId);
    const rejectionEndsWithoutEntry = this.pending.rejectionEndsWithoutEntry(ctx.matchId);
    return this.enqueue(ctx.matchId, async () => {
      let targetId: string | null = null;
      if (waiting) {
        try {
          targetId = await waiting;
        } catch (error) {
          if (rejectionEndsWithoutEntry && error instanceof MatchCommandRejectedError && error.code === ERROR_CODES.INVALID_TRANSITION) {
            return { reason: 'noEntry' };
          }
          throw new PendingEntryNotSavedError(error);
        }
        if (targetId === null) {
          return { reason: 'noEntry' };
        }
        const waitingView = this.deps.engine.view(matchId);
        if (waitingView?.result.state.retracted.includes(targetId)) {
          return { reason: 'alreadyRetracted' };
        }
        // Ein wartender Abpfiff ist nie Ziel (nur zurücknehmbare Arten): es gilt wie ohne Wartenden der letzte zurücknehmbare Eintrag.
        const waitedType = waitingView?.log.find((event) => event.id === targetId)?.type;
        if (waitedType !== undefined && !isRetractableType(waitedType)) {
          targetId = null;
        }
      }
      if (targetId === null) {
        const view = this.deps.engine.view(matchId);
        if (!view) {
          throw new Error(`MatchCommands: keine lokale Kopie fuer Spiel ${matchId}`);
        }
        const input = { state: view.result.state, log: view.log, ctx, actor, at: this.deps.engine.serverNow() };
        targetId = undoTarget(input).target?.id ?? null;
      }
      if (targetId === null) {
        return null;
      }
      const id = await this.submitNow(matchId, ctx, actor, [{ type: 'RETRACT', teamId: null, payload: {}, targetId }]);
      return id === null ? null : { id, targetId };
    });
  }

  /** PR-7: wartet ein Eintrag dieses Spiels noch auf das Speichern? (Anzeige „Rückgängig“ bleibt dann bedienbar.) */
  hasWaitingEntry(matchId: string): boolean {
    return this.pending.has(matchId);
  }

  /** PR-7: Anzeigen melden sich an (`useSyncExternalStore`); liefert die Abmeldung. */
  subscribeWaiting(listener: () => void): () => void {
    return this.pending.subscribe(listener);
  }

  /** C3b-1 (G10): AMEND sendet nur geaenderte Felder; `clear` nur, wenn nicht leer. */
  amend(
    matchId: string,
    ctx: MatchContext,
    actor: Actor,
    targetId: string,
    fields: AmendFields,
    clear: readonly DetailField[],
  ): CommandResult {
    const payload: Record<string, unknown> = definedFields({ ...fields });
    if (clear.length > 0) {
      payload.clear = [...clear];
    }
    return this.submit(matchId, ctx, actor, { type: 'AMEND', teamId: null, payload, targetId });
  }

  /**
   * A-08b3 (B1, @FU-070): Aufrufe je Spiel laufen nacheinander. Die Vorpruefung liest den Stand
   * erst, wenn der vorige Eintrag gespeichert und angezeigt ist -- zwei Spielenden im selben
   * Moment ergeben so genau ein `MATCH_END`. Ein Fehler eines Eintrags wird an DESSEN Aufrufer
   * geworfen, die Kette laeuft mit dem naechsten Eintrag weiter.
   */
  private submit(matchId: string, ctx: MatchContext, actor: Actor, ...specs: CommandSpec[]): CommandResult {
    const run = this.enqueue(ctx.matchId, () => this.submitNow(matchId, ctx, actor, specs));
    const last = specs[specs.length - 1];
    if (last !== undefined && isRetractableType(last.type)) {
      // @SL-273: ein abgelehnter (zweiter) Anpfiff speichert nichts -- für „Rückgängig“ ist das „endet ohne Eintrag“, nicht „nicht gespeichert“.
      this.pending.track(ctx.matchId, run, last.type === 'MATCH_START');
    } else if (last?.type === 'MATCH_END' && !this.pending.waiting(ctx.matchId)) {
      // @SL-273: ein Abpfiff wird nur mitgeführt, wenn nichts offen ist -- er darf einen wartenden Eintrag nie verdrängen (@SL-262, sonst
      // fiele Rückgängig nach einem gescheiterten Eintrag auf einen älteren zurück).
      this.pending.track(ctx.matchId, run, false, true);
    }
    return run;
  }

  private enqueue<T>(matchId: string, job: () => Promise<T>): Promise<T> {
    const previous = this.chains.get(matchId) ?? Promise.resolve();
    const run = previous.then(job);
    const tail = run.then(
      () => undefined,
      () => undefined,
    );
    this.chains.set(matchId, tail);
    void tail.then(() => {
      if (this.chains.get(matchId) === tail) {
        this.chains.delete(matchId);
      }
    });
    return run;
  }

  private async submitNow(matchId: string, ctx: MatchContext, actor: Actor, specs: readonly CommandSpec[]): CommandResult {
    const view = this.deps.engine.view(matchId);
    if (!view) {
      throw new Error(`MatchCommands: keine lokale Kopie fuer Spiel ${matchId}`);
    }
    // @SL-147: solange „Spiel fortsetzen“ auf die Datenbank wartet, nimmt das Gerät keinen Eintrag an (Tasten und Tastatur laufen hier durch).
    if (view.result.fortsetzenPruefung?.art === 'wartet') {
      throw new MatchCommandRejectedError(ERROR_CODES.INVALID_TRANSITION, { reason: 'CONTINUE_PENDING' });
    }
    const built = buildEvents(view, this.deps.engine.serverNow(), ctx, actor, specs);
    if (!built.ok) {
      throw new MatchCommandRejectedError(built.code, built.detail);
    }
    const events = built.events;
    // A-08b2 (@FU-070, R9/K8): noop ist kein Fehler, aber auch kein neuer Eintrag. Ein zweites
    // Spielende wird weder gespeichert noch gesendet (Ausgang genau ein MATCH_END).
    if (events.length === 0) {
      return null;
    }
    // RC1: zuerst der Ausgang (Store), erst danach die Anzeige (notifyStoreChange) -- ein
    // Store-Fehler (z. B. `LocalStoreFullError`) darf hier durchlaufen, OHNE dass
    // notifyStoreChange/kick noch ausgefuehrt werden. B-07a: ein Stapel wird in EINER Transaktion
    // gespeichert und mit EINEM kick gesendet (R12: ein abgelehnter Anfang nimmt den Rest mit).
    const accountId = this.deps.accountId;
    await storeEvents(this.deps.store, accountId, matchId, events);
    // Fixrunde F4: der Eintrag ist gespeichert -- ein Fehler beim Aktualisieren der Anzeige darf den
    // Vertrag „ID = gespeichert“ nicht brechen (die Anzeige liest beim naechsten Lauf nach).
    await this.deps.engine.notifyStoreChange(matchId).catch(() => undefined);
    if (accountId !== 'guest') {
      await this.merkeWartendes(accountId, matchId);
      // Minor (Review Fixrunde 1): `.catch` statt nacktem `void` -- ein Fehler hier (z. B. IDB-
      // Lesefehler in OutboxSender.refresh()) darf keine unbehandelte Ablehnung werden. Das
      // Ereignis ist bereits gespeichert (Store-Schreibzugriff oben lief durch), ein spaeterer
      // `kick()`/`start()` sendet es nach.
      this.deps.sender.kick(matchId).catch(() => undefined);
    }
    return events[events.length - 1].id;
  }

  /** @SL-147: wird das eben gespeicherte Fortsetzen gehalten, merkt die Kopie den stehenden Uhrstand – vor dem Senden. */
  private async merkeWartendes(accountId: string, matchId: string): Promise<void> {
    const result = this.deps.engine.view(matchId)?.result;
    const pruefung = result?.fortsetzenPruefung;
    if (result && pruefung?.art === 'wartet') {
      const { clock, section } = result.state;
      await this.deps.store.merkeFortsetzen?.(accountId, matchId, { eventId: pruefung.eventId, clockMs: clock.elapsedMs, section });
    }
  }
}
