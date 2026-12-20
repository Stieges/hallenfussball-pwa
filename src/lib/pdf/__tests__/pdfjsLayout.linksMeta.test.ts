/**
 * Selbsttest der Erweiterung von `pdfjsLayout.ts` (PDF-Paket V1): Link-Flächen (`getAnnotations`) und Eigenschaften der
 * Datei (`getMetadata`) an einem Mini-PDF mit bekannten Werten aus dem echten jsPDF.
 *
 * Dazu der Spike „Metadaten-Unicode“ (Review G2): jsPDF schreibt den Titel mit U+2013, Umlaut und Kyrillisch so, dass
 * pdfjs ihn unverändert zurückliest. Damit setzt T7a den Titel direkt über `setDocumentProperties` (@DR-039).
 */
import { describe, expect, it } from 'vitest';
import { createJspdfSurface } from '../surface/jspdfSurface';
import type { PdfSurface } from '../surface/types';
import { readLayout, readMetadata } from './pdfjsLayout';

const TOL = 0.1;
const URL = 'https://hallenfussball-pwa.vercel.app/#/live/K7M2QX';

/** Alle Adapter der Zeichenschicht; ab Task 11 kommt PDFKit dazu (das Messwerkzeug gilt für jeden). */
const ADAPTERS = [{ name: 'jsPDF', create: () => createJspdfSurface({ orientation: 'portrait', format: 'a4', fonts: undefined, tagged: false }) }];

async function miniPdf(create: () => Promise<PdfSurface>, setup: (surface: PdfSurface) => void): Promise<Uint8Array> {
  const surface = await create();
  surface.text('x', 20, 20);
  setup(surface);
  return surface.finish();
}

describe.each(ADAPTERS)('pdfjsLayout: Link-Flächen (getAnnotations, $name)', ({ create }) => {
  it('ein Link 37,6 × 37,8 mm bei (150, 30) mit Adresse auf ±0,1 mm', async () => {
    const [page] = await readLayout(await miniPdf(create, surface => surface.link(150, 30, 37.6, 37.8, URL, 'Zuschauer-Seite')));
    const [link] = page?.links ?? [];

    expect(page?.links).toHaveLength(1);
    expect(link?.url).toBe(URL);
    expect(Math.abs((link?.x ?? 0) - 150)).toBeLessThanOrEqual(TOL);
    expect(Math.abs((link?.y ?? 0) - 30)).toBeLessThanOrEqual(TOL);
    expect(Math.abs((link?.w ?? 0) - 37.6)).toBeLessThanOrEqual(TOL);
    expect(Math.abs((link?.h ?? 0) - 37.8)).toBeLessThanOrEqual(TOL);
  });

  it('Links je Seite getrennt: Seite 2 hat ihren eigenen', async () => {
    const pages = await readLayout(await miniPdf(create, surface => {
      surface.link(10, 10, 5, 5, URL, 'Seite 1');
      surface.addPage();
      surface.link(20, 20, 25.4, 25.4, `${URL}?s=2`, 'Seite 2');
    }));

    expect(pages.map(p => p.links.map(l => l.url))).toEqual([[URL], [`${URL}?s=2`]]);
  });

  it('Gegenbeispiel: ohne Link keine Link-Fläche', async () => {
    const [page] = await readLayout(await miniPdf(create, () => undefined));

    expect(page?.links).toEqual([]);
  });
});

describe.each(ADAPTERS)('pdfjsLayout: Eigenschaften der Datei (getMetadata, $name)', ({ create }) => {
  it('Sprache aus setLanguage', async () => {
    const meta = await readMetadata(await miniPdf(create, surface => surface.setDocumentInfo({ title: '', lang: 'en' })));

    expect(meta.lang).toBe('en');
  });

  it('Gegenbeispiel: ohne Titel und Sprache bleiben beide leer', async () => {
    const meta = await readMetadata(await miniPdf(create, () => undefined));

    expect(meta).toEqual({ title: undefined, lang: undefined });
  });
});

describe.each(ADAPTERS)('Spike Metadaten-Unicode (@DR-039, Review G2): Titel kommt unverändert zurück ($name)', ({ create }) => {
  it.each([
    'Hallencup Nord – Spielplan',
    'Hallencup Süd – Spielplan',
    'Кубок Север – Spielplan',
    'Hallencup Nord – Schedule',
    // Kyrillisch mit den Bytes 0x28/0x29/0x5C in UTF-16 (Щ = 04 29, Ќ = 04 0C, ќ = 04 5C) und Klammern/Backslash im Text
    'Щука ќ (U13) \\ Cup – Spielplan',
    'U13 Qualiturnier um den „Franz Schützinger Cup“ – Spielplan',
  ])('%s', async title => {
    const meta = await readMetadata(await miniPdf(create, surface => surface.setDocumentInfo({ title, lang: 'de' })));

    expect(meta.title).toBe(title);
    expect(meta.lang).toBe('de');
  });
});
