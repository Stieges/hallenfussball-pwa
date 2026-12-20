/**
 * Hilfen des PDFKit-Adapters (@PW-002, @DR-060): Maßeinheiten, Grundlinie, Zeilenumbruch und Schrift-Bytes. Rein, ohne PDFKit.
 * PDFKit rechnet in Punkt (pt) und setzt Text an der Oberkante der Zeile; die Zeichenschicht in mm und an der Grundlinie.
 */

const PT_PER_MM = 72 / 25.4;

/** mm → pt. */
export const mm = (value: number): number => value * PT_PER_MM;
/** pt → mm. */
export const fromPt = (value: number): number => value / PT_PER_MM;

/** PDFKit setzt Text an der Oberkante: y(Oberkante) = Grundlinie − Ascender · Größe. `ascender` in 1/1000 der Schrifteinheit, alle Maße in pt. */
export function baselineToTop(baselinePt: number, ascender: number, sizePt: number): number {
  return baselinePt - (ascender / 1000) * sizePt;
}

/** Zeilenabstand der Zeichenschicht bei mehrzeiligem Text (wie jsPDF: 1,15 · Schriftgröße). */
export const LINE_HEIGHT_FACTOR = 1.15;

/** base64 → Bytes (im Browser ohne `Buffer`). */
export function decodeBase64(data: string): Uint8Array {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/** Zerlegt einen Text in Zeilen: Absätze am Zeilenumbruch, innerhalb eines Absatzes bricht `splitLine` um. */
export function splitParagraphs(text: string): string[] {
  return text.split('\n');
}

/**
 * Bricht eine Zeile nach Wörtern auf `maxWidth` um (`width` misst in derselben Einheit). Ein einzelnes Wort, das für sich zu
 * breit ist, wird nach Zeichen getrennt. Text geht nie verloren: Zeilen mit Leerzeichen zusammengefügt ergeben den Text
 * (bei getrennten Wörtern ohne Leerzeichen dazwischen).
 */
export function splitLine(width: (text: string) => number, line: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let current = '';
  const flushLong = (word: string): string => {
    let part = '';
    for (const char of word) {
      if (part !== '' && width(part + char) > maxWidth) {
        lines.push(part);
        part = '';
      }
      part += char;
    }
    return part;
  };
  for (const word of line.split(' ')) {
    const candidate = current === '' ? word : `${current} ${word}`;
    if (width(candidate) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current !== '') {
      lines.push(current);
    }
    current = width(word) <= maxWidth ? word : flushLong(word);
  }
  lines.push(current);
  return lines;
}

/** Fügt die Stücke des PDFKit-Stroms zu einem Puffer zusammen (ohne `Buffer`, das es im Browser nicht gibt). */
export function concatChunks(chunks: readonly Uint8Array[]): Uint8Array {
  const result = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}
