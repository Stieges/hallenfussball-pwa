/**
 * Klärungslisten-Sätze zu den Weichen beim Fortsetzen (Migration 20261213_001, PR-9 Teil A): @SL-266 / @AP-015 Z. 12 (Folgespiel des K.-o.-Spiels schon
 * angepfiffen, Grund `FOLLOW_UP_STARTED`) und @SL-267 Z. 3 (Fortsetzen nach einer Korrektur, Grund `CORRECTED_AFTER_END`) – Ebene Einheit
 * (reine Funktion `entryLine`, echte DE-/EN-Texte aus den Sprachdateien). Die Weichen selbst prüft der Server (scripts/fortsetzen-spaet-check.sh, Kategorie V).
 */
import { describe, expect, it } from 'vitest';
import de from '../../../i18n/locales/de/tournament.json';
import en from '../../../i18n/locales/en/tournament.json';
import { review } from '../../../core/match/review/__tests__/reviewFixtures';
import type { MatchReview } from '../../../core/match/review/matchReviewTypes';
import { entryLine, type MatchNumberOf, type TFunction } from '../reviewTexts';

const translator = (resource: unknown): TFunction => (key, options) => {
  const path = key.replace('tournament:', '').split('.');
  const value = path.reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], resource);
  return String(value).replace(/\{\{(\w+)\}\}/g, (_m, name: string) => String(options?.[name]));
};
const tDe = translator({ klaerung: de.klaerung });
const tEn = translator({ klaerung: en.klaerung });
const nummer: MatchNumberOf = (id) => (id === 'spiel-15' ? 15 : null);
const fortsetzen = (detail: Record<string, unknown>, over: Partial<MatchReview> = {}) =>
  review({ reason: 'AFTER_END', field: 1, detail, entry: { type: 'REOPEN', teamId: null }, ...over });
const zeile = (r: MatchReview, t: TFunction) => entryLine(t, r, () => null, undefined, nummer);
const folge = { why: 'FOLLOW_UP_STARTED', followMatchId: 'spiel-15', followField: 2 };

describe('@SL-266 / @AP-015 Z. 12 [Einheit] Klärungsliste – K.-o.-Folgespiel schon angepfiffen', () => {
  it('@SL-266 [Einheit] DE: nennt Folgespiel und dessen Feld (nicht das Feld des Eintrags), sagt nie „Rückgängig“', () => {
    const text = zeile(fortsetzen(folge), tDe);
    expect(text).toBe('Spiel fortsetzen kam an, als das Folgespiel 15 auf Feld 2 schon angepfiffen war');
    expect(text).not.toContain('Rückgängig');
  });

  it('@SL-266 [Einheit] EN: Wortlaut mit follow-up match und Field, ohne „Undo“', () => {
    const text = zeile(fortsetzen(folge), tEn);
    expect(text).toBe('‘Continue match’ arrived after the follow-up match 15 had already kicked off on Field 2');
    expect(text).not.toMatch(/undo/i);
  });

  it('@SL-266 [Einheit] Rückfall: Folgespiel nicht auflösbar → nur die Nummer entfällt', () => {
    expect(zeile(fortsetzen({ ...folge, followMatchId: 'x' }), tDe)).toBe('Spiel fortsetzen kam an, als das Folgespiel auf Feld 2 schon angepfiffen war');
  });

  it('@SL-266 [Einheit] Rückfall: Feld unbekannt → nur das Feld entfällt', () => {
    expect(zeile(fortsetzen({ why: 'FOLLOW_UP_STARTED', followMatchId: 'spiel-15' }), tDe)).toBe('Spiel fortsetzen kam an, als das Folgespiel 15 schon angepfiffen war');
  });

  it('@SL-266 [Einheit] Rückfall: weder Nummer noch Feld → Vorschlagssatz (EN ebenso)', () => {
    expect(zeile(fortsetzen({ why: 'FOLLOW_UP_STARTED' }), tDe)).toBe('Spiel fortsetzen kam an, als das Folgespiel schon angepfiffen war');
    expect(zeile(fortsetzen({ why: 'FOLLOW_UP_STARTED' }), tEn)).toBe('‘Continue match’ arrived after the follow-up match had already kicked off');
  });
});

describe('@SL-267 Z. 3 [Einheit] Klärungsliste – Fortsetzen nach der Korrektur der Turnierleitung', () => {
  it('@SL-267 Z. 3 [Einheit] DE und EN: der Satz nennt die Korrektur, nicht „Rückgängig“', () => {
    const detail = { why: 'CORRECTED_AFTER_END', correctionId: 'k-1' };
    expect(zeile(fortsetzen(detail), tDe)).toBe('Spiel fortsetzen kam an, nachdem die Turnierleitung das Ergebnis korrigiert hatte');
    expect(zeile(fortsetzen(detail), tEn)).toBe('‘Continue match’ arrived after the tournament director had corrected the result');
  });

  it('Gegenbeispiel [Einheit]: CONTINUE_LATE und FOLLOW_MATCH_STARTED behalten ihre Sätze', () => {
    expect(zeile(fortsetzen({ why: 'CONTINUE_LATE' }), tDe)).toBe('‚Spiel fortsetzen‘ kam zu spät an');
    expect(zeile(fortsetzen({ why: 'FOLLOW_MATCH_STARTED', followMatchId: 'spiel-15' }), tDe)).toBe('Spiel fortsetzen kam an, als auf Feld 1 schon Spiel 15 angepfiffen war');
  });
});
