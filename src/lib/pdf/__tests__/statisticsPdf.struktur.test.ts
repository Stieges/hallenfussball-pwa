/**
 * Strukturbaum des Statistik-Reports (Plan PDFKit-Umstieg, Task 16/17; @PW-001 eine Zeichenschicht, @DR-058-Muster Lesereihenfolge und
 * Tabellen, @ET-053/@ET-054 Fair-Play-Spalten). Nur gegen PDFKit: der jsPDF-Adapter schreibt keine Struktur. Gelesen wird der Baum aus dem
 * fertigen PDF: H1 Titel, P Turniername, je Abschnitt H2 und Table (Kopf TH scope Spalte, gleich viele Zellen je Zeile) oder P bei leerer Liste.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hallencupTournament } from './pdfFixture';
import { findAll, outline, readStruct, unmarkedOps, type StructNode } from './pdfjsStruct';
import { readMetadata } from './pdfjsLayout';
import { statisticsTournament, STAT_IDS, yellow } from './statisticsFixture';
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

describe.each(['de', 'en'] as const)('@PW-001 @ET-053 @ET-054 Statistik-Report: Strukturbaum (%s)', locale => {
  it('H1 Titel, P Turniername, je Abschnitt H2 und Table in Lesereihenfolge', async () => {
    const { root } = await struct(statisticsTournament(), locale);
    const roles = root.children.map(node => node.role);
    expect(roles).toEqual(['H1', 'P', 'H2', 'Table', 'H2', 'Table']);
    expect(trim(root.children[1])).toBe('Hallencup Nord');
  });

  it('jede Tabelle beginnt mit Kopfzellen (TH, scope Spalte) und jede Zeile hat gleich viele Zellen wie der Kopf', async () => {
    const { root } = await struct(statisticsTournament(), locale);
    const tables = findAll(root, 'Table');
    expect(tables).toHaveLength(2);
    const widths = [5, 7];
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

  it('Datei trägt Titel und Sprache; kein Mal- oder Textbefehl außerhalb einer Markierung (PDF/UA 7.1-3)', async () => {
    const { bytes } = await struct(statisticsTournament(), locale);
    const meta = await readMetadata(bytes);
    expect(meta.lang).toBe(locale);
    expect(meta.title).toContain('Hallencup Nord');
    expect(await unmarkedOps(bytes)).toEqual([]);
  });

  it('ohne Tore: statt der ersten Tabelle ein Absatz (P), die Fair-Play-Tabelle bleibt', async () => {
    const { root, bytes } = await struct(statisticsTournament([yellow(STAT_IDS.nord, 5)]), locale);
    expect(root.children.map(node => node.role)).toEqual(['H1', 'P', 'H2', 'P', 'H2', 'Table']);
    expect(trim(root.children[3])).toBe(locale === 'de' ? 'Keine Torschützen vorhanden.' : 'No scorers yet.');
    expect(await unmarkedOps(bytes)).toEqual([]);
  });

  it('über mehrere Seiten: je Seite eine Table mit eigenem Kopf, jede Zeile eine Zeile', async () => {
    const teams = Array.from({ length: 60 }, (_, i) => ({ id: `t-${i}`, name: `Team ${String(i + 1).padStart(2, '0')}`, group: 'A' }));
    const { root, bytes } = await struct(hallencupTournament({ title: 'Hallencup Nord', teams, matches: [] }), locale);
    const tables = findAll(root, 'Table');
    expect(tables.length).toBeGreaterThan(1);
    expect(tables.every(table => table.children[0]?.children.every(cell => cell.role === 'TH'))).toBe(true);
    expect(tables.flatMap(table => table.children.slice(1))).toHaveLength(teams.length);
    expect(await unmarkedOps(bytes)).toEqual([]);
  });
});
