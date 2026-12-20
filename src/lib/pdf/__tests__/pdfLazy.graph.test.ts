/**
 * @PW-004 @PW-002 @DR-021 Die PDF-Bibliothek lädt erst beim Erzeugen eines PDFs, nie beim Öffnen von Startseite, Assistent,
 * Cockpit oder Zuschauer-Seite (Ausnahme bis Task 17: die Exports-Seite des Admin-Bereichs, sie ist keine Wurzel). Geprüft am statischen Import-Graphen ab den Wurzeln dieser Seiten (relative Importe, rekursiv):
 * `jspdf`, `jspdf-autotable`, `pdfkit`, `fontkit` und die Adapter-Module (`surface/jspdfSurface`, `surface/pdfkitSurface`) dürfen
 * dort nur hinter `import()` vorkommen. `import()` ist keine Kante, `import type` auch nicht (wird beim Bauen entfernt). Den
 * Beleg am gebauten Stand liefert tests/e2e/turnierlogo-pdf.spec.ts; hier steht er schon beim Unit-Test.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = resolve(__dirname, '..', '..', '..');
const WURZELN = [
  'screens/TournamentCreationScreen.tsx',
  'features/tournament-creation/TournamentPreview.tsx',
  'features/tournament-management/ScheduleTab.tsx',
  'components/live-cockpit/LiveCockpit.tsx',
  'screens/LiveViewScreen.tsx',
  'features/public-view/components/PublicPdfRow.tsx',
  'screens/DashboardScreen.tsx',
  'features/tournament-finish/components/FinalStandingsPanel.tsx',
].map(pfad => join(SRC, pfad));
/** Statische Kante: `import … from 'x'`, `export … from 'x'`, `import 'x'`; nicht `import type`/`export type`, nicht `import('x')`. */
const KANTE = /^\s*(?:import(?!\s+type\b)(?:[\s\S]*?\sfrom)?|export(?!\s+type\b)[^'";]*?\sfrom)\s*['"]([^'"]+)['"]/gm;
const BIBLIOTHEK = /^(jspdf|jspdf-autotable|pdfkit|fontkit)(\/|$)/;
const ADAPTER = /\/surface\/(jspdfSurface|pdfkitSurface|pdfkitStructure|pdfkitText)(\.tsx?)?$/;

function aufloesen(von: string, spec: string): string | undefined {
  const basis = resolve(dirname(von), spec);
  for (const kandidat of [basis, `${basis}.ts`, `${basis}.tsx`, join(basis, 'index.ts'), join(basis, 'index.tsx')]) {
    if (existsSync(kandidat) && /\.tsx?$/.test(kandidat)) { return kandidat; }
  }
  return undefined;
}

/** Alle Dateien im statischen Graphen und, je Datei, die Bibliotheks- und Adapter-Importe. */
function graph(starts: string[]): { dateien: Set<string>; treffer: Map<string, string[]> } {
  const dateien = new Set<string>();
  const treffer = new Map<string, string[]>();
  const offen = [...starts];
  while (offen.length > 0) {
    const datei = offen.pop()!;
    if (dateien.has(datei)) { continue; }
    dateien.add(datei);
    for (const match of readFileSync(datei, 'utf8').matchAll(KANTE)) {
      const spec = match[1] ?? '';
      const ziel = spec.startsWith('.') ? aufloesen(datei, spec) : undefined;
      if (BIBLIOTHEK.test(spec) || (ziel !== undefined && ADAPTER.test(ziel))) {
        treffer.set(relative(SRC, datei), [...(treffer.get(relative(SRC, datei)) ?? []), spec]);
      } else if (ziel !== undefined) {
        offen.push(ziel);
      }
    }
  }
  return { dateien, treffer };
}

describe('@PW-004 PDF-Bibliothek nur hinter import()', () => {
  const { dateien, treffer } = graph(WURZELN);
  const namen = [...dateien].map(datei => relative(SRC, datei));

  it('der Graph misst wirklich etwas: er erreicht den Dialog, die Aufrufer und die Zeichenschicht-Öffnung', () => {
    expect(namen).toEqual(expect.arrayContaining([
      'components/dialogs/PDFExportDialog.tsx', 'components/dialogs/pdfExport/usePdfExport.ts', 'components/dialogs/pdfExport/buildChoice.ts',
      'lib/pdf/schedulePdf.ts', 'lib/pdf/notice.ts', 'lib/pdf/surface/open.ts', 'lib/pdf/savePdf.ts',
    ]));
  });

  it('keine Wurzel zieht eine PDF-Bibliothek oder einen Adapter statisch herein', () => {
    expect([...treffer], 'statisch importiert (Datei, Import)').toEqual([]);
  });

  it('Gegenprobe: `open.ts` erreicht den Adapter nur per import(), das Muster erkennt eine statische Kante', () => {
    expect([...readFileSync(join(SRC, 'lib/pdf/surface/open.ts'), 'utf8').matchAll(KANTE)].map(m => m[1])).not.toContain('./jspdfSurface');
    const probe = "import type jsPDF from 'jspdf';\nimport jsPDF2 from 'jspdf';\nconst x = await import('jspdf-autotable');\nexport { a } from './jspdfSurface';\n";

    expect([...probe.matchAll(KANTE)].map(m => m[1])).toEqual(['jspdf', './jspdfSurface']);
  });
});
