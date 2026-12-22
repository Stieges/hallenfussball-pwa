/** Typen zu `check-pdf-bundle.cjs` (Bundle-Check der PDF-Bibliotheken, @PW-004). */
export interface PdfBundleResult {
  skipped: boolean;
  problems: string[];
}
export function checkPdfBundle(root: string): PdfBundleResult;
/** Muster eines statischen Imports von `pdf-vendor` in einem gebauten Chunk. */
export const STATIC_IMPORT: RegExp;
/** Chunks (Namensanfang), die `pdf-vendor` statisch importieren dürfen. */
export const ALLOWED: RegExp;
