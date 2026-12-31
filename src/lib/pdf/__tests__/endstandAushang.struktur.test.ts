/**
 * Strukturbaum von Endstand und Aushang, Sprache und Titel je Ausdruck (Plan PDFKit-Umstieg, Task 14; @DR-058 Lesereihenfolge,
 * @DR-060 Sprache, @DR-061 Ersatztexte, @DR-054 Finalrunde, @DR-052 Siegerehrung, @DR-051 Tabellen, @BM-059 keine Personendaten).
 * Nur gegen PDFKit: der jsPDF-Adapter schreibt keine Struktur. Gelesen wird der Baum aus dem fertigen PDF (`readStruct`).
 * Entscheidung Siegerehrung: die Platzliste ist eine Folge von Absätzen (`P`, ein Platz je Absatz, Nummer und Name zusammen), die
 * Torschützenliste eine `Table` mit Kopfzellen Rang | Verein | Nr. | Tore (die Spalten tragen Bedeutung, die Plätze sind eine einfache Liste).
 */
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FALL_B_KONTAKT } from './fixtures/handzettelFaelle';
import { handzettelPdf } from './handzettelPdf';
import { endstandHallencup, endstandPdf } from './endstandSupport';
import { noticePdf } from './pdfNoticeSupport';
import { fixtureLogo } from './pdfLogoFixture';
import { colSpansIn, findAll, outline, readStruct, unmarkedOps, type StructNode } from './pdfjsStruct';
import { translatorFor } from './pdfText';
import { readMetadata } from './pdfjsLayout';

beforeEach(() => { vi.stubEnv('PDF_SURFACE', 'pdfkit'); });
afterEach(() => { vi.unstubAllEnvs(); });

const STANDARD_FONTS = fileURLToPath(new URL('../../../../node_modules/pdfjs-dist/standard_fonts/', import.meta.url));
const LOCALES = ['de', 'en'] as const;
const QR_ALT = { de: 'QR-Code zur Spielplan-Seite des Turniers', en: 'QR code for the tournament schedule page' } as const;

const trim = (node: StructNode): string => (node.text ?? '').replace(/\s+/g, ' ').trim();

