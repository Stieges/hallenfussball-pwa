/**
 * @PW-002 ESLint-Grenze der Zeichenschicht: PDF-Bibliotheken (`jspdf`, `jspdf-autotable`, `pdfkit`, `fontkit`) nur unter
 * `src/lib/pdf/surface/` (und dort nur der Adapter-Teil sowie `surface/__tests__`). Gemessen mit der echten ESLint-Konfiguration
 * des Repos an Beispieltext für vorhandene Dateien (die Regeln mit Typinformation brauchen eine Datei im Projekt).
 * Die `core/`-Grenze (keine features/hooks/components, kein React, kein TanStack) bleibt daneben bestehen (Flat-Config: ein späterer
 * Block ersetzt die Optionen von `no-restricted-imports`, darum stehen die PDF-Muster in jedem dieser Blöcke).
 */
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const eslint = new ESLint({ cwd: process.cwd() });

/** Meldungen der Regel `no-restricted-imports` für `code`, als wäre er der Inhalt von `filePath`. */
async function restricted(filePath: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).filter(m => m.ruleId === 'no-restricted-imports').map(m => m.message);
}

const JSPDF = "import jsPDF from 'jspdf';\nexport const doc = jsPDF;\n";
const MELDUNG = /PDF-Bibliotheken nur in src\/lib\/pdf\/surface/;

describe('@PW-002 PDF-Bibliotheken nur in der Zeichenschicht', { timeout: 120_000 }, () => {
  it('ein Zeichenmodul außerhalb der Schicht darf jspdf nicht importieren (Hinweis auf die Zeichenschicht)', async () => {
    const meldungen = await restricted('src/lib/pdf/render/footer.ts', JSPDF);

    expect(meldungen).toHaveLength(1);
    expect(meldungen[0]).toMatch(MELDUNG);
  });

  it.each(['jspdf-autotable', 'pdfkit', 'pdfkit/js/pdfkit.standalone', 'fontkit'])('auch %s ist außerhalb der Schicht gesperrt', async spec => {
    expect(await restricted('src/lib/pdf/render/footer.ts', `import x from '${spec}';\nexport const y = x;\n`)).toHaveLength(1);
  });

  it('im Adapter-Teil der Schicht ist der Import erlaubt', async () => {
    expect(await restricted('src/lib/pdf/surface/jspdfSurface.ts', JSPDF)).toEqual([]);
  });

  it('in Tests der Schicht (surface/__tests__) ist er erlaubt', async () => {
    expect(await restricted('src/lib/pdf/surface/__tests__/open.test.ts', JSPDF)).toEqual([]);
  });

  it('in Tests außerhalb von surface/__tests__ ist er gesperrt (auch Tests gehen über die Schicht)', async () => {
    const meldungen = await restricted('src/lib/pdf/__tests__/savePdf.test.ts', JSPDF);

    expect(meldungen).toHaveLength(1);
    expect(meldungen[0]).toMatch(MELDUNG);
  });

  it('core/ bleibt gesperrt für features/, und zusätzlich für PDF-Bibliotheken', async () => {
    const features = await restricted('src/core/utils/id.ts', "import { x } from '../../features/arbeitsplatz/x';\nexport const y = x;\n");
    const pdf = await restricted('src/core/utils/id.ts', JSPDF);

    expect(features.join(' ')).toMatch(/core\/ darf nicht aus features\//);
    expect(pdf).toHaveLength(1);
    expect(pdf[0]).toMatch(MELDUNG);
  });

  it('die TanStack-Sperre gilt weiter (außerhalb von useTableSort)', async () => {
    const meldungen = await restricted('src/lib/pdf/render/footer.ts', "import { x } from '@tanstack/react-table';\nexport const y = x;\n");

    expect(meldungen.join(' ')).toMatch(/TanStack/);
  });
});
