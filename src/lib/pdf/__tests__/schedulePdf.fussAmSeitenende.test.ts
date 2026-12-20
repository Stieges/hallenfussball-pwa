/**
 * @DR-039 @DR-058 @DR-064 Reihenfolge je Seite: Inhalt der Seite, dann ihre Fußzeile, dann erst die nächste Seite.
 * Ein Vorlese-Programm liest die Fußzeile einer Seite nach deren Inhalt und vor der nächsten Seite; das PDFKit-Strukturbaum
 * folgt der Reihenfolge der Aufrufe. Gemessen wird an den Aufrufen der Zeichenschicht (sie sind hier der Beobachtungspunkt:
 * in jsPDF sähe man die Reihenfolge im Seitenstrom nicht, weil jede Seite ihren eigenen hat).
 */
import { describe, expect, it, vi } from 'vitest';
import type { PdfSurface } from '../surface/types';
import { FALL_A } from './fixtures/handzettelFaelle';
import { handzettelPdf } from './handzettelPdf';

type Call = { name: string; arg?: string };
const calls: Call[] = [];

vi.mock('../surface/jspdfSurface', async importOriginal => {
  const original = await importOriginal<typeof import('../surface/jspdfSurface')>();
  return {
    ...original,
    createJspdfSurface: async (...args: Parameters<typeof original.createJspdfSurface>) => {
      const surface = await original.createJspdfSurface(...args);
      return new Proxy(surface, {
        get(target, key, receiver) {
          const value: unknown = Reflect.get(target, key, receiver);
          if (typeof value !== 'function' || (key !== 'text' && key !== 'addPage' && key !== 'setPage')) {
            return value;
          }
          return (...callArgs: unknown[]): unknown => {
            const first = callArgs[0];
            calls.push({ name: String(key), arg: typeof first === 'string' ? first : Array.isArray(first) ? first.join(' ') : String(first) });
            return (value as (...a: unknown[]) => unknown).apply(target, callArgs);
          };
        },
      }) as PdfSurface;
    },
  };
});

const SEITE = /^Seite \d+ von \d+$/;

describe('@DR-039 @DR-058 Fußzeile steht am Ende ihrer Seite im Aufruffolge', () => {
  it('„Seite n von N“ wird vor dem Seitenwechsel gezeichnet, nie nachträglich per setPage', async () => {
    calls.length = 0;
    const { pages } = await handzettelPdf(FALL_A);

    expect(pages.length).toBeGreaterThan(1);
    expect(calls.filter(c => c.name === 'setPage')).toEqual([]);
    const labels = calls.map((c, i) => (c.name === 'text' && SEITE.test(c.arg ?? '') ? i : -1)).filter(i => i >= 0);
    const breaks = calls.map((c, i) => (c.name === 'addPage' ? i : -1)).filter(i => i >= 0);
    expect(labels).toHaveLength(pages.length);
    labels.slice(0, -1).forEach((labelAt, page) => {
      expect(labelAt, `Fußzeile von Seite ${page + 1} vor dem Seitenwechsel`).toBeLessThan(breaks[page] ?? Infinity);
    });
    expect(labels[labels.length - 1]).toBeGreaterThan(breaks[breaks.length - 1] ?? 0);
  });
});
