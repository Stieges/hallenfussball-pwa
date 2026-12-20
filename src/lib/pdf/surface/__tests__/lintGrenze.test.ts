/**
 * @PW-002 ESLint-Grenze der Zeichenschicht: PDF-Bibliotheken (`jspdf`, `jspdf-autotable`, `pdfkit`, `fontkit`) nur unter
 * `src/lib/pdf/surface/` (Adapter und `surface/__tests__`). Gemessen an der echten ESLint-Konfiguration des Repos: für jede
 * Beispieldatei wird die aufgelöste Option von `no-restricted-imports` gelesen (`calculateConfigForFile`); es wird nichts geparst,
 * darum läuft der Test überall gleich (kein Typprojekt nötig).
 * Die `core/`-Grenze (keine features/hooks/components, kein React) und die TanStack-Sperre bleiben daneben bestehen
 * (Flat-Config: ein späterer Block ersetzt die Optionen von `no-restricted-imports`, darum stehen die PDF-Muster in jedem dieser Blöcke).
 */
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const eslint = new ESLint({ cwd: process.cwd() });

interface RestrictedPattern { group: string[]; message: string }

/** Die Muster, die für `filePath` gelten (leer, wenn die Regel dort aus ist). */
async function patternsFor(filePath: string): Promise<RestrictedPattern[]> {
  const config = (await eslint.calculateConfigForFile(filePath)) as { rules?: Record<string, unknown> };
  const rule = config.rules?.['no-restricted-imports'];
  if (!Array.isArray(rule) || rule[0] === 'off' || rule[0] === 0) {
    return [];
  }
  return ((rule[1] as { patterns?: RestrictedPattern[] } | undefined)?.patterns) ?? [];
}

const groupsOf = (patterns: RestrictedPattern[]): string[] => patterns.flatMap(p => p.group);
const pdfMessage = (patterns: RestrictedPattern[]): string => patterns.find(p => p.group.includes('jspdf'))?.message ?? '';
const LIBRARIES = ['jspdf', 'jspdf-autotable', 'pdfkit', 'pdfkit/*', 'fontkit'];

describe('@PW-002 PDF-Bibliotheken nur in der Zeichenschicht', { timeout: 120_000 }, () => {
  it.each([
    ['ein Zeichenmodul', 'src/lib/pdf/render/footer.ts'],
    ['ein Aufrufer im Dialog', 'src/components/dialogs/pdfExport/buildChoice.ts'],
    ['ein Test außerhalb von surface/__tests__', 'src/lib/pdf/__tests__/savePdf.test.ts'],
    ['core/', 'src/core/utils/id.ts'],
    ['der Arbeitsplatz', 'src/features/arbeitsplatz/ArbeitsplatzAnsicht.tsx'],
  ])('%s darf keine PDF-Bibliothek importieren (Hinweis auf die Zeichenschicht)', async (_name, file) => {
    const patterns = await patternsFor(file);

    expect(groupsOf(patterns)).toEqual(expect.arrayContaining(LIBRARIES));
    expect(pdfMessage(patterns)).toMatch(/PDF-Bibliotheken nur in src\/lib\/pdf\/surface/);
  });

  it.each([
    ['der Adapter', 'src/lib/pdf/surface/jspdfSurface.ts'],
    ['ein Test der Schicht', 'src/lib/pdf/surface/__tests__/open.test.ts'],
  ])('%s darf die Bibliotheken importieren', async (_name, file) => {
    expect(groupsOf(await patternsFor(file))).not.toContain('jspdf');
  });

  it('core/ bleibt gesperrt für features/, hooks/, components/ und React', async () => {
    const groups = groupsOf(await patternsFor('src/core/utils/id.ts'));

    expect(groups).toEqual(expect.arrayContaining(['**/features/**', '**/hooks/**', '**/components/**', 'react']));
  });

  it('die TanStack-Sperre gilt weiter, auch in der Zeichenschicht und in core/', async () => {
    for (const file of ['src/lib/pdf/render/footer.ts', 'src/lib/pdf/surface/jspdfSurface.ts', 'src/core/utils/id.ts']) {
      expect(groupsOf(await patternsFor(file)), file).toContain('@tanstack/*');
    }
  });
});
