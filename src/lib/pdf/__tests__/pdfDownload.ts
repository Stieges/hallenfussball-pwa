/**
 * Fängt das Speichern eines PDFs ab (Plan PDFKit-Umstieg, Task 2, @DR-064): kein Mock einer PDF-Bibliothek, kein Spy auf
 * `doc.save`. In den Tests läuft jsPDF als Node-Bau (Vitest löst `jspdf` über die Bedingung `node` auf); dessen `save` schreibt
 * mit `fs.writeFileSync(Dateiname, Puffer)`. Hier wird genau dieser Schreibvorgang für `*.pdf` abgefangen (nichts landet auf der
 * Platte), die Bytes werden gelesen und der Text kommt aus dem fertigen PDF (pdfjs). Mit `savePdf` (Task 3/7) wird daraus ein
 * Abfangen am DOM (`URL.createObjectURL`, Klick auf `<a download>`); die Schnittstelle der Hilfe bleibt gleich.
 */
import fs from 'node:fs';
import { vi } from 'vitest';
import { extractPdfText, type CapturedDoc } from './pdfjsText';

let saved: { filename: string; bytes: Uint8Array } | undefined;
let captured: CapturedDoc | undefined;
let pending: Promise<void> = Promise.resolve();
let spy: { mockRestore: () => void } | undefined;

/** Vor jedem Test aufrufen (beforeEach): setzt zurück und fängt das Schreiben von PDF-Dateien ab. */
export function installPdfDownloadCapture(): void {
  uninstallPdfDownloadCapture();
  saved = undefined;
  captured = undefined;
  pending = Promise.resolve();
  const original = fs.writeFileSync as (...args: unknown[]) => void;
  spy = vi.spyOn(fs, 'writeFileSync').mockImplementation((file, data, ...rest: unknown[]) => {
    if (typeof file !== 'string' || !file.endsWith('.pdf')) { original.call(fs, file, data, ...rest); return; }
    const bytes = new Uint8Array(data as Uint8Array);
    saved = { filename: file, bytes };
    pending = extractPdfText(bytes, file).then(pdf => {
      captured = { ...pdf, pages: pdf.pages.map(page => page.filter(t => t.trim() !== '')) };
    });
  });
}

export function uninstallPdfDownloadCapture(): void {
  spy?.mockRestore();
  spy = undefined;
}

/** Wurde gespeichert? (sofort, ohne auf den Text zu warten) */
export function wasSaved(): boolean {
  return saved !== undefined;
}

/** Wartet, bis der Text der gespeicherten Datei aus dem PDF gelesen ist (nach jedem Speichern aufrufen, bevor `lastCapture` gelesen wird). */
export async function pdfDownloadSettled(): Promise<void> {
  await pending;
}

/** Die zuletzt gespeicherte Datei als Dateiname, Seitenmaße und Text je Seite (Leerstücke weg); `undefined`, wenn nichts gespeichert wurde. */
export function lastCapture(): CapturedDoc | undefined {
  return captured;
}
