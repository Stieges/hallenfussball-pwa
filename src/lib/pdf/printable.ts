/**
 * „?“-Ersatz für nicht druckbare Zeichen (B-28 C3, B2, @DR-012): EINE Stelle für alle gedruckten Texte.
 *
 * Die Schrift trägt nicht jedes Zeichen (arabische Buchstaben, Emoji, Steuerzeichen). Die PDF-Bibliothek löscht solche
 * Zeichen stumm. `printable` ersetzt stattdessen jeden nicht druckbaren Codepunkt durch ein „?“, damit an der Stelle
 * sichtbar bleibt, dass dort etwas stand. Die Zeichenschicht (`surface/open.ts`) hängt den Ersatz vor jeden Text, jede
 * Messung und jeden Umbruch: Teamnamen, Titel, Regelwerk, Halle, Kontakt und jede künftige Zeile laufen so durch dieselbe Stelle.
 */
import { isPdfGlyph, type GlyphCheck } from './fonts';

const SUBSTITUTE = '?';
/** Zeilenumbruch bleibt: mehrzeilige Zellen und `splitTextToSize` brauchen ihn. */
const LINE_BREAK = '\n';
/** Variantenwähler-16 (U+FE0F) und Zero-Width-Joiner (U+200D): unsichtbar, kein „?“ für sie. */
const INVISIBLE = /[\uFE0F\u200D]/g;

/**
 * Der Text, wie er vor dem Zeichenprüfen und Drucken aussieht: zusammengesetzte Form (zerlegtes „ü“ bleibt „ü“, @DR-055),
 * einheitliche Zeilenenden, Variantenwähler und ZWJ ohne Ersatz. Wer wissen will, ob ein „?“ entsteht (`buildHints`),
 * prüft DIESEN Text, nicht den rohen.
 */
export function prepareForPrint(text: string): string {
  return text.normalize('NFC').replace(/\r\n?/g, LINE_BREAK).replace(INVISIBLE, '');
}

/** Ersetzt jedes nicht druckbare Zeichen (je Codepunkt) durch „?“. */
export function printable(text: string, covers: GlyphCheck = isPdfGlyph): string {
  let result = '';
  for (const char of prepareForPrint(text)) {
    result += char === LINE_BREAK || covers(char) ? char : SUBSTITUTE;
  }
  return result;
}
