/**
 * @TM-183 (Bauplan B0.2): Klärungsliste mit je einer bekannten und einer unbekannten Zeile. Die bekannte bleibt, ein
 * unbekannter Grund zeigt einen allgemeinen Satz, und nichts stellt Zähler oder Abschluss auf „alles erledigt“.
 */
import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../../types/supabase';
import { readMatchReviews } from '../../../core/repositories/matchReviewsRpc';
import { resetReportedOnceForTest } from '../../../core/repositories/reportOnce';
import { captureFeatureError } from '../../../lib/sentry';
import { buildReviewCases, openReviewCount } from '../../../core/match/review/reviewCases';
import { openReviewItems } from '../../../core/services/finishPreparation';
import { review } from '../../../core/match/review/__tests__/reviewFixtures';
import { berechneZahlen } from '../../offene-punkte/useOffenePunkte';
import { zustand } from '../../folgenhinweise/__tests__/bracketNoticeFake';
import { caseTitle, entryLine } from '../reviewTexts';
import de from '../../../i18n/locales/de/tournament.json';
import en from '../../../i18n/locales/en/tournament.json';

vi.mock('../../../lib/sentry', () => ({ captureFeatureError: vi.fn() }));

const lies = async (data: unknown[]) => {
  const rpc = vi.fn().mockResolvedValue({ data, error: null });
  const result = await readMatchReviews({ rpc } as unknown as SupabaseClient<Database>, 'cup');
  if (!result.ok) { throw new Error('Lesen fehlgeschlagen'); }
  return result;
};

const bekannt = () => review({ eventId: 'bekannt' });
const unbekannterGrund = () => ({ ...review({ eventId: 'neuer-grund' }), reason: 'ZUKUNFT' });
const unbekannteArt = () => {
  const zeile = review({ eventId: 'neue-art' });
  return { ...zeile, entry: { ...zeile.entry, type: 'ZUKUNFT' } };
};

/** Übersetzt aus den echten Dateien (`tournament:a.b`, `{{x}}`, `_one/_other`). */
const uebersetzer = (datei: object) => (key: string, options: Record<string, unknown> = {}): string => {
  const path = key.replace(/^\w+:/, '').split('.');
  const suffix = typeof options.count === 'number' ? (options.count === 1 ? '_one' : '_other') : '';
  path[path.length - 1] += suffix;
  const value = path.reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], datei);
  if (typeof value !== 'string') { return key; }
  return value.replace(/\{\{(\w+)\}\}/g, (_m, name: string) => String(options[name]));
};

describe('@TM-183 Klärungsliste', () => {
  it('@TM-183 unbekannter Grund: beide Einträge bleiben, sie zählen und sperren den Abschluss', async () => {
    const { reviews } = await lies([bekannt(), unbekannterGrund()]);
    expect(reviews.map((r) => r.eventId)).toEqual(['bekannt', 'neuer-grund']);
    expect(openReviewCount(reviews)).toBe(2);
    expect(openReviewItems(reviews).map((i) => i.eventId)).toEqual(['bekannt', 'neuer-grund']);
  });

  it('@TM-183 unbekannter Grund wird einmal je Sitzung gemeldet', async () => {
    resetReportedOnceForTest();
    vi.mocked(captureFeatureError).mockClear();
    await lies([unbekannterGrund()]);
    await lies([unbekannterGrund()]);
    expect(captureFeatureError).toHaveBeenCalledTimes(1);
  });

  it.each([['de', de, '1 Eintrag von Tom zum Klären'], ['en', en, '1 entry from Tom to review']] as const)(
    '@TM-183 unbekannter Grund zeigt den allgemeinen Satz (%s)', async (_locale, datei, satz) => {
      const { reviews } = await lies([unbekannterGrund()]);
      const [fall] = buildReviewCases(reviews, 120);
      expect(caseTitle(uebersetzer(datei), fall)).toBe(satz);
      expect(entryLine(uebersetzer(datei), reviews[0], () => 'FC Nord')).toContain('FC Nord');
    });

  it('@TM-183 unbekannte Eintragsart: übersprungen, die bekannte bleibt, der offene Eintrag zählt weiter und wird einmal gemeldet', async () => {
    resetReportedOnceForTest();
    vi.mocked(captureFeatureError).mockClear();
    const erst = await lies([bekannt(), unbekannteArt()]);
    await lies([bekannt(), unbekannteArt()]);
    expect(erst.reviews.map((r) => r.eventId)).toEqual(['bekannt']);
    expect(erst.unbekanntOffen).toBe(1);
    expect(captureFeatureError).toHaveBeenCalledTimes(1);
    const zahlen = berechneZahlen(
      { enabled: true, reviews: erst.reviews, unbekanntOffen: erst.unbekanntOffen, refresh: vi.fn() },
      zustand([], { unbekanntOffen: 1 }),
      0,
    );
    expect(zahlen).toMatchObject({ klaeren: 2, folgen: 1, sperrend: 3 });
  });

  it('@TM-183 Gegenbeispiel: entschiedene oder reine Hinweis-Zeilen unbekannter Art zählen nicht', async () => {
    const entschieden = { ...unbekannteArt(), decision: { type: 'REVIEW_ACCEPT', eventId: 'd', at: 1, by: null } };
    const hinweis = { ...unbekannteArt(), kind: 'notice' };
    const { unbekanntOffen } = await lies([entschieden, hinweis]);
    expect(unbekanntOffen ?? 0).toBe(0);
  });
});
