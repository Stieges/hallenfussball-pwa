// @vitest-environment node
/**
 * @PW-001 @PW-004 Die Annahmen A1 bis A14 des Plans über PDFKit (Task 9), je eine gegen das echte Modul (pdfkit 0.21.0, fontkit 3.1.1).
 * Was sich als falsch oder überholt erwies, steht im Test; die Abweichungen vom Plan stehen im Bericht des Tasks.
 * Messwerkzeug: pdfjs (fertiges PDF), nie der Aufruf der Bibliothek.
 */
import { existsSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { asText, newDoc, openPdf } from './pdfkitSupport';

const ROOT = fileURLToPath(new URL('../../../../../', import.meta.url));
const MM_PER_PT = 25.4 / 72;
const FONT_SIZE = 20;

describe('A1 font: null im Konstruktor', () => {
  it('der Browserbau braucht keine Standardschrift, wenn `font: null` gesetzt ist; ohne wirft er (0.21: registerStdFonts)', async () => {
    const browser = (await import(pathToFileURL(`${ROOT}node_modules/pdfkit/js/pdfkit.browser.mjs`).href)) as { PDFDocument: new (options?: object) => unknown };

    expect(() => new browser.PDFDocument({ font: null })).not.toThrow();
    expect(() => new browser.PDFDocument()).toThrow(/Standard font "Helvetica" is not registered/);
  });
});

describe('A2 Optionen und Titel/Sprache', () => {
  it('tagged, PDF/UA, 1.7, lang und displayTitle beim Anlegen: Sprache, Titel, Kennung im Dokument', async () => {
    const doc = newDoc({ lang: 'de', displayTitle: true, info: { Title: 'Hallencup Nord' }, bufferPages: false });
    doc.font('r').fontSize(10).text('x', 10, 10, { lineBreak: false });
    const bytes = await doc.bytes();
    const meta = await (await openPdf(bytes)).getMetadata();

    expect(asText(bytes).startsWith('%PDF-1.7')).toBe(true);
    expect((meta.info as { Language?: string }).Language).toBe('de');
    expect((meta.info as { Title?: string }).Title).toBe('Hallencup Nord');
    expect(asText(bytes)).toMatch(/\/MarkInfo/);
    expect(asText(bytes)).toMatch(/pdfuaid:part/);
    expect(asText(bytes)).toMatch(/DisplayDocTitle true/);
  });

  it('FESTLEGUNG: Titel und Sprache lassen sich nach dem Anlegen setzen (vor `end`): `info.Title`, `_root.data.Lang`, `ViewerPreferences`', async () => {
    const doc = newDoc({ lang: undefined });
    doc.font('r').fontSize(10).text('x', 10, 10, { lineBreak: false });
    doc.info.Title = 'Hallencup Nord – Schedule';
    (doc as unknown as { _root: { data: Record<string, unknown> } })._root.data.Lang = new String('en');
    (doc as unknown as { _root: { data: Record<string, unknown> } })._root.data.ViewerPreferences = doc.ref({ DisplayDocTitle: true });
    const bytes = await doc.bytes();
    const info = (await (await openPdf(bytes)).getMetadata()).info as { Title?: string; Language?: string };

    expect(info.Title).toBe('Hallencup Nord – Schedule');
    expect(info.Language).toBe('en');
    expect(asText(bytes)).toMatch(/DisplayDocTitle true/);
  });

  it('@BM-059 Erzeuger-Angaben ohne Personendaten: Producer/Creator „PDFKit“, kein Autor', async () => {
    const doc = newDoc();
    doc.font('r').fontSize(10).text('x', 10, 10, { lineBreak: false });
    const info = (await (await openPdf(await doc.bytes())).getMetadata()).info as Record<string, unknown>;

    expect(info['Producer']).toBe('PDFKit');
    expect(info['Creator']).toBe('PDFKit');
    expect(info['Author']).toBeUndefined();
  });
});

describe('A3 Struktur-API und Markierungen', () => {
  it('`struct`, `markStructureContent`, `markContent`, `endMarkedContent`, `addStructure` sind öffentlich', () => {
    const doc = newDoc();

    for (const name of ['struct', 'markStructureContent', 'markContent', 'endMarkedContent', 'addStructure'] as const) {
      expect(typeof doc[name]).toBe('function');
    }
  });

  it('Markierungen lassen sich NICHT verschachteln: `markContent("Artifact")` schließt die offene Markierung, der Rest des Satzes bleibt unmarkiert', async () => {
    const doc = newDoc();
    doc.font('r').fontSize(10);
    const root = doc.struct('Document');
    doc.addStructure(root);
    const p = doc.struct('P');
    root.add(p);
    p.add(doc.markStructureContent('P'));
    doc.text('a', 10, 10, { lineBreak: false });
    doc.markContent('Artifact');
    doc.rect(1, 1, 5, 5).fill();
    doc.endMarkedContent();
    doc.text('b', 20, 10, { lineBreak: false });
    doc.endMarkedContent();
    p.end();
    root.end();
    const ops = (asText(await doc.bytes()).match(/BDC|BMC|EMC|BT|ET/g) ?? []).join(' ');

    // Das zweite `ET` steht nach „EMC“ des Artefakts außerhalb jeder Markierung: ein überzähliges `EMC` am Ende
    expect(ops).toBe('BDC BT ET EMC BMC EMC BT ET EMC');
  });

  it('Gleich neben dem Artefakt: Inhalt, Ende, Artefakt, Ende, Inhalt, Ende ist sauber ausgeglichen (Modell der Schicht: jeder `text()` markiert einzeln)', async () => {
    const doc = newDoc();
    doc.font('r').fontSize(10);
    const root = doc.struct('Document');
    doc.addStructure(root);
    const p = doc.struct('P');
    root.add(p);
    p.add(doc.markStructureContent('P'));
    doc.text('a', 10, 10, { lineBreak: false });
    doc.endMarkedContent();
    doc.markContent('Artifact');
    doc.rect(1, 1, 5, 5).fill();
    doc.endMarkedContent();
    p.add(doc.markStructureContent('P'));
    doc.text('b', 20, 10, { lineBreak: false });
    doc.endMarkedContent();
    p.end();
    root.end();
    const text = asText(await doc.bytes());

    expect((text.match(/BDC|BMC/g) ?? []).length).toBe((text.match(/EMC/g) ?? []).length);
  });
});

describe('A4 CIDSet bei `subset: "PDF/UA"`', () => {
  it('mit PDF/UA schreibt PDFKit ein CIDSet je Schrift; ohne `subset` nicht (dann aber auch keine PDF/UA-Kennung)', async () => {
    const withUa = newDoc();
    withUa.font('r').fontSize(10).text('Hallo', 10, 10, { lineBreak: false });
    const without = newDoc({ subset: undefined });
    without.font('r').fontSize(10).text('Hallo', 10, 10, { lineBreak: false });
    const [a, b] = [asText(await withUa.bytes()), asText(await without.bytes())];

    expect(a).toMatch(/\/CIDSet/);
    expect(a).toMatch(/pdfuaid:part/);
    expect(b).not.toMatch(/\/CIDSet/);
    expect(b).not.toMatch(/pdfuaid:part/);
  });

  it('UMGEHUNG: `subset` nur beim Beenden der Schriften auf 0, danach 1 → kein CIDSet, PDF/UA-Kennung bleibt (Task 12 baut sie ein; veraPDF belegt sie in Task 18)', async () => {
    const doc = newDoc();
    doc.font('r').fontSize(10).text('Hallo', 10, 10, { lineBreak: false });
    const patchable = doc as unknown as { subset: number; endMarkings: () => void };
    const original = patchable.endMarkings.bind(doc);
    patchable.endMarkings = (): void => { patchable.subset = 1; original(); };
    patchable.subset = 0;
    const text = asText(await doc.bytes());

    expect(text).not.toMatch(/\/CIDSet/);
    expect(text).toMatch(/pdfuaid:part/);
  });
});

describe('A5 Link mit Contents und Strukturelement', () => {
  it('`doc.link(x, y, w, h, url, { Contents, structParent })`: die Annotation trägt `Contents` und hängt als Kind im `Link`-Element', async () => {
    const doc = newDoc();
    doc.font('r').fontSize(10);
    const root = doc.struct('Document');
    doc.addStructure(root);
    const link = doc.struct('Link');
    root.add(link);
    link.add(doc.markStructureContent('Link'));
    doc.text('Live', 10, 10, { lineBreak: false });
    doc.endMarkedContent();
    // `structParent` und `Contents` als String-Objekt kennt @types/pdfkit (0.17) nicht
    const linkOptions = { Contents: new String('Live-Seite'), structParent: link } as unknown as PDFKit.Mixins.AnnotationOption;
    doc.link(10, 10, 40, 12, 'https://example.org/x', linkOptions);
    link.end();
    root.end();
    const page = await (await openPdf(await doc.bytes())).getPage(1);
    const [annotation] = (await page.getAnnotations()) as Array<{ url: string; contentsObj: { str: string } }>;
    const tree = JSON.stringify(await page.getStructTree());

    expect(annotation?.url).toBe('https://example.org/x');
    expect(annotation?.contentsObj.str).toBe('Live-Seite');
    expect(tree).toMatch(/"role":"Link","children":\[\{"type":"content"[^\]]*\{"type":"annotation"/);
  });
});

describe('A6 brotli-Alias', () => {
  it('fontkit lädt im Browserbau `brotli/decompress.js` (nur für WOFF2); `vite.config.ts` ersetzt es durch einen Stub. Den Beweis im Bündel liefert `bundle.build.test.ts`', () => {
    const fontkit = readFileSync(`${ROOT}node_modules/fontkit/package.json`, 'utf8');
    const config = readFileSync(`${ROOT}vite.config.ts`, 'utf8');

    expect(fontkit).toContain('"brotli"');
    expect(config).toMatch(/'brotli\/decompress\.js'/);
    expect(existsSync(`${ROOT}src/lib/pdf/surface/brotliStub.ts`)).toBe(true);
  });
});

describe('A7 ActualText', () => {
  it('`doc.struct("Span", { actual })` erscheint in pdfjs als `alt` des Spans; „/E“ wird nicht gelesen und nicht verwendet', async () => {
    const doc = newDoc();
    doc.font('r').fontSize(10);
    const root = doc.struct('Document');
    doc.addStructure(root);
    const p = doc.struct('P');
    root.add(p);
    const span = doc.struct('Span', { actual: 'Schiedsrichter' });
    p.add(span);
    span.add(doc.markStructureContent('Span'));
    doc.text('SR', 10, 10, { lineBreak: false });
    doc.endMarkedContent();
    span.end();
    p.end();
    root.end();
    const tree = JSON.stringify(await (await (await openPdf(await doc.bytes())).getPage(1)).getStructTree());

    expect(tree).toContain('"role":"Span"');
    expect(tree).toContain('"alt":"Schiedsrichter"');
  });
});

describe('A8 Grundlinie', () => {
  it('Text-y von PDFKit ist die Oberkante: y = Grundlinie − Ascender · Größe, Ascender aus `doc._font.ascender` (je 1000 Einheiten)', async () => {
    const doc = newDoc();
    doc.font('r').fontSize(FONT_SIZE);
    const ascender = (doc as unknown as { _font: { ascender: number } })._font.ascender;
    const baselinePt = 100;
    doc.text('H', 10, baselinePt - (ascender / 1000) * FONT_SIZE, { lineBreak: false });
    const page = await (await openPdf(await doc.bytes())).getPage(1);
    const [item] = (await page.getTextContent()).items as Array<{ transform: number[] }>;
    const fromTop = (page.getViewport({ scale: 1 }).height - (item?.transform[5] ?? 0)) * MM_PER_PT;

    expect(fromTop).toBeCloseTo(baselinePt * MM_PER_PT, 3);
  });
});

describe('A9 einzeln gesetzte Wörter', () => {
  it('jeder `text()`-Aufruf ist ein eigenes Textstück (kein Leerzeichen dazwischen); `continued: true` brauchen wir nicht', async () => {
    const doc = newDoc();
    doc.font('r').fontSize(10);
    doc.text('Hallo', 10, 10, { lineBreak: false });
    doc.text('Welt', 30, 10, { lineBreak: false });
    const page = await (await openPdf(await doc.bytes())).getPage(1);
    const items = ((await page.getTextContent()).items as Array<{ str: string }>).map(i => i.str);

    expect(items).toEqual(['Hallo', 'Welt']);
  });
});

describe('A10 Strom sammeln', () => {
  it('es gibt kein `save()` für Dateien (`save` ist der Grafikzustand `q`), der Strom kommt über `data`/`end`; ein zweites `end()` wirft nicht, schreibt aber nichts mehr', async () => {
    const doc = newDoc();
    doc.font('r').fontSize(10).text('Hi', 1, 1, { lineBreak: false });
    const first = await doc.bytes();

    expect((doc as unknown as { output?: unknown }).output).toBeUndefined();
    expect(() => doc.end()).not.toThrow();
    expect(first.length).toBeGreaterThan(1000);
    expect(asText(first.slice(0, 5))).toBe('%PDF-');
    expect(asText(first.slice(-6))).toMatch(/%%EOF/);
  });
});

describe('A11 und A12 Breiten und Umbruch', () => {
  it('`widthOfString` braucht gesetzte Schrift; die Breite gleicht dem früheren jsPDF-Wert (FC Nord, 14 pt fett, 19,6398 mm), Kerning macht sie hier nicht schmaler', () => {
    const doc = newDoc();

    expect(() => doc.widthOfString('a')).toThrow();
    doc.font('b').fontSize(14);
    expect(doc.widthOfString('FC Nord') * MM_PER_PT).toBeCloseTo(19.6398, 4);
    doc.font('r').fontSize(10);
    expect(doc.widthOfString('AV')).toBeCloseTo(doc.widthOfString('A') + doc.widthOfString('V'), 6);
  });

  it('der Zeilenabstand von PDFKit (`currentLineHeight`) ist nicht der von jsPDF: der Adapter bricht selbst um und setzt jede Zeile einzeln', () => {
    const doc = newDoc();
    doc.font('r').fontSize(10);

    expect(doc.currentLineHeight()).toBeCloseTo(12.0996, 3);
  });
});

describe('A13 Scope für TH', () => {
  it('über `element.dictionary.data.A = ref({ O: "Table", Scope })` setzbar; pdfjs liest es als `scope`', async () => {
    const doc = newDoc();
    doc.font('r').fontSize(10);
    const root = doc.struct('Document');
    doc.addStructure(root);
    const table = doc.struct('Table');
    root.add(table);
    const row = doc.struct('TR');
    table.add(row);
    const th = doc.struct('TH');
    row.add(th);
    const dictionary = (th as unknown as { dictionary: { data: Record<string, unknown> } }).dictionary;
    const attributes = doc.ref({ O: 'Table', Scope: 'Column' });
    attributes.end(undefined);
    dictionary.data['A'] = attributes;
    th.add(doc.markStructureContent('TH'));
    doc.text('Kopf', 10, 10, { lineBreak: false });
    doc.endMarkedContent();
    th.end();
    row.end();
    table.end();
    root.end();
    const tree = JSON.stringify(await (await (await openPdf(await doc.bytes())).getPage(1)).getStructTree());

    expect(tree).toContain('"role":"TH"');
    expect(tree).toContain('"scope":"Column"');
  });
});

describe('A14 Helvetica für den Rückfall im selben Chunk', () => {
  it('0.21 liefert die Standardschrift-Daten als eigene Module (`pdfkit/standard-fonts/Helvetica`); sie enthalten 62 Kerning-Paare (Plan nahm keine an: nur Rückfall, kein Layout-Vertrag); sie gehören statisch in den Chunk des Adapters (kein zweiter Lazy-Chunk)', async () => {
    const regular = await import('pdfkit/standard-fonts/Helvetica');
    const boldFace = await import('pdfkit/standard-fonts/HelveticaBold');
    const gzipBytes = (name: string): number => gzipSync(readFileSync(`${ROOT}node_modules/pdfkit/js/standard-fonts/${name}.mjs`)).length;

    expect(regular.default.name).toBe('Helvetica');
    expect(boldFace.default.name).toBe('Helvetica-Bold');
    expect(Object.keys(regular.default.kernPairs ?? {}).length).toBeGreaterThan(0);
    // Beide Schnitte zusammen wenige KB (gzip): kein Streit um das Bundle-Budget (Q5)
    expect(gzipBytes('Helvetica') + gzipBytes('HelveticaBold')).toBeLessThan(4 * 1024);
  });
});
