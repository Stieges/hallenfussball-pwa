/**
 * B-50: Inhalt der Klärungsliste der Turnierleitung; er steht seit 18.12. als Abschnitt „Einträge klären“ in der Ansicht „Offene Punkte“
 * (`features/offene-punkte`, URL `?offen=1&abschnitt=klaeren`, @TM-110; vorher eigener Dialog `?klaerung=1`).
 * - Oben die Statuszeile der letzten Entscheidung (Review M1): sie bleibt stehen, auch wenn der Fall danach aus der Liste fällt
 *   („Bereits entschieden“, „Spiel 9 war schon beendet – … bitte neu abschließen“, „Geht nur mit Netz“).
 * - Offene Fälle (ältester zuerst); höchstens EINE Vorschau zugleich (eine Haupttaste im Dialog, Review m6).
 * - Hinweise „nachträglich eingefügt“ (@FU-037).
 * - „Zuletzt entschieden“: entschiedene Einträge mit „verworfen“ bzw. „übernommen von …, Uhrzeit“, jüngste zuerst – nur als
 *   Rückblick in der Liste. Der eine Verlauf je Spiel (B6.3, @FU-095) ist das Spielprotokoll im Cockpit
 *   (`discardedProtocol.ts`, `ProtocolRow` „verworfen von …“).
 */
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { InlineNotice } from '../../components/ui/molecules/InlineNotice';
import { cssVars } from '../../design-tokens';
import type { Tournament } from '../../types/tournament';
import type { MatchReview } from '../../core/match/review/matchReviewTypes';
import { buildReviewCases, buildReviewNotices, type ReviewCase } from '../../core/match/review/reviewCases';
import type { ReviewDecision } from '../../core/match/review/reviewDecision';
import { ReviewCaseCard } from './ReviewCaseCard';
import { decisionLine, matchLine, noticeText, outcomeText, type MatchNumberOf, type MinutenRegelnOf, type OutboxTone } from './reviewTexts';
import { ensureMatchNumbers } from '../../core/models/matchNumbers';
import { minutenRegelnOf } from '../../core/view/tournamentView';
import { useLooseT } from './useLooseT';
import { useReviewDecision } from './useReviewDecision';

export interface KlaerungslisteInhaltProps {
  tournament: Tournament;
  reviews: MatchReview[];
  refresh: () => Promise<void>;
  /** Offene Einträge, die diese Fassung nicht lesen kann (@TM-227). */
  unbekanntOffen?: number;
}

const column: CSSProperties = { display: 'flex', flexDirection: 'column', gap: cssVars.spacing.md, minWidth: 0 };
const heading: CSSProperties = { margin: 0, fontSize: cssVars.fontSizes.md, fontWeight: cssVars.fontWeights.semibold, color: cssVars.colors.textSecondary };
const text: CSSProperties = { margin: 0, fontSize: cssVars.fontSizes.md, color: cssVars.colors.textPrimary, overflowWrap: 'break-word' };
const small: CSSProperties = { ...text, fontSize: cssVars.fontSizes.sm, color: cssVars.colors.textSecondary };
const list: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: cssVars.spacing.xs };

