/**
 * Fängt das Speichern eines PDFs ab (Plan PDFKit-Umstieg, Task 2 und 7, @DR-064): kein Mock einer PDF-Bibliothek. `savePdf`
 * (`lib/pdf/savePdf.ts`) ist die einzige Stelle, die speichert: sie legt aus den Bytes einen Blob an (`URL.createObjectURL`)
 * und klickt auf einen Anker mit `download`. Hier werden genau diese beiden DOM-Aufrufe abgefangen (nichts landet auf der
 * Platte), die Bytes werden gelesen und der Text kommt aus dem fertigen PDF (pdfjs). Läuft nur in der jsdom-Umgebung.
 */
import { vi } from 'vitest';
import { extractPdfText, type CapturedDoc } from './pdfjsText';

let saved: { filename: string } | undefined;
let captured: CapturedDoc | undefined;
let pending: Promise<void> = Promise.resolve();
let blobs = new Map<string, Blob>();
let clickSpy: { mockRestore: () => void } | undefined;
let originals: { create: typeof URL.createObjectURL; revoke: typeof URL.revokeObjectURL } | undefined;

/** Bytes eines Blobs (jsdom kennt `Blob.arrayBuffer` nicht überall, `FileReader` schon). */
function bytesOf(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (): void => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = (): void => reject(reader.error ?? new Error('Blob nicht lesbar'));
    reader.readAsArrayBuffer(blob);
  });
}

/** Vor jedem Test aufrufen (beforeEach): setzt zurück und fängt das Speichern von PDF-Dateien ab. */
export function installPdfDownloadCapture(): void {
  uninstallPdfDownloadCapture();
  saved = undefined;
  captured = undefined;
  pending = Promise.resolve();
  blobs = new Map();
  originals = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
  let counter = 0;
  URL.createObjectURL = (blob: Blob | MediaSource): string => {
    counter += 1;
    const url = `blob:pdf-capture-${counter}`;
    blobs.set(url, blob as Blob);
    return url;
  };
  URL.revokeObjectURL = (): void => undefined;
  clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click(this: HTMLAnchorElement) {
    const blob = blobs.get(this.href) ?? blobs.get(this.getAttribute('href') ?? '');
    const filename = this.download;
    if (blob === undefined || !filename.endsWith('.pdf')) {
      return;
    }
    saved = { filename };
    pending = bytesOf(blob).then(async bytes => {
      const pdf = await extractPdfText(bytes, filename);
      captured = { ...pdf, pages: pdf.pages.map(page => page.filter(t => t.trim() !== '')) };
    });
  });
}

export function uninstallPdfDownloadCapture(): void {
  clickSpy?.mockRestore();
  clickSpy = undefined;
  if (originals !== undefined) {
    URL.createObjectURL = originals.create;
    URL.revokeObjectURL = originals.revoke;
    originals = undefined;
  }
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
