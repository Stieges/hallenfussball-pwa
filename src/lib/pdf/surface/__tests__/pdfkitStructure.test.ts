/**
 * @DR-058 @DR-061 Struktur-Bausteine des PDFKit-Adapters (Task 12): Überschriften, Tabellen, Figure mit Alt, Link mit Beschreibung,
 * Ersatztext, Artefakt, strenger Modus. Gemessen wird am fertigen PDF über pdfjs (`readStruct`), nie am Aufruf der Bibliothek.
 */
import { describe, expect, it } from 'vitest';
import { fixtureLogo } from '../../__tests__/pdfLogoFixture';
import { readLayout, readMetadata } from '../../__tests__/pdfjsLayout';
import { colSpansIn, findAll, outline, readStruct, unmarkedOps } from '../../__tests__/pdfjsStruct';
import { createPdfkitSurface } from '../pdfkitSurface';
import type { PdfSurface } from '../types';

const base = { orientation: 'portrait', format: 'a4', fonts: undefined, tagged: true } as const;

async function surfaceWith(strictTags = false): Promise<PdfSurface> {
  const surface = await createPdfkitSurface({ ...base, strictTags });
  surface.setFont('helvetica', 'normal');
  surface.setFontSize(11);
  surface.setDocumentInfo({ title: 'Test', lang: 'de' });
  return surface;
}

describe('@DR-058 Überschriften und Absätze', () => {
  it('H1 mit Text steht als Document > H1 > Text im Baum', async () => {
    const surface = await surfaceWith();
    surface.tagged('H1', {}, () => surface.text('Titel', 10, 20));
    const tree = await readStruct(await surface.finish());

    expect(outline(tree)).toEqual(['Document', '  H1 „Titel“']);
  });

  it('die Reihenfolge im Baum ist die Aufrufreihenfolge, auch über addPage', async () => {
    const surface = await surfaceWith();
    surface.tagged('H1', {}, () => surface.text('Eins', 10, 20));
    surface.tagged('P', {}, () => surface.text('Zwei', 10, 30));
    surface.addPage();
    surface.tagged('P', {}, () => surface.text('Drei', 10, 20));
    const tree = await readStruct(await surface.finish());

    expect(tree.children.map(c => `${c.role}:${c.text}:${c.page}`)).toEqual(['H1:Eins:1', 'P:Zwei:1', 'P:Drei:2']);
  });
});

describe('@DR-058 Tabellen', () => {
  it('Table > TR > TH (scope Column) und TD in Zeilenreihenfolge', async () => {
    const surface = await surfaceWith();
    surface.tagged('Table', {}, () => {
      surface.tagged('TR', {}, () => {
        surface.tagged('TH', { scope: 'Column' }, () => surface.text('Heim', 10, 20));
        surface.tagged('TH', { scope: 'Column' }, () => surface.text('Gast', 50, 20));
      });
      surface.tagged('TR', {}, () => {
        surface.tagged('TD', {}, () => surface.text('FC Nord', 10, 30));
        surface.tagged('TD', {}, () => surface.text('SV Süd', 50, 30));
      });
    });
    const tree = await readStruct(await surface.finish());

    expect(outline(tree)).toEqual([
      'Document', '  Table', '    TR', '      TH „Heim“ [scope Column]', '      TH „Gast“ [scope Column]', '    TR', '      TD „FC Nord“', '      TD „SV Süd“',
    ]);
  });

  it('Zelle mit Fläche und Linie zwischen zwei Texten: beide Texte im selben TD, die Grafiken sind Artefakt', async () => {
    const surface = await surfaceWith();
    surface.setFillColor([200, 200, 200]);
    surface.tagged('Table', {}, () => surface.tagged('TR', {}, () => surface.tagged('TD', {}, () => {
      surface.text('Vorn', 10, 20);
      surface.rect(10, 22, 30, 5, 'F');
      surface.line(10, 30, 40, 30);
      surface.text('Hinten', 10, 40);
    })));
    const bytes = await surface.finish();
    const tree = await readStruct(bytes);

    expect(findAll(tree, 'TD').map(td => td.text)).toEqual(['VornHinten']);
    expect(findAll(tree, 'TD')).toHaveLength(1);
    // Die Grafiken sind gezeichnet (Layout), stehen aber nicht im Baum
    const [page] = await readLayout(bytes);
    expect(page?.rects.length).toBeGreaterThan(0);
    expect(page?.lines).toHaveLength(1);
  });
});