export function KlaerungslisteInhalt({ tournament, reviews, refresh, unbekanntOffen = 0 }: KlaerungslisteInhaltProps) {
  const t = useLooseT();
  const api = useReviewDecision(tournament);
  const [busyCase, setBusyCase] = useState<string | null>(null);
  const [previewCase, setPreviewCase] = useState<string | null>(null);
  const [meldung, setMeldung] = useState<{ text: string; tone: OutboxTone } | null>(null);
  const cases = useMemo(() => buildReviewCases(reviews, api.penaltySeconds), [reviews, api.penaltySeconds]);
  const notices = useMemo(() => buildReviewNotices(reviews), [reviews]);
  const unbekannt = unbekanntOffen > 0 || cases.some((c) => c.reasonKey === 'unknown'); // @TM-227
  const decided = useMemo(
    () => reviews.filter((r) => r.kind === 'review' && r.decision !== null).sort((a, b) => (b.decision?.at ?? 0) - (a.decision?.at ?? 0)),
    [reviews],
  );
  // Spiele der offenen Fälle laden, damit die Vorschau den heutigen Stand kennt; danach neu zeichnen
  const [, setPrepared] = useState(0);
  const matchIds = useMemo(() => [...new Set(cases.map((c) => c.matchId))].join(','), [cases]);
  const { prepare } = api;
  useEffect(() => {
    if (matchIds === '') { return; }
    let alive = true;
    void Promise.all(matchIds.split(',').map((id) => prepare(id))).then(() => { if (alive) { setPrepared((n) => n + 1); } });
    return () => { alive = false; };
  }, [matchIds, prepare]);

  const teamName = useCallback((teamId: string | null) => {
    if (teamId === null) { return null; }
    return tournament.teams.find((team) => team.id.toLowerCase() === teamId.toLowerCase())?.name ?? null;
  }, [tournament.teams]);

  // Regeln der Spielminute je Spiel aus den Turnier-Einstellungen: dieselbe Minute wie im Cockpit (@AE-023)
  const regelnOf = useCallback<MinutenRegelnOf>((matchId) => {
    const match = tournament.matches.find((m) => m.id.toLowerCase() === matchId.toLowerCase());
    return match === undefined ? null : minutenRegelnOf(match, tournament);
  }, [tournament]);

  // Spielnummer des Folgespiels (@SL-265 Z. 4): dieselbe Zählung wie im Spielplan
  const numberById = useMemo(
    () => new Map(ensureMatchNumbers(tournament.matches).map((m) => [m.id.toLowerCase(), m.matchNumber ?? null] as const)),
    [tournament.matches],
  );
  const matchNumberOf = useCallback<MatchNumberOf>((matchId) => numberById.get(matchId.toLowerCase()) ?? null, [numberById]);

  const basisFor = (reviewCase: ReviewCase) => {
    const entry = api.entryFor(reviewCase.matchId);
    const state = api.stateFor(reviewCase.matchId);
    return entry && state ? { state, ctx: entry.ctx, home: entry.meta.homeTeam.name, away: entry.meta.awayTeam.name } : null;
  };

  const decide = async (reviewCase: ReviewCase, decisions: ReviewDecision[]) => {
    setBusyCase(reviewCase.key);
    try {
      const outcome = await api.decide(reviewCase.matchId, decisions);
      setMeldung(outcomeText(t, outcome, reviewCase.matchNumber));
      setPreviewCase(null);
      await refresh();
    } finally {
      setBusyCase(null);
    }
  };

  return (
    <div style={column} data-testid="klaerungsliste">
      {meldung && <InlineNotice tone={meldung.tone} data-testid="klaerungsliste-meldung">{meldung.text}</InlineNotice>}
      {unbekannt && <InlineNotice tone="warn" data-testid="klaerungsliste-unbekannt">{t('tournament:finish.item.unknownDetail')}</InlineNotice>}
      {cases.length === 0 && !unbekannt && <p style={text} data-testid="klaerungsliste-leer">{t('tournament:klaerung.leer')}</p>}
      {cases.map((reviewCase) => (
        <ReviewCaseCard
          key={reviewCase.key}
          reviewCase={reviewCase}
          teamName={teamName}
          regelnOf={regelnOf}
          matchNumberOf={matchNumberOf}
          basis={basisFor(reviewCase)}
          now={api.serverNow}
          busy={busyCase !== null}
          previewOpen={previewCase === reviewCase.key}
          onPreview={(open) => setPreviewCase(open ? reviewCase.key : null)}
          onDecide={(decisions) => { void decide(reviewCase, decisions); }}
        />
      ))}
      {notices.length > 0 && (
        <section style={column} data-testid="klaerungsliste-hinweise">
          <h4 style={heading}>{t('tournament:klaerung.hinweis.titel')}</h4>
          {notices.map((notice) => (
            <p key={notice.key} style={text} data-testid="klaerungsliste-hinweis">
              {noticeText(t, notice)}
              {matchLine(t, notice.matchNumber, null) && <span style={{ color: cssVars.colors.textSecondary }}> · {matchLine(t, notice.matchNumber, null)}</span>}
            </p>
          ))}
        </section>
      )}
      {decided.length > 0 && (
        <section style={column} data-testid="klaerungsliste-verlauf">
          <h4 style={heading}>{t('tournament:klaerung.verlauf.titel')}</h4>
          <ul style={list}>
            {decided.map((review) => (
              <li key={review.eventId} style={small} data-testid={`klaerung-verlauf-${review.eventId}`}>
                {decisionLine(t, review, teamName, regelnOf, matchNumberOf)}
                {matchLine(t, review.matchNumber, null) && <span> · {matchLine(t, review.matchNumber, null)}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
