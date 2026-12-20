/**
 * Strukturbaum und Markierungen des PDFKit-Adapters (Plan PDFKit-Umstieg, Task 12; @DR-058, @DR-061).
 *
 * Modell (Abschnitt „Zeichenschicht“ des Plans; PDFKit kann Markierungen **nicht** verschachteln, A3):
 *  1. `tagged` legt ein Strukturelement an und hängt es an das innerste offene; es markiert selbst keinen Inhalt.
 *  2. Jeder `text()` wird einzeln als Inhalt des innersten **Blatts** markiert (H1–H3, P, TH, TD, Span, Link, Figure). Text direkt in
 *     einem Behälter (Document, Sect, Table, TR) oder ohne `tagged` wirft im strengen Modus; sonst steht er als `Span` unter dem Element.
 *  3. Jede Grafik ist Artefakt, außer innerhalb von `Figure` (dort Inhalt der Figure).
 *  4. `artifact(draw)` markiert Zierrat ausdrücklich; Links sind nie im Artefakt (die Annotation steht nicht im Inhaltsstrom).
 *
 * Ohne `tagged` im Dokument (`createPlainStructure`) ruft jede Funktion nur `draw`.
 */
import type { StructAttrs, StructType } from './types';

/** Teile eines PDFKit-Strukturelements, die @types/pdfkit (0.17) nicht abbilden. */
interface StructElement {
  add(child: unknown): StructElement;
  end(): void;
  dictionary: { data: Record<string, unknown> };
}

/** Die PDFKit-Funktionen, die diese Datei braucht (ein Dokument von `new PDFDocument(...)`). */
export interface StructureDoc {
  struct(type: string, options?: { alt?: string; actual?: string; lang?: string }): unknown;
  addStructure(element: unknown): unknown;
  markStructureContent(type: string): unknown;
  markContent(tag: string): unknown;
  endMarkedContent(): unknown;
  ref(data: Record<string, unknown>): { end(): void };
}

export interface StructureLayer {
  tagged<T>(type: StructType, attrs: StructAttrs, draw: () => T): T;
  artifact<T>(draw: () => T): T;
  /** Zeichnet Text als Inhalt des innersten Blatts. */
  text<T>(draw: () => T): T;
  /** Zeichnet eine Grafik: Artefakt, in `Figure` Inhalt der Figure. */
  graphic<T>(draw: () => T): T;
  /** Ruft `draw` mit dem Strukturelement für die Link-Annotation auf (das innerste `Link`, sonst ein eigenes). */
  link<T>(draw: (parent: unknown) => T): T;
  /** Beendet den Baum; vor `doc.end()` genau einmal. */
  finish(): void;
}

const LEAVES: ReadonlySet<StructType> = new Set(['H1', 'H2', 'H3', 'P', 'TH', 'TD', 'Span', 'Link', 'Figure']);

/** Ohne Struktur: nur zeichnen. */
export function createPlainStructure(): StructureLayer {
  return {
    tagged: (_type, _attrs, draw) => draw(),
    artifact: draw => draw(),
    text: draw => draw(),
    graphic: draw => draw(),
    link: draw => draw(undefined),
    finish: () => undefined,
  };
}

/** Legt Wurzel `Document` an und führt den Stapel offener Elemente. */
export function createStructure(doc: StructureDoc, strict: boolean): StructureLayer {
  const root = doc.struct('Document') as StructElement;
  doc.addStructure(root);
  const stack: { type: StructType; element: StructElement }[] = [];
  let inArtifact = 0;

  const parent = (): StructElement => stack[stack.length - 1]?.element ?? root;
  const open = (type: StructType, attrs: StructAttrs): StructElement => {
    const options = {
      ...(attrs.alt === undefined ? {} : { alt: attrs.alt }),
      ...(attrs.actualText === undefined ? {} : { actual: attrs.actualText }),
      ...(attrs.lang === undefined ? {} : { lang: attrs.lang }),
    };
    const element = doc.struct(type, options) as StructElement;
    if (attrs.scope !== undefined || attrs.colSpan !== undefined) {
      // A13: `Scope` und `ColSpan` hat PDFKit 0.21 nicht in der öffentlichen API; Attributobjekt am Element (Tabellen-Attribute)
      const attributes = doc.ref({ O: 'Table', ...(attrs.scope === undefined ? {} : { Scope: attrs.scope }), ...(attrs.colSpan === undefined ? {} : { ColSpan: attrs.colSpan }) });
      attributes.end();
      element.dictionary.data['A'] = attributes;
    }
    parent().add(element);
    return element;
  };
  const marked = <T>(type: StructType, element: StructElement, draw: () => T): T => {
    element.add(doc.markStructureContent(type));
    try {
      return draw();
    } finally {
      doc.endMarkedContent();
    }
  };

  return {
    tagged<T>(type: StructType, attrs: StructAttrs, draw: () => T): T {
      // `Document` ist die Wurzel dieses Adapters; ein zweites gibt es nicht
      if (type === 'Document') {return draw();}
      const element = open(type, attrs);
      stack.push({ type, element });
      try {
        return draw();
      } finally {
        stack.pop();
        element.end();
      }
    },
    artifact<T>(draw: () => T): T {
      if (inArtifact > 0) {return draw();}
      inArtifact += 1;
      doc.markContent('Artifact');
      try {
        return draw();
      } finally {
        doc.endMarkedContent();
        inArtifact -= 1;
      }
    },
    text<T>(draw: () => T): T {
      if (inArtifact > 0) {return draw();}
      const top = stack[stack.length - 1];
      if (top !== undefined && LEAVES.has(top.type)) {
        return marked(top.type, top.element, draw);
      }
      if (strict) {
        throw new Error(`Text ohne Blatt-Element: innerstes Element ist ${top === undefined ? 'keines' : top.type} (strictTags)`);
      }
      const span = open('Span', {});
      try {
        return marked('Span', span, draw);
      } finally {
        span.end();
      }
    },
    graphic<T>(draw: () => T): T {
      if (inArtifact > 0) {return draw();}
      const top = stack[stack.length - 1];
      if (top?.type === 'Figure') {
        return marked('Figure', top.element, draw);
      }
      doc.markContent('Artifact');
      try {
        return draw();
      } finally {
        doc.endMarkedContent();
      }
    },
    link<T>(draw: (parent: unknown) => T): T {
      const top = stack[stack.length - 1];
      if (top?.type === 'Link') {return draw(top.element);}
      const element = open('Link', {});
      try {
        return draw(element);
      } finally {
        element.end();
      }
    },
    finish(): void {
      root.end();
    },
  };
}
