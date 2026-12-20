/** Wartezeit bis zur Freigabe der Objekt-URL. */
const REVOKE_DELAY_MS = 40_000;

/**
 * Speichert ein fertiges PDF als Datei (Blob und `<a download>`): die einzige Stelle, die speichert (Plan PDFKit-Umstieg,
 * Task 3). Der Aufrufer baut die Bytes vorher (@DR-012, @DR-013: keine halbe Datei).
 */
export function savePdf(bytes: Uint8Array, filename: string): void {
  const blob = new Blob([bytes.slice().buffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  // Verzögert freigeben: Safari/iOS liest die Objekt-URL erst nach dem Klick (wie FileSaver).
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}
