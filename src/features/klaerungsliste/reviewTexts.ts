/**
 * B-50: Anzeigetexte der Klärungsliste (rein bis auf das übergebene `t`). Schlüssel unter `tournament:klaerung.*`, Eintragsart
 * aus `common:outbox.eventType.*` (dieselben Wörter wie in der Liste „nicht übernommen“).
 */
import type { MinutenRegeln } from '../../core/match/spielminute';
import type { MatchReview } from '../../core/match/review/matchReviewTypes';
import type { ReviewCase, ReviewNotice } from '../../core/match/review/reviewCases';
import { eventTypeKey, minuteFromClock } from '../collaboration/outbox/rejectionText';
import type { DecisionOutcome } from './sendReviewDecisions';

export type TeamNameOf = (teamId: string | null) => string | null;

/** Regeln der Spielminute zum Spiel (`minutenRegelnOf`), damit die Minute hier dieselbe ist wie im Cockpit (@AE-023). */
export type MinutenRegelnOf = (matchId: string) => MinutenRegeln | null;

/** Übersetzer mit Namensraum im Schlüssel (`tournament:…`, `common:…`); jedes `t` aus `useTranslation` passt. */
export type TFunction = (key: string, options?: Record<string, unknown>) => string;

/** Spielnummer zur Spiel-ID (für das Folgespiel in „Spiel fortsetzen kam an, als …“, @SL-265 Z. 4); `null` = nicht auflösbar. */
export type MatchNumberOf = (matchId: string) => number | null;

const authorOf = (t: TFunction, author: string | null): string => author ?? t('tournament:klaerung.unbekannt');

/** „3 Einträge von Tom nach Übernahme“ (@FU-038, @FU-095), „1 Eintrag von Tom, Recht entzogen“ (@FU-017, @HE-056). */
export function caseTitle(t: TFunction, reviewCase: ReviewCase): string {
  return t(`tournament:klaerung.fall.${reviewCase.reasonKey}`, { count: reviewCase.count, author: authorOf(t, reviewCase.author) });
}

/** „Spiel 9 · Feld 2“. */
export function matchLine(t: TFunction, matchNumber: number | null, field: number | null): string | null {
  if (matchNumber === null) {
    return null;
  }
  return field === null
    ? t('tournament:klaerung.spielOhneFeld', { number: matchNumber })
    : t('tournament:klaerung.spiel', { number: matchNumber, field });
}

/** „Gelbe Karte SV Süd, Nr. 5 · Abschnitt 1, 7. Minute“; ein zu spät angekommenes „Spiel fortsetzen“ als „‚Spiel fortsetzen‘ kam zu spät an“, eines nach dem Anpfiff des Folgespiels als „Spiel fortsetzen kam an, als auf Feld 1 schon Spiel 12 angepfiffen war“ (@SL-265 Z. 4). */
export function entryLine(t: TFunction, review: MatchReview, teamName: TeamNameOf, regelnOf?: MinutenRegelnOf, matchNumberOf?: MatchNumberOf): string {
  // @SL-147 Z. 2 (Migration 20261118_009): das Spiel wurde NICHT wieder geöffnet – nicht „Spiel wieder geöffnet“ zeigen
  if (review.reason === 'AFTER_END' && review.detail.why === 'CONTINUE_LATE') {
    return t('tournament:klaerung.zeile.fortsetzenZuSpaet');
  }
  // @ZM-180 Z. 3, @SL-258 (Migration 20261204_001): das Spiel blieb beendet, weil auf demselben Feld ein anderes Spiel lief,
  // pausierte oder danach angepfiffen wurde – ebenfalls nicht „Spiel wieder geöffnet“ zeigen (CONTINUE_LATE hat Vorrang, s. o.)
  if (review.reason === 'AFTER_END' && review.detail.why === 'FOLLOW_MATCH_STARTED') {
    return folgespielLine(t, review, matchNumberOf);
  }
  // @SL-266, @AP-015 Z. 12 (Migration 20261213_001): das K.-o.-Folgespiel (anderes Feld) war schon angepfiffen
  if (review.reason === 'AFTER_END' && review.detail.why === 'FOLLOW_UP_STARTED') {
    return koFolgespielLine(t, review, matchNumberOf);
  }
  // @SL-267 Z. 3 (Migration 20261213_001): die Turnierleitung hatte das Ergebnis schon korrigiert, das Spiel blieb beendet
  if (review.reason === 'AFTER_END' && review.detail.why === 'CORRECTED_AFTER_END') {
    return t('tournament:klaerung.zeile.fortsetzenNachKorrektur');
  }
  const what = t(`common:${eventTypeKey(review.entry.type)}`);
  const team = teamName(review.entry.teamId);
  const nr = review.entry.payload.playerNumber;
  const line = team === null
    ? t('tournament:klaerung.zeile.ohneTeam', { what })
    : typeof nr === 'number'
      ? t('tournament:klaerung.zeile.mitNummer', { what, team, nr })
      : t('tournament:klaerung.zeile.team', { what, team });
  const minute = minuteFromClock(review.entry.clockMs, review.entry.section, regelnOf?.(review.matchId));
  return minute === null || review.entry.section === null
    ? line
    : t(minute.includes('(') ? 'tournament:klaerung.zeile.nachspiel' : 'tournament:klaerung.zeile.minute', { line, section: review.entry.section, minute });
}

/**
 * @SL-265 Z. 4: Feld = Feld des Eintrags (das Folgespiel liegt auf demselben Feld), Spielnummer aus `detail.followMatchId`.
 * Rückfall (Vorschlag): fehlt Feld oder Nummer, entfällt nur diese Angabe; der Eintrag sagt nie „Rückgängig“.
 */
