import { vi } from 'vitest';

/**
 * MediaQueryList-Attrappe „mit Maus“: Das Cockpit liest nur `matches` und hört auf `change` (useFeinerZeiger).
 * `addListener`/`removeListener` verlangt lib.dom als Teil der Schnittstelle; gerufen werden sie nie.
 */
export class MausMediaQueryList implements MediaQueryList {
  readonly matches: boolean;
  readonly media: string;
  onchange = null;
  addEventListener = vi.fn();
  removeEventListener = vi.fn();
  addListener = vi.fn();
  removeListener = vi.fn();
  dispatchEvent = vi.fn();
  constructor(q: string) {
    this.media = q;
    this.matches = q.includes('hover: hover');
  }
}