describe.each(LOCALES)('@DR-058 @DR-054 @DR-052 @DR-051 Endstand: Strukturbaum (%s)', locale => {
  const t = translatorFor(locale);
  const options = { locale, translate: t } as const;

  it('Tabellen und Finalrunden-Raster sind Table mit Kopfzellen (scope Column); Rundennamen sind Kopfzellen (scope Row)', async () => {
    const { bytes } = await endstandPdf(endstandHallencup(), options);
    const root = await readStruct(bytes);
    const tables = findAll(root, 'Table');
    expect(tables.length).toBeGreaterThanOrEqual(3);
    for (const table of tables) {
      const kopf = table.children[0];
      expect(kopf?.role, 'erste Zeile der Tabelle').toBe('TR');
      expect(kopf?.children.every(cell => cell.role === 'TH' && cell.scope === 'Column')).toBe(true);
    }
    const finale = tables.find(table => findAll(table, 'TH').some(th => th.scope === 'Row'));
    expect(finale, 'Raster der Finalrunde: Rundennamen als Kopfzellen (scope Zeile)').toBeDefined();
    expect(findAll(finale!, 'TH').some(th => trim(th) === t('pdf.result'))).toBe(true);
    // PDF/UA 7.2-43: jede Zeile der Finalrunde hat gleich viele Spalten wie der Kopf, die Rundenzeile über ColSpan (kein Filter)
    const breite = finale?.children[0]?.children.length;
    const spannen = colSpansIn(bytes);
    const rundenzeilen = tables.flatMap(table => table.children).filter(tr => tr.children.length === 1 && tr.children[0]?.scope === 'Row').length;
    expect(rundenzeilen, 'es gibt Rundenzeilen').toBeGreaterThan(0);
    expect(spannen, 'ein ColSpan je Rundenzeile, keiner mehr und keiner weniger').toHaveLength(rundenzeilen);
    expect(spannen.every(spanne => spanne === breite)).toBe(true);
    for (const tr of finale?.children ?? []) {
      const rundenzeile = tr.children.length === 1 && tr.children[0]?.scope === 'Row';
      expect(rundenzeile ? (spannen[0] ?? 0) : tr.children.length).toBe(breite);
    }
  });

  it('alle Zeichen- und Malbefehle stehen in einer Markierung (kein unmarkierter Inhalt, PDF/UA 7.1-3)', async () => {
    const { bytes } = await endstandPdf(endstandHallencup(), options);
    expect(await unmarkedOps(bytes)).toEqual([]);
  });

  it('Siegerehrung: Überschriften „Platzierung“ und „Torschützen“ als H2, Plätze als Absätze, Torschützen als Table mit Rang | Verein | Nr. | Tore', async () => {
    const { bytes } = await endstandPdf(endstandHallencup(), options);
    const root = await readStruct(bytes);
    const h2 = findAll(root, 'H2').map(trim);
    expect(h2).toContain(t('pdf.finalRanking'));
    expect(h2).toContain(t('pdf.ceremony.scorers'));
    const plaetze = findAll(root, 'P').map(trim).filter(text => text.startsWith("1."));
    expect(plaetze.length).toBeGreaterThan(0);
    const schuetzen = findAll(root, 'Table').find(table => findAll(table, 'TH').some(th => trim(th) === t('pdf.ceremony.club')));
    expect(schuetzen, 'Torschützen-Tabelle').toBeDefined();
    expect(findAll(schuetzen!, 'TH').map(trim)).toEqual([t('pdf.ceremony.rank'), t('pdf.ceremony.club'), t('short:tabellenkopf.number'), t('pdf.goals')]);
    const zeilen = (schuetzen?.children ?? []).slice(1);
    expect(zeilen.length).toBeGreaterThan(0);
    expect(zeilen.every(tr => tr.children.length === 4)).toBe(true);
  });

  it('Fußzeile je Seite wie im Spielplan: Sect mit P und Link, Fuß von Seite 1 vor dem ersten Inhalt von Seite 2', async () => {
    const { bytes, pages } = await endstandPdf(endstandHallencup(), options);
    const root = await readStruct(bytes);
    const fuesse = root.children.filter(node => node.role === 'Sect');
    expect(fuesse).toHaveLength(pages.length);
    expect(fuesse.every(fuss => fuss.children.some(child => child.role === 'P'))).toBe(true);
    const ersterVonSeite2 = root.children.findIndex(node => node.page === 2);
    const fussSeite1 = root.children.findIndex(node => node.role === 'Sect' && node.page === 1);
    expect(fussSeite1).toBeLessThan(ersterVonSeite2);
    expect(outline(root).join('\n')).not.toMatch(/Seite \d+ von|Page \d+ of/);
  });
});

describe.each(LOCALES)('@DR-058 @DR-061 Aushang: Strukturbaum (%s)', locale => {
  it('H1 Turniername, QR als Figure mit Ersatztext, Aufruf, Schritte und Adresse als Absätze, Link mit Beschreibung', async () => {
    const { build, pages } = await noticePdf({}, { locale, translate: translatorFor(locale), logoLeft: fixtureLogo(2) });
    expect(build.ok).toBe(true);
    const root = await readStruct(build.ok ? build.bytes : new Uint8Array());
    const h1 = findAll(root, 'H1');
    expect(h1).toHaveLength(1);
    expect(trim(h1[0]).replace(/\s/g, '')).toContain('HallencupNord');
    const alts = findAll(root, 'Figure').map(figure => figure.alt);
    expect(alts).toContain(QR_ALT[locale]);
    expect(alts).toContain('Logo Hallencup Nord');
    expect(findAll(root, 'P').length).toBeGreaterThanOrEqual(3);
    expect(findAll(root, 'Link').length).toBe(1);
    expect(pages[0]?.links).toHaveLength(1);
    expect(pages[0]?.links[0]?.description).toMatch(locale === 'de' ? /^Live-Ergebnisse öffnen: / : /^Open live results: /);
  });
});

