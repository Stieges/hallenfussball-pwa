/**
 * Typen für die Standardschrift-Module von PDFKit 0.21 (`pdfkit/standard-fonts/*`), die @types/pdfkit (0.17) nicht kennt.
 * Nur unter `src/lib/pdf/surface/**` verwenden (Importgrenze, @PW-002).
 */
declare module 'pdfkit/standard-fonts/Helvetica' {
  const data: { name: string; glyphWidths: Record<string, number>; kernPairs?: Record<string, number> };
  export default data;
}
declare module 'pdfkit/standard-fonts/HelveticaBold' {
  const data: { name: string; glyphWidths: Record<string, number>; kernPairs?: Record<string, number> };
  export default data;
}