describe('@DR-061 Alternativtexte, Links, Ersatztext', () => {
  it('image in Figure trägt alt; eine Grafik außerhalb von Figure ist Artefakt', async () => {
    const surface = await surfaceWith();
    const logo = fixtureLogo(2);
    surface.tagged('Figure', { alt: 'Logo Hallencup Nord' }, () => surface.image(logo.data, logo.format, 10, 10, 20, 10));
    surface.image(logo.data, logo.format, 40, 10, 20, 10);
    const bytes = await surface.finish();
    const figures = findAll(await readStruct(bytes), 'Figure');

    expect(figures.map(f => f.alt)).toEqual(['Logo Hallencup Nord']);
    expect((await readLayout(bytes))[0]?.images).toHaveLength(2);
  });

  it('link mit Beschreibung: Annotation Contents und ein Link-Element im Baum', async () => {
    const surface = await surfaceWith();
    surface.tagged('Link', {}, () => {
      surface.text('Live', 10, 20);
      surface.link(10, 15, 20, 6, 'https://example.org/live/K7M2QX', 'Zuschauer-Seite');
    });
    const bytes = await surface.finish();

    expect(new TextDecoder('latin1').decode(bytes)).toContain('/Contents (Zuschauer-Seite)');
    expect(findAll(await readStruct(bytes), 'Link').map(l => l.text)).toEqual(['Live']);
  });

  it('link ohne umgebendes Link-Element legt ein eigenes an (Links sind nie im Artefakt)', async () => {
    const surface = await surfaceWith();
    surface.link(10, 15, 20, 6, 'https://example.org/x', 'Seite');
    const tree = await readStruct(await surface.finish());

    expect(findAll(tree, 'Link')).toHaveLength(1);
  });

  it('Span mit actualText: Knoten mit alt gleich dem Ersatztext (A7)', async () => {
    const surface = await surfaceWith();
    surface.tagged('P', {}, () => surface.tagged('Span', { actualText: 'Schiedsrichter' }, () => surface.text('SR', 10, 20)));
    const spans = findAll(await readStruct(await surface.finish()), 'Span');

    expect(spans.map(s => `${s.text}|${s.alt}`)).toEqual(['SR|Schiedsrichter']);
  });
});

describe('@DR-058 Artefakte und strenger Modus', () => {
  it('artifact: Inhalt steht nicht im Baum, aber im Dokument', async () => {
    const surface = await surfaceWith();
    surface.tagged('P', {}, () => surface.text('Inhalt', 10, 20));
    surface.artifact(() => surface.text('Seite 1 von 1', 10, 280));
    const bytes = await surface.finish();

    expect(outline(await readStruct(bytes))).toEqual(['Document', '  P „Inhalt“']);
    expect((await readLayout(bytes))[0]?.texts.map(t => t.str)).toEqual(['Inhalt', 'Seite 1 von 1']);
  });

  it('strictTags: Text ohne tagged, direkt in einem Behälter oder in einem Artefakt-freien Raum wirft', async () => {
    const surface = await surfaceWith(true);

    expect(() => surface.text('lose', 10, 10)).toThrow('strictTags');
    expect(() => surface.tagged('Table', {}, () => surface.text('im Behälter', 10, 10))).toThrow('Table');
  });

  it('ohne strictTags steht Text ohne Element als Span unter dem innersten Element (nie unmarkiert)', async () => {
    const surface = await surfaceWith(false);
    surface.text('lose', 10, 10);
    const tree = await readStruct(await surface.finish());

    expect(outline(tree)).toEqual(['Document', '  Span „lose“']);
  });

  it('Gegenprobe: ein Dokument ohne tagged hat keinen Strukturbaum', async () => {
    const surface = await createPdfkitSurface({ ...base, tagged: false });
    surface.text('x', 10, 10);
    const bytes = await surface.finish();

    expect(new TextDecoder('latin1').decode(bytes)).not.toContain('/StructTreeRoot');
  });
});

