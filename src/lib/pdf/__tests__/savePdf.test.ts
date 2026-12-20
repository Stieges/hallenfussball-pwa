// @vitest-environment jsdom
/**
 * `savePdf` (@DR-012, @DR-013): die einzige Stelle, die ein fertiges PDF als Datei speichert. Abgefangen wird am DOM
 * (`URL.createObjectURL`, Klick auf `<a download>`), kein Mock einer PDF-Bibliothek.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { savePdf } from '../savePdf';

describe('savePdf', () => {
  let clicked: Array<{ download: string; href: string }>;
  let blobs: Blob[];

  beforeEach(() => {
    clicked = [];
    blobs = [];
    vi.stubGlobal('URL', Object.assign(URL, {
      createObjectURL: (blob: Blob): string => { blobs.push(blob); return 'blob:test'; },
      revokeObjectURL: vi.fn(),
    }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click(this: HTMLAnchorElement) {
      clicked.push({ download: this.download, href: this.href });
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('speichert mit dem Dateinamen und dem Typ application/pdf', () => {
    savePdf(new TextEncoder().encode('%PDF-1.4'), 'Hallencup_Nord_Spielplan.pdf');

    expect(clicked).toEqual([{ download: 'Hallencup_Nord_Spielplan.pdf', href: 'blob:test' }]);
    expect(blobs[0]?.type).toBe('application/pdf');
    expect(blobs[0]?.size).toBe(8);
  });

  it('räumt auf: kein Anker bleibt im Dokument, die Adresse wird erst verzögert freigegeben (Safari/iOS)', () => {
    vi.useFakeTimers();
    savePdf(new Uint8Array([1, 2, 3]), 'a.pdf');

    expect(document.querySelectorAll('a[download]')).toHaveLength(0);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(40_000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test');
    vi.useRealTimers();
  });
});
