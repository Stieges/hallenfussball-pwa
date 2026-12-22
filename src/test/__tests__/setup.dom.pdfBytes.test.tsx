/**
 * @DR-064: Tests mit DOM erzeugen PDFs über PDFKit in Node. Dort kennt jsdom ein eigenes `Uint8Array`; PDFKit prüft
 * `data instanceof Uint8Array` und hielte die Bytes des Node-`zlib` sonst für Text und verdürbe jeden komprimierten Strom
 * (pdfjs: „Bad FCHECK in flate stream“). Das Test-Setup muss Node-Puffer deshalb als `Uint8Array` gelten lassen.
 */
import zlib from 'zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openSurface } from '../../lib/pdf/surface/open';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('@DR-064 Uint8Array im DOM-Test', () => {
  it('ein Node-Puffer (zlib) ist ein Uint8Array', () => {
    expect(zlib.deflateSync(Buffer.from('abc')) instanceof Uint8Array).toBe(true);
  });

  it('ein Uint8Array bleibt eines, andere Werte nicht', () => {
    expect(new Uint8Array(1) instanceof Uint8Array).toBe(true);
    expect([] instanceof Uint8Array).toBe(false);
    expect('abc' as unknown instanceof Uint8Array).toBe(false);
  });

  it('PDFKit schreibt den komprimierten Strom unverändert (zlib-Kopf 0x78 0x9C)', async () => {
    vi.stubEnv('PDF_SURFACE', 'pdfkit');
    const { surface } = await openSurface({ orientation: 'portrait', format: 'a4', fonts: undefined, tagged: false });
    surface.text('Hallo', 10, 10);
    const bytes = await surface.finish();
    const text = Buffer.from(bytes).toString('latin1');
    const start = text.indexOf('stream\n') + 'stream\n'.length;
    expect([bytes[start], bytes[start + 1]]).toEqual([0x78, 0x9c]);
  });
});
