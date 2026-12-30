/**
 * Hook `useOffenePunkte` (@TM-110, @FU-131): Zähler getrennt von „neuen Hinweisen“. Ein Hinweis der Klärungsliste zählt im Knopf, bis die Ansicht
 * offen war (je Gerät); solange die Ansicht offen ist, bleibt er als „neuer Hinweis“ stehen, damit Knopf und Ansicht nicht auseinanderlaufen.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { MatchReview } from '../../../core/match/review/matchReviewTypes';
import { review } from '../../../core/match/review/__tests__/reviewFixtures';
import { zustand } from '../../folgenhinweise/__tests__/bracketNoticeFake';

const klaeren: { enabled: boolean; reviews: MatchReview[] } = { enabled: true, reviews: [] };
const speicher = new Map<string, string>();
vi.mock('../../../core/utils/safeStorage', () => ({
  safeLocalStorage: { getItem: (k: string) => speicher.get(k) ?? null, setItem: (k: string, v: string) => { speicher.set(k, v); } },
}));
vi.mock('../../klaerungsliste/useMatchReviews', () => ({ useMatchReviews: () => ({ ...klaeren, refresh: vi.fn() }) }));
const folgen = zustand([]);
vi.mock('../../folgenhinweise/useFolgenHinweise', () => ({ useFolgenHinweise: () => folgen, FOLGEN_POLL_MS: 15_000 }));
vi.mock('../../klaerungen/useKlaerungen', () => ({ useKlaerungen: () => ({ enabled: false, online: true, alle: [], standVom: null, refresh: vi.fn(), verwerfe: vi.fn() }) }));
const { useOffenePunkte } = await import('../useOffenePunkte');

beforeEach(() => { klaeren.enabled = true; klaeren.reviews = [review({ eventId: 'h-1', kind: 'notice' })]; speicher.clear(); });

describe('useOffenePunkte: neue Hinweise', () => {
  it('geschlossen: der Hinweis zählt im Knopf (gesamt 1), „neue Hinweise“ ist 0', () => {
    const { result } = renderHook(() => useOffenePunkte('t1', false));
    expect(result.current.zahlen.gesamt).toBe(1);
    expect(result.current.neueHinweise).toBe(0);
  });

  it('beim Öffnen gilt er als gesehen (Knopf 0), die Ansicht nennt ihn weiter als neuen Hinweis; nach dem Schließen ist er weg', () => {
    const { result, rerender } = renderHook(({ offen }) => useOffenePunkte('t1', offen), { initialProps: { offen: false } });
    rerender({ offen: true });
    expect(result.current.zahlen.gesamt).toBe(0);
    expect(result.current.neueHinweise).toBe(1);
    rerender({ offen: false });
    expect(result.current.neueHinweise).toBe(0);
  });

  it('Gegenbeispiel: ein schon gesehener Hinweis ist kein neuer Hinweis', () => {
    const erste = renderHook(({ offen }) => useOffenePunkte('t1', offen), { initialProps: { offen: true } });
    erste.unmount();
    const { result } = renderHook(() => useOffenePunkte('t1', true));
    expect(result.current.neueHinweise).toBe(0);
  });
});
