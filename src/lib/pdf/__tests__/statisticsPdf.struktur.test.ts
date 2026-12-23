/**
 * Strukturbaum des Statistik-Berichts (Plan PDFKit-Umstieg, Task 16/17; @PW-001 eine Zeichenschicht, @DR-058-Muster Lesereihenfolge und
 * Tabellen, @ET-053/@ET-054 Fair-Play-Spalten). Nur gegen PDFKit: der jsPDF-Adapter schreibt keine Struktur. Gelesen wird der Baum aus dem
 * fertigen PDF: H1 Turniername, P Berichtsname, je Kapitel H2 und Table (Kopf TH scope Spalte, gleich viele Zellen je Zeile) oder Kacheln als P; der Hinweis der Fußzeile (@BM-058) als ein P.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hallencupTournament } from './pdfFixture';
import { findAll, outline, readStruct, unmarkedOps, type StructNode } from './pdfjsStruct';
import { readMetadata } from './pdfjsLayout';
import { gewertetesSpiel, statisticsTournament } from './statisticsFixture';
import { statisticsPdf } from './statisticsSupport';
import type { Tournament } from '../../../types/tournament';
import type { PdfLocale } from '../translations';

beforeEach(() => { vi.stubEnv('PDF_SURFACE', 'pdfkit'); });
afterEach(() => { vi.unstubAllEnvs(); });

const trim = (node: StructNode): string => (node.text ?? '').replace(/\s+/g, ' ').trim();

async function struct(tournament: Tournament, locale: PdfLocale = 'de'): Promise<{ root: StructNode; bytes: Uint8Array }> {
  const { build } = await statisticsPdf(tournament, locale);
  return { root: await readStruct(build.bytes), bytes: build.bytes };
}

describe.each(['de', 'en'] as const)('@PW-001 @DR-058 Statistik-Bericht: Strukturbaum (%s)', locale => {
  it('H1 Turniername, P Berichtsname, je Kapitel H2 und Inhalt in Lesereihenfolge, Fußzeile zuletzt', async () => {
    const { root } = await struct(statisticsTournament(undefined, { matches: statisticsTournament().matches.map(m => ({ ...m, matchStatus: 'finished' as const, scoreA: 3, scoreB: 1 })) }), locale);
    const roles = root.children.map(node => node.role);
    expect(roles).toEqual(['H1', 'P', 'H2', 'P', 'P', 'P', 'P', 'H2', 'Table', 'Table', 'H2', 'Table', 'P', 'P']);
    expect(trim(root.children[0])).toBe('Hallencup Nord');
    expect(trim(root.children[1])).toBe(locale === 'de' ? 'Statistik-Bericht' : 'Statistics report');
    expect(trim(root.children.at(-1)!)).toBe(locale === 'de' ? 'Nur für die Turnierleitung – nicht aushängen' : 'For tournament staff only – do not post');
  });

  it('jede Tabelle beginnt mit Kopfzellen (TH, scope Spalte) und jede Zeile hat gleich viele Zellen wie der Kopf', async () => {
    const { root } = await struct(statisticsTournament(), locale);
    const tables = findAll(root, 'Table');
    // Torschützen zweispaltig: zwei Tabellen mit je eigenem Kopf
    expect(tables).toHaveLength(3);
    const widths = [4, 4, 7];
    tables.forEach((table, i) => {
      const [head, ...rows] = table.children;
      expect(head?.role).toBe('TR');
      expect(head?.children).toHaveLength(widths[i]);
      expect(head?.children.every(cell => cell.role === 'TH' && cell.scope === 'Column')).toBe(true);
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        expect(row.children, outline(row).join('\n')).toHaveLength(widths[i]);
        expect(row.children.every(cell => cell.role === 'TD')).toBe(true);
      }
    });
  });

  it('@DR-060 Datei trägt Titel und Sprache; kein Mal- oder Textbefehl außerhalb einer Markierung (PDF/UA 7.1-3)', async () => {
    const { bytes } = await struct(statisticsTournament(), locale);
    const meta = await readMetadata(bytes);
    expect(meta.lang).toBe(locale);
    expect(meta.title).toBe(locale === 'de' ? 'Hallencup Nord – Statistik-Bericht' : 'Hallencup Nord – Statistics report');
    expect(Buffer.from(bytes).toString('latin1')).toMatch(/DisplayDocTitle\s+true/);
    expect(await unmarkedOps(bytes)).toEqual([]);
  });

  it('über mehrere Seiten: je Seite eine Table mit eigenem Kopf, jede Zeile eine Zeile, der Hinweis nur einmal im Baum', async () => {
    const teams = Array.from({ length: 60 }, (_, i) => ({ id: `t-${i}`, name: `Team ${String(i + 1).padStart(2, '0')}`, group: 'A' }));
    const { root, bytes } = await struct(hallencupTournament({ title: 'Hallencup Nord', teams, matches: gewertetesSpiel(teams) }), locale);
    const tables = findAll(root, 'Table');
    expect(tables.length).toBeGreaterThan(1);
    expect(tables.every(table => table.children[0]?.children.every(cell => cell.role === 'TH'))).toBe(true);
    expect(tables.flatMap(table => table.children.slice(1))).toHaveLength(teams.length);
    const notice = locale === 'de' ? 'Nur für die Turnierleitung – nicht aushängen' : 'For tournament staff only – do not post';
    expect(findAll(root, 'P').filter(p => trim(p) === notice)).toHaveLength(1);
    expect(await unmarkedOps(bytes)).toEqual([]);
  });
});
