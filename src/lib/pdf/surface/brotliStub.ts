/**
 * Ersatz für `brotli/decompress.js` im Browserbau (Plan PDFKit-Umstieg, Annahme A6): fontkit liest damit WOFF2-Schriften; wir
 * betten TTF ein. Der Stub spart rund 60 KB gzip im PDF-Chunk. `vite.config.ts` leitet den Import hierher um (`resolve.alias`).
 */
export function decompress(): never {
  throw new Error('WOFF2 wird nicht gelesen: das PDF bettet TrueType-Schriften ein');
}
