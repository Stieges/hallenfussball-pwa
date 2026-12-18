/** Hilfen für die Dialog-/Einstiegstests: Hook-Zustand aus einer Hinweisliste. */
import { vi } from 'vitest';
import type { FolgenHinweis } from '../../../core/repositories/bracketNoticesCloud';
import type { FolgenHinweiseState } from '../useFolgenHinweise';

export function zustand(alle: FolgenHinweis[], over: Partial<FolgenHinweiseState> = {}): FolgenHinweiseState {
  return {
    enabled: true, online: true, standVom: null, refresh: vi.fn(() => Promise.resolve()), verwerfe: vi.fn(),
    alle, offen: alle.filter((h) => h.resolvedAt === undefined), erledigt: alle.filter((h) => h.resolvedAt !== undefined), ...over,
  };
}