describe('@DR-060 Sprache und Titel im getaggten Dokument', () => {
  it('Titel und Sprache stehen in der Datei, DisplayDocTitle ist wahr, PDF/UA-Kennung ist da, kein CIDSet', async () => {
    const surface = await createPdfkitSurface({ ...base, fonts: undefined });
    surface.tagged('P', {}, () => surface.text('x', 10, 10));
    surface.setDocumentInfo({ title: 'Hallencup Nord – Schedule', lang: 'en' });
    const bytes = await surface.finish();
    const text = new TextDecoder('latin1').decode(bytes);

    expect(await readMetadata(bytes)).toEqual({ title: 'Hallencup Nord – Schedule', lang: 'en' });
    expect(text).toContain('/DisplayDocTitle true');
    expect(text).toContain('pdfuaid:part');
    expect(text).not.toContain('/CIDSet');
  });
});

describe('@DR-058 @DR-064 kein unmarkierter Inhalt (PDF/UA 7.1-3), nicht nur kein Baumknoten', () => {
  it('Grafiken außerhalb von Figure und artifact() sind markiert: kein Zeichen- oder Malbefehl liegt außerhalb einer Markierung', async () => {
    const surface = await surfaceWith();
    const logo = fixtureLogo(2);
    surface.tagged('P', {}, () => surface.text('Inhalt', 10, 20));
    surface.line(10, 25, 50, 25);
    surface.rect(10, 30, 20, 5, 'F');
    surface.image(logo.data, logo.format, 40, 30, 20, 10);
    surface.artifact(() => { surface.text('Seite 1 von 1', 10, 280); surface.line(10, 270, 50, 270); });
    const bytes = await surface.finish();

    expect(await unmarkedOps(bytes)).toEqual([]);
  });

  it('Gegenprobe: ein Dokument mit unmarkiertem Strich wird erkannt', async () => {
    const surface = await createPdfkitSurface({ ...base, tagged: false });
    surface.setFont('helvetica', 'normal');
    surface.line(10, 25, 50, 25);

    expect((await unmarkedOps(await surface.finish())).length).toBeGreaterThan(0);
  });
});

describe('@DR-058 ColSpan und Ersatztext an der Kopfzelle', () => {
  it('colSpan an der Kopfzelle steht im Attributobjekt neben dem Scope', async () => {
    const surface = await surfaceWith();
    surface.tagged('Table', {}, () => {
      surface.tagged('TR', {}, () => surface.tagged('TH', { scope: 'Row', colSpan: 3 }, () => surface.text('Halbfinale', 10, 20)));
    });
    const bytes = await surface.finish();

    expect(colSpansIn(bytes)).toEqual([3]);
    expect(outline(await readStruct(bytes))).toContain('      TH „Halbfinale“ [scope Row]');
  });

  it('TH mit actualText: Knoten mit alt gleich dem Ersatztext (A7)', async () => {
    const surface = await surfaceWith();
    surface.tagged('Table', {}, () => surface.tagged('TR', {}, () => surface.tagged('TH', { scope: 'Column', actualText: 'Schiedsrichter' }, () => surface.text('SR', 10, 20))));

    expect(findAll(await readStruct(await surface.finish()), 'TH').map(th => `${th.text}|${th.alt}`)).toEqual(['SR|Schiedsrichter']);
  });
});
