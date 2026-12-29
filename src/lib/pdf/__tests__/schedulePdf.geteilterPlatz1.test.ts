/**
 * Endstand-PDF mit geteiltem Platz 1 (A5-1; @ET-045, @ET-067): die Seite „Siegerehrung“ zeigt zweimal „1.“, dann „3.“.
 */
import { describe, expect, it } from 'vitest';
import { endstandNikolaus, endstandPages } from './endstandSupport';

describe('@ET-045 @ET-067 PDF: geteilter Platz 1 bleibt geteilt', () => {
  it('Siegerehrung: Platznummern 1., 1., 3., 4., 5., 6.', async () => {
    const fall = endstandNikolaus();
    const ranking = fall.ranking.map((entry, i) => ({ ...entry, place: i === 1 ? 1 : entry.place }));
    const pages = await endstandPages({ ...fall, ranking });
    const seite = pages.at(-1)!;
    const nummern = seite.texts.map((t) => t.str.trim()).filter((s) => /^\d+\.$/.test(s));
    expect(nummern).toEqual(['1.', '1.', '3.', '4.', '5.', '6.']);
  });
});