/** Dateieigenschaften, wie sie ein Vorlese-Programm und das Betriebssystem lesen (Titel, Sprache, XMP); pdfjs kennt `DisplayDocTitle` nicht, es steht im Dictionary der ViewerPreferences. */
async function eigenschaften(bytes: Uint8Array): Promise<{ info: Record<string, unknown>; xmp: string; displayTitle: boolean }> {
  const doc = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false, standardFontDataUrl: STANDARD_FONTS }).promise;
  const { info, metadata } = await doc.getMetadata();
  const raw = Buffer.from(bytes).toString('latin1');
  const prefs = /\/ViewerPreferences (\d+) 0 R/.exec(raw)?.[1];
  const displayTitle = prefs !== undefined && new RegExp(`\\n${prefs} 0 obj\\s*<<[^>]*\\/DisplayDocTitle true`).test(raw);
  return { info: info as Record<string, unknown>, xmp: metadata === null ? '' : JSON.stringify(metadata.getRaw()), displayTitle };
}

describe.each(LOCALES)('@DR-060 @DR-039 @BM-059 Sprache und Titel je Ausdruck (%s)', locale => {
  const t = translatorFor(locale);
  const suffix = t('pdf.sheet.titleSuffix');
  const faelle = [
    ['Spielplan', async () => (await handzettelPdf(FALL_B_KONTAKT, { locale, options: { includeScores: true } })).bytes, `${FALL_B_KONTAKT.titel} – ${suffix}`],
    ['Spielplan ohne Ergebnisse', async () => (await handzettelPdf(FALL_B_KONTAKT, { locale, options: { edition: 'blank' } })).bytes, `${FALL_B_KONTAKT.titel} – ${suffix}`],
    ['Endstand', async () => (await endstandPdf(endstandHallencup(), { locale, translate: t })).bytes, `Hallencup Nord – ${suffix}`],
    ['Aushang', async () => { const { build } = await noticePdf({}, { locale, translate: t }); return build.ok ? build.bytes : new Uint8Array(); }, `Hallencup Nord – ${t('pdf.notice.titleSuffix')}`],
  ] as const;

  it.each(faelle)('%s: Sprache der Datei, Titel nach dem Namensmuster, Titel statt Dateiname in der Titelleiste', async (_name, bauen, titel) => {
    const bytes = await bauen();
    expect(await readMetadata(bytes)).toEqual({ title: titel, lang: locale });
    expect((await eigenschaften(bytes)).displayTitle).toBe(true);
  });

  it.each(faelle)('%s: Teamnamen in der anderen Sprache tragen kein eigenes lang (Sprache gilt für das ganze Dokument)', async (_name, bauen) => {
    const root = await readStruct(await bauen());
    const alle = (node: StructNode): StructNode[] => [node, ...node.children.flatMap(alle)];
    expect(alle(root).filter(node => node.lang !== undefined)).toEqual([]);
  });

  it.each(faelle)('%s: Dateieigenschaften ohne Personendaten (kein Autor, kein Ansprechpartner, kein Veranstalter)', async (_name, bauen) => {
    ohnePersonendaten(await eigenschaften(await bauen()));
  });

  it.each(faelle)('%s: auch am 30.12. um 17:11 – das Erstellungsdatum enthält „0171“ und zählt nicht als Telefonnummer', async (_name, bauen) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 30, 17, 11)));
    try {
      const gelesen = await eigenschaften(await bauen());
      expect(String(gelesen.info['CreationDate'])).toContain('0171');
      ohnePersonendaten(gelesen);
    } finally {
      vi.useRealTimers();
    }
  });

  function ohnePersonendaten({ info, xmp }: { info: Record<string, unknown>; xmp: string }): void {
    // Die Datumsfelder sind Zahlenfolgen und können jede Ziffernfolge enthalten; alles andere wird durchsucht
    const { CreationDate: _erstellt, ModDate: _geaendert, ...angaben } = info;
    const alles = JSON.stringify(angaben) + xmp.replace(/<xmp:(CreateDate|ModifyDate|MetadataDate)>[^<]*<\/xmp:\1>/g, '');
    expect(info['Author']).toBeUndefined();
    expect(info['Subject']).toBeUndefined();
    expect(info['Keywords']).toBeUndefined();
    for (const personenbezug of ['Max Mustermann', '0171', 'fussballjugend', FALL_B_KONTAKT.veranstalter]) {
      expect(alles).not.toContain(personenbezug);
    }
  }
});
