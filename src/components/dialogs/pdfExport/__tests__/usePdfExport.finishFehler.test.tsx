// @vitest-environment jsdom
/**
 * @DR-013 @DR-012 @PW-004 Scheitert das Beenden des Dokuments (`surface.finish()` wirft, z. B. ein defektes Bild), entsteht keine
 * Datei: `savePdf` wird nie gerufen, der Dialog zeigt den Fehler. Gespeichert wird nur, was fertig beendet ist (ein
 * Dokument lässt sich nur einmal beenden; Doppeltipp und „Trotzdem speichern“ ändern daran nichts).
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hallencupSchedule, hallencupTournament } from '../../../../lib/pdf/__tests__/pdfFixture';
import { usePdfExport, type PdfExportContext } from '../usePdfExport';

const finishCalls = vi.hoisted(() => ({ count: 0, fail: false }));
const savePdf = vi.hoisted(() => vi.fn());

vi.mock('../../../../lib/pdf/savePdf', () => ({ savePdf }));

/** Beide Adapter (jsPDF und PDFKit, @DR-064) bekommen denselben Wächter um `finish`; welcher gilt, wählt `PDF_SURFACE`. */
function guarded<S extends { finish: () => Promise<Uint8Array> }>(surface: S): S {
  return new Proxy(surface, {
    get(target, key, receiver) {
      if (key !== 'finish') {
        return Reflect.get(target, key, receiver) as unknown;
      }
      return (): Promise<Uint8Array> => {
        finishCalls.count += 1;
        return finishCalls.fail ? Promise.reject(new Error('Bild defekt')) : target.finish();
      };
    },
  });
}

vi.mock('../../../../lib/pdf/surface/jspdfSurface', async importOriginal => {
  const original = await importOriginal<typeof import('../../../../lib/pdf/surface/jspdfSurface')>();
  return { ...original, createJspdfSurface: async (...args: Parameters<typeof original.createJspdfSurface>) => guarded(await original.createJspdfSurface(...args)) };
});
vi.mock('../../../../lib/pdf/surface/pdfkitSurface', async importOriginal => {
  const original = await importOriginal<typeof import('../../../../lib/pdf/surface/pdfkitSurface')>();
  return { ...original, createPdfkitSurface: async (...args: Parameters<typeof original.createPdfkitSurface>) => guarded(await original.createPdfkitSurface(...args)) };
});

afterEach(() => {
  savePdf.mockReset();
  finishCalls.count = 0;
  finishCalls.fail = false;
  vi.restoreAllMocks();
});

function context(): PdfExportContext {
  const tournament = hallencupTournament();
  return { tournament, schedule: hallencupSchedule(tournament), standings: [], audience: 'organizer', online: true, loadGraphics: () => Promise.resolve({}) };
}

describe('@DR-013 Beenden scheitert: keine Datei', () => {
  it('finish() wirft: savePdf wird nicht gerufen, der Dialog meldet den Fehler', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    finishCalls.fail = true;
    const { result } = renderHook(() => usePdfExport(context()));

    await act(async () => { await result.current.save('schedule'); });

    expect(savePdf).not.toHaveBeenCalled();
    expect(result.current.state.failed).toBe(true);
    expect(result.current.state.step).toBe('form');
  });

  it('Gegenprobe: ohne Fehler wird genau einmal beendet und genau einmal gespeichert', async () => {
    const { result } = renderHook(() => usePdfExport(context()));

    await act(async () => { await result.current.save('schedule'); });

    expect(finishCalls.count).toBe(1);
    expect(savePdf).toHaveBeenCalledTimes(1);
    const [bytes, filename] = savePdf.mock.calls[0] as [Uint8Array, string];
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    expect(filename).toMatch(/\.pdf$/);
  });
});