function folgespielLine(t: TFunction, review: MatchReview, matchNumberOf?: MatchNumberOf): string {
  const followId = review.detail.followMatchId;
  const number = typeof followId === 'string' && matchNumberOf ? matchNumberOf(followId) : null;
  const field = review.field;
  const key = field !== null && number !== null ? 'fortsetzenFolgespiel'
    : field !== null ? 'fortsetzenFolgespielOhneNummer'
      : number !== null ? 'fortsetzenFolgespielOhneFeld' : 'fortsetzenFolgespielOhneAngaben';
  return t(`tournament:klaerung.zeile.${key}`, { field, number });
}

/**
 * @SL-266: das Folgespiel des Siegers eines K.-o.-Spiels war auf einem anderen Feld schon angepfiffen. Feld = `detail.followField` (das Feld des Folgespiels,
 * nicht das des Eintrags), Spielnummer aus `detail.followMatchId`. Rückfall wie bei `folgespielLine`: fehlt eine Angabe, entfällt nur sie.
 */
function koFolgespielLine(t: TFunction, review: MatchReview, matchNumberOf?: MatchNumberOf): string {
  const followId = review.detail.followMatchId;
  const number = typeof followId === 'string' && matchNumberOf ? matchNumberOf(followId) : null;
  const followField = review.detail.followField;
  const field = typeof followField === 'number' ? followField : null;
  const key = field !== null && number !== null ? 'fortsetzenFolgespielKo'
    : field !== null ? 'fortsetzenFolgespielKoOhneNummer'
      : number !== null ? 'fortsetzenFolgespielKoOhneFeld' : 'fortsetzenFolgespielKoOhneAngaben';
  return t(`tournament:klaerung.zeile.${key}`, { field, number });
}

/** „Gerät 12:04“ (Gerätezeit des Eintrags), `null` ohne Zeit. */
export function deviceTime(t: TFunction, review: MatchReview): string | null {
  if (review.entry.deviceAt === null) {
    return null;
  }
  const time = new Date(review.entry.deviceAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  return t('tournament:klaerung.zeile.geraet', { time });
}

/** „1 Tor von Tom (Feld 2) nachträglich eingefügt“ (@FU-037). */
export function noticeText(t: TFunction, notice: ReviewNotice): string {
  const key = notice.onlyGoals ? 'tor' : 'eintrag';
  return t(`tournament:klaerung.hinweis.${key}`, { count: notice.count, author: authorOf(t, notice.author), field: notice.field ?? '–' });
}

/** Sprechender Text zu einem Grund des Servers – nie der technische Code (Review m1). */
export function reasonText(t: TFunction, reason: string | null): string {
  switch (reason) {
    case 'ALREADY_DECIDED':
      return t('tournament:klaerung.fehler.schonEntschieden');
    case 'KNOCKOUT_FINISHED':
      return t('tournament:klaerung.vorschau.koBeendet');
    case 'NOT_STARTED':
      return t('tournament:klaerung.fehler.nieAngepfiffen');
    case 'NOT_ACCEPTABLE':
      return t('tournament:klaerung.fehler.nichtUebernehmbar');
    default:
      return t('tournament:klaerung.fehler.unbekannt');
  }
}

export type OutboxTone = 'ok' | 'info' | 'warn';

/** Rückmeldung nach dem Senden (Statuszeile über der Liste, Review M1). */
export function outcomeText(t: TFunction, outcome: DecisionOutcome | { status: 'unknownMatch' }, matchNumber: number | null): { text: string; tone: OutboxTone } {
  switch (outcome.status) {
    case 'saved':
      return outcome.accepted > 0 && outcome.matchFinished
        ? { text: t('tournament:klaerung.ergebnis.gruppeVeraltet', { number: matchNumber ?? '–' }), tone: 'info' }
        : { text: t('tournament:klaerung.ergebnis.gespeichert'), tone: 'ok' };
    case 'offline':
      return { text: t('tournament:klaerung.fehler.offline'), tone: 'warn' };
    case 'notSent':
      return { text: t('tournament:klaerung.fehler.nichtGesendet'), tone: 'warn' };
    case 'outdated':
      return { text: t('tournament:klaerung.fehler.veraltet'), tone: 'warn' };
    case 'notAllowed':
      return { text: t('tournament:klaerung.fehler.keinRecht'), tone: 'warn' };
    case 'unknownMatch':
      return { text: t('tournament:klaerung.fehler.spielFehlt', { number: matchNumber ?? '–' }), tone: 'warn' };
    case 'rejected':
      return { text: reasonText(t, outcome.reason), tone: 'warn' };
  }
}

/** Verlauf (@FU-095 „stehen als verworfen im Verlauf“): „Tor FC Nord · Abschnitt 1, 2. Minute – verworfen von Olli, 12:10“. */
export function decisionLine(t: TFunction, review: MatchReview, teamName: TeamNameOf, regelnOf?: MinutenRegelnOf, matchNumberOf?: MatchNumberOf): string {
  const decision = review.decision;
  const what = entryLine(t, review, teamName, regelnOf, matchNumberOf);
  if (decision === null) {
    return what;
  }
  const time = new Date(decision.at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  const key = decision.type === 'REVIEW_ACCEPT' ? 'uebernommen' : 'verworfen';
  return t(`tournament:klaerung.verlauf.${key}`, { what, by: decision.by ?? t('tournament:klaerung.verlauf.turnierleitung'), time });
}
