/**
 * Prüf-Werkzeug dritter Art (PDFKit-Umstieg, Task 12): den Strukturbaum eines fertigen PDFs über pdfjs lesen (`getStructTree`),
 * Texte aus den markierten Inhalten ergänzt. Wie `pdfjsLayout.ts` liest es das fertige PDF, nie den Aufruf der Bibliothek.
 * pdfjs liefert den Baum je Seite; `readStruct` setzt die Seiten in der Reihenfolge zusammen (Wurzel `Document`, Kinder je Seite nacheinander).
 */
import { fileURLToPath } from 'node:url';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

const STANDARD_FONTS = fileURLToPath(new URL('../../../../node_modules/pdfjs-dist/standard_fonts/', import.meta.url));

export interface StructNode {
  role: string;
  alt?: string;
  scope?: string;
  lang?: string;
  /** Text der markierten Inhalte dieses Elements (nur eigener, ohne Kinder). */
  text?: string;
  /** Seite (ab 1), auf der das Element steht (bei Elementen ohne Inhalt die der Kinder). */
  page?: number;
  children: StructNode[];
}

interface RawNode {
  role?: string;
  type?: string;
  id?: string;
  alt?: string;
  lang?: string;
  scope?: string;
  children?: RawNode[];
}

/** id des markierten Inhalts → Text, aus dem Textinhalt mit Markierungen. */
async function contentTexts(page: pdfjs.PDFPageProxy): Promise<Map<string, string>> {
  const { items } = await page.getTextContent({ includeMarkedContent: true });
  const texts = new Map<string, string>();
  const open: string[] = [];
  for (const item of items as Array<{ type?: string; id?: string; str?: string }>) {
    if (item.type === 'beginMarkedContentProps' || item.type === 'beginMarkedContent') {
      open.push(item.id ?? '');
    } else if (item.type === 'endMarkedContent') {
      open.pop();
    } else if (item.str !== undefined && item.str !== '') {
      const id = open[open.length - 1];
      if (id !== undefined && id !== '') {texts.set(id, `${texts.get(id) ?? ''}${item.str}`);}
    }
  }
  return texts;
}

function convert(node: RawNode, texts: Map<string, string>, pageNumber: number): StructNode {
  const children: StructNode[] = [];
  const own: string[] = [];
  for (const child of node.children ?? []) {
    if (child.type === 'content') {
      const text = texts.get(child.id ?? '');
      if (text !== undefined) {own.push(text);}
    } else if (child.role !== undefined) {
      children.push(convert(child, texts, pageNumber));
    }
  }
  return {
    role: node.role ?? '',
    ...(node.alt === undefined ? {} : { alt: node.alt }),
    ...(node.scope === undefined ? {} : { scope: node.scope }),
    ...(node.lang === undefined ? {} : { lang: node.lang }),
    // pdfjs setzt zwischen Textstücken mit Abstand ein Leerzeichen davor: am Rand abschneiden
    ...(own.length > 0 ? { text: own.join('').trim() } : {}),
    page: pageNumber,
    children,
  };
}

/** Der Strukturbaum des PDFs: Wurzel `Document`, darunter die Elemente aller Seiten in Seitenreihenfolge. */
export async function readStruct(bytes: Uint8Array): Promise<StructNode> {
  const document = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false, standardFontDataUrl: STANDARD_FONTS }).promise;
  const root: StructNode = { role: 'Document', children: [] };
  for (let n = 1; n <= document.numPages; n++) {
    const page = await document.getPage(n);
    const tree = (await page.getStructTree()) as RawNode | null;
    if (tree === null) {continue;}
    const converted = convert(tree, await contentTexts(page), n);
    // Wurzel der Seite: pdfjs liefert „Root“ → „Document“ → Elemente
    const top = converted.children.length === 1 && converted.children[0]?.role === 'Document' ? converted.children[0] : converted;
    root.children.push(...top.children);
  }
  return root;
}

/** Alle Knoten mit der Rolle (Tiefensuche, in Reihenfolge). */
export function findAll(node: StructNode, role: string): StructNode[] {
  return [...(node.role === role ? [node] : []), ...node.children.flatMap(child => findAll(child, role))];
}

/** Der Baum als Einrückungstext „Rolle „Text““ je Zeile, zum Vergleichen im Test. */
export function outline(node: StructNode, depth = 0): string[] {
  const label = `${'  '.repeat(depth)}${node.role}${node.text === undefined ? '' : ` „${node.text}“`}${node.alt === undefined ? '' : ` [alt ${node.alt}]`}${node.scope === undefined ? '' : ` [scope ${node.scope}]`}`;
  return [label, ...node.children.flatMap(child => outline(child, depth + 1))];
}

/** Zeichen- und Malbefehle, die Inhalt auf die Seite bringen (Text, Flächen, Striche, Bilder). */
const PAINT_OPS: ReadonlySet<number> = new Set([
  pdfjs.OPS.showText, pdfjs.OPS.showSpacedText, pdfjs.OPS.nextLineShowText, pdfjs.OPS.nextLineSetSpacingShowText,
  pdfjs.OPS.fill, pdfjs.OPS.eoFill, pdfjs.OPS.stroke, pdfjs.OPS.closeStroke, pdfjs.OPS.fillStroke, pdfjs.OPS.eoFillStroke,
  pdfjs.OPS.closeFillStroke, pdfjs.OPS.closeEOFillStroke, pdfjs.OPS.paintImageXObject, pdfjs.OPS.paintInlineImageXObject,
  pdfjs.OPS.paintImageMaskXObject, pdfjs.OPS.shadingFill,
]);

/**
 * Zeichen- und Malbefehle außerhalb jeder Markierung (`BMC`/`BDC` … `EMC`), je Seite gezählt: Text, Fläche, Strich oder Bild ohne
 * Markierung ist unmarkierter Inhalt (PDF/UA 7.1-3). Er steht nicht im Strukturbaum und fiele dort nicht auf. Leer = alles markiert.
 */
export async function unmarkedOps(bytes: Uint8Array): Promise<string[]> {
  const document = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false, standardFontDataUrl: STANDARD_FONTS }).promise;
  const names = new Map(Object.entries(pdfjs.OPS).map(([name, code]) => [code, name]));
  const found: string[] = [];
  for (let n = 1; n <= document.numPages; n++) {
    const list = await (await document.getPage(n)).getOperatorList();
    let depth = 0;
    list.fnArray.forEach((fn, index) => {
      if (fn === pdfjs.OPS.beginMarkedContent || fn === pdfjs.OPS.beginMarkedContentProps) {depth += 1;}
      else if (fn === pdfjs.OPS.endMarkedContent) {depth -= 1;}
      else if (depth === 0) {
        // pdfjs fasst Pfad und Malbefehl zu `constructPath` zusammen; der Malbefehl steht dann im ersten Argument
        const painted = fn === pdfjs.OPS.constructPath ? ((list.argsArray[index] as unknown[] | undefined)?.[0] as number) : fn;
        if (PAINT_OPS.has(painted)) {found.push(`Seite ${n}: ${names.get(painted) ?? painted}`);}
      }
    });
  }
  return found;
}

/** Alle `ColSpan`-Werte der Tabellen-Attribute im PDF (pdfjs liefert sie nicht); sie stehen im Klartext der Attributobjekte. */
export function colSpansIn(bytes: Uint8Array): number[] {
  return [...Buffer.from(bytes).toString('latin1').matchAll(/\/ColSpan (\d+)/g)].map(match => Number(match[1]));
}
