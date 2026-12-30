/** @W1-047 Spielplan-PDF: die Gruppen-Spalte unterscheidet „Gruppe Nord“ und „Gruppe Süd“. */
import { describe, expect, it } from 'vitest';
import { hallencupSchedule, hallencupTournament } from './pdfFixture';
import { flatText, renderSchedulePdf } from './pdfText';

describe('@W1-047 Spielplan-PDF', () => {
  it('druckt „NO“ und „SÜ“ als Gruppenzeichen, nirgends „GR“', async () => {
    const schedule = hallencupSchedule(hallencupTournament({ groups: [{ id: 'A', customName: 'Gruppe Nord' }, { id: 'B', customName: 'Gruppe Süd' }] }));
    const text = flatText(await renderSchedulePdf(schedule, undefined, { includeStandings: true }));
    expect(text).toContain('NO');
    expect(text).toContain('SÜ');
    expect(text).not.toContain('GR');
    expect(text.some((t) => t.includes('Gruppe GR'))).toBe(false);
  });
});
