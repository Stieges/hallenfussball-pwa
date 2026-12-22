/**
 * Umgehung für PDFKit 0.21.0 (Plan PDFKit-Umstieg, Annahme A4; @DR-063): `subset: 'PDF/UA'` schreibt in jeden Schrift-Descriptor ein
 * `CIDSet`, das bei einer Teilmenge nicht zur Schrift passt (veraPDF 7.21.4.2). PDFKit entscheidet das in `font.finalize()` (Bedingung
 * `this.document.subset === 1`), also während `PDFDocument.end()` und **vor** `endMarkings()`; `endSubset()` (schreibt `pdfuaid`) braucht
 * dagegen ein wahres `subset`, und es läuft **nach** `endMarkings()`.
 *
 * Darum: `subset` ist von Anfang an 0 (die Schriften schreiben kein CIDSet) und wird erst in `endMarkings()` wieder 1 (die PDF/UA-Kennung
 * entsteht). **Hängt an der Reihenfolge in `PDFDocument.end()` von pdfkit 0.21.0**; `pdfkitApi.test.ts` (A4) ruft genau diese Funktion
 * auf und fällt bei einem Update, das die Reihenfolge ändert. Die veraPDF-Gegenprobe läuft in Task 12 (Beispiel) und Task 18 (alle Ausdrucke).
 */
interface PdfkitSubsetInternals {
  subset: number;
  endMarkings: () => void;
}

/** Schaltet die Umgehung für dieses Dokument ein; vor dem ersten Zeichnen aufrufen, nur für Dokumente mit `subset: 'PDF/UA'`. */
export function withoutCidSetBug(doc: object): void {
  const internals = doc as PdfkitSubsetInternals;
  const subset = internals.subset;
  const original = internals.endMarkings.bind(doc);
  internals.subset = 0;
  internals.endMarkings = (): void => {
    internals.subset = subset;
    original();
  };
}
