/**
 * Sprache des Statistik-Exports (@DR-022: der Export folgt der App-Sprache): `exportStatisticsToPDF` nimmt die Sprache der App
 * (Vorgabe `i18next.language`) und baut daraus Texte, Dateiname und Sprache der Datei. Gespeichert wird nichts (`savePdf` ist abgefangen).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readMetadata } from './pdfjsLayout';
import { statisticsTournament } from './statisticsFixture';
import { cellTexts } from './statisticsSupport';
import { readLayout } from './pdfjsLayout';

const saved = vi.hoisted(() => ({ calls: [] as Array<{ bytes: Uint8Array; filename: string }> }));
vi.mock('../savePdf', () => ({ savePdf: (bytes: Uint8Array, filename: string) => { saved.calls.push({ bytes, filename }); } }));
vi.mock('../appTranslator', async () => {
  const { translatorFor } = await import('./pdfText');
  return { appTranslator: (locale: 'de' | 'en') => translatorFor(locale) };
});

import { exportStatisticsToPDF } from '../statisticsPdf';

beforeEach(() => { saved.calls.length = 0; });

describe.each([
  ['de', 'Statistik-Bericht', 'Hallencup_Nord_Statistik.pdf'],
  ['de-DE', 'Statistik-Bericht', 'Hallencup_Nord_Statistik.pdf'],
  ['en', 'Statistics report', 'Hallencup_Nord_Statistics.pdf'],
  ['en-GB', 'Statistics report', 'Hallencup_Nord_Statistics.pdf'],
] as const)('@DR-022 Export in der App-Sprache %s', (language, title, filename) => {
  it('Texte, Dateiname und Sprache der Datei folgen der App-Sprache', async () => {
    await exportStatisticsToPDF(statisticsTournament(), undefined, language);
    expect(saved.calls).toHaveLength(1);
    const [{ bytes, filename: name }] = saved.calls as [{ bytes: Uint8Array; filename: string }];
    expect(name).toBe(filename);
    expect((await readMetadata(bytes)).lang).toBe(language.startsWith('en') ? 'en' : 'de');
    const [page] = await readLayout(bytes);
    expect(cellTexts(page)[0]).toEqual([title]);
  });
});
