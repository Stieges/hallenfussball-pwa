/**
 * @SL-265 Beispielzeile 4 (Regel @SL-258, @SL-263): Klärungslisten-Eintrag „Spiel fortsetzen kam an, als auf Feld 1 schon
 * Spiel 12 angepfiffen war“ – Ebene Einheit (reine Funktion `entryLine`, echte DE-/EN-Texte aus den Sprachdateien).
 */
import { describe, expect, it } from 'vitest';
import de from '../../../i18n/locales/de/tournament.json';
import en from '../../../i18n/locales/en/tournament.json';
import { review } from '../../../core/match/review/__tests__/reviewFixtures';
import type { MatchReview } from '../../../core/match/review/matchReviewTypes';
import { entryLine, type MatchNumberOf, type TFunction } from '../reviewTexts';

/** Übersetzer über die echte Sprachdatei: `tournament:a.b.c` → Wert, `{{x}}` ersetzt. */
const translator = (resource: unknown): TFunction => (key, options) => {
  const path = key.replace('tournament:', '').split('.');
  const value = path.reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], resource);
  return String(value).replace(/\{\{(\w+)\}\}/g, (_m, name: string) => String(options?.[name]));
};

const nummer: MatchNumberOf = (id) => (id === 'spiel-12' ? 12 : null);
const folge = (over: Partial<MatchReview> = {}, detail: Record<string, unknown> = { why: 'FOLLOW_MATCH_STARTED', followMatchId: 'spiel-12' }) =>
  review({ reason: 'AFTER_END', field: 1, detail, entry: { type: 'REOPEN', teamId: null }, ...over });
const zeile = (r: MatchReview, t: TFunction) =>
  entryLine(t, r, () => null, undefined, nummer);
const tDe = translator({ klaerung: de.klaerung });
const tEn = translator({ klaerung: en.klaerung });

describe('@SL-265 Z.4 [Einheit] entryLine – Fortsetzen nach Anpfiff des Folgespiels', () => {
  it('@SL-265 Z.4 [Einheit] DE: nennt Feld und Spiel aus dem Eintrag', () => {
    expect(zeile(folge(), tDe)).toBe('Spiel fortsetzen kam an, als auf Feld 1 schon Spiel 12 angepfiffen war');
  });

  it('@SL-265 Z.4 [Einheit] DE: ein anderes Feld und ein anderes Folgespiel erscheinen im Satz, nichts ist fest', () => {
    const r = folge({ field: 3 }, { why: 'FOLLOW_MATCH_STARTED', followMatchId: 'spiel-7' });
    const text = entryLine(tDe, r, () => null, undefined, (id) => (id === 'spiel-7' ? 7 : null));
    expect(text).toBe('Spiel fortsetzen kam an, als auf Feld 3 schon Spiel 7 angepfiffen war');
  });

  it('@SL-265 Z.4 [Einheit] EN: Wortlaut mit Match und Field, ohne „Undo“', () => {
    const text = zeile(folge(), tEn);
    expect(text).toBe('‘Continue match’ arrived after match 12 had already kicked off on Field 1');
    expect(text).not.toMatch(/undo/i);
  });

  it('@SL-265 Z.4 [Einheit] sagt nie „Rückgängig“ und nicht den alten Satz', () => {
    const text = zeile(folge(), tDe);
    expect(text).not.toContain('Rückgängig');
    expect(text).not.toContain('Feld schon belegt');
  });

  it('@SL-265 Z.4 [Einheit] Rückfall: Folgespiel nicht auflösbar → ohne Spielnummer', () => {
    expect(zeile(folge({}, { why: 'FOLLOW_MATCH_STARTED', followMatchId: 'x' }), tDe)).toBe('Spiel fortsetzen kam an, als auf Feld 1 schon ein späteres Spiel angepfiffen war');
  });

  it('@SL-265 Z.4 [Einheit] Rückfall: Feld unbekannt → „auf dem Feld“', () => {
    expect(zeile(folge({ field: null }), tDe)).toBe('Spiel fortsetzen kam an, als auf dem Feld schon Spiel 12 angepfiffen war');
  });

  it('@SL-265 Z.4 [Einheit] Rückfall: weder Feld noch Folgespiel → Vorschlagssatz', () => {
    expect(zeile(folge({ field: null }, { why: 'FOLLOW_MATCH_STARTED' }), tDe)).toBe('Spiel fortsetzen kam an, als auf dem Feld schon ein späteres Spiel angepfiffen war');
  });

  it('Gegenbeispiel [Einheit]: CONTINUE_LATE behält „kam zu spät an“', () => {
    expect(zeile(folge({}, { why: 'CONTINUE_LATE' }), tDe)).toBe('‚Spiel fortsetzen‘ kam zu spät an');
  });
});
