/**
 * @W4-010 / @TM-174: Der gedruckte Spielplan zeigt die eingeschobene Pause nur mit ihren Zeiten (den Grund sieht nur die
 * Turnierleitung am Gerät); sie bleibt beim Spiel, vor dem sie steht, und zählt zur Höhe.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../core/generators/finalsSwitches', () => ({
  FINALS_NEW_TEMPLATES_ENABLED: true,
  FINALS_ALLOCATION_ENABLED: true,
  FINALS_ROUND_OF_16_ENABLED: true,
}));

import { generateFullSchedule } from '../../../core/generators';
import { asStored, cupNord } from '../../../core/generators/__tests__/finalsMindestpauseKit';
import type { PageGeometry } from '../layout';
import type { FinalsBlock } from '../model/types';
import { matchPages, modelOf } from '../model/__tests__/modelSupport';
import { buildSchedulePdf } from '../schedulePdf';
import { FALL_B } from './fixtures/handzettelFaelle';
import { readLayout } from './pdfjsLayout';
import { translatorFor } from './pdfText';

/** 4 Gruppen auf einem Feld, Mindestpause 3: Pausen vor Halbfinale 1, zwischen den Halbfinals und vor Platz 3. */
const cup = () => asStored(cupNord({ finalsConfig: { preset: 'top-8' }, numberOfFields: 1, minRestSlots: 3 }, ['A', 'B', 'C', 'D']));

async function textOf(locale: 'de' | 'en', tournament = asStored(cupNord())): Promise<string[]> {
  const { bytes } = await buildSchedulePdf({
    schedule: generateFullSchedule(tournament, locale), standings: undefined,
    options: { locale, translate: translatorFor(locale), tournament },
  });
  return (await readLayout(bytes)).flatMap((page) => page.texts.map((t) => t.str.trim())).filter((s) => s !== '');
}

const indexOf = (texts: string[], pattern: RegExp): number => texts.findIndex((s) => pattern.test(s));

const PAUSE_ROW = /^Pause \d\d:\d\d–\d\d:\d\d/;

describe('@W4-010:teil PDF Spielplan', () => {
  it.each([
    ['de', /^Pause 11:27–11:39$/, /^Spiel um Platz 3$/i],
    ['en', /^Break 11:27–11:39$/, /^(Match for )?3rd place( match)?$/i],
  ] as const)('%s: die Zeile steht vor dem Spiel um Platz 3', async (locale, row, heading) => {
    const texts = await textOf(locale);

    expect(texts.filter((s) => row.test(s))).toHaveLength(1);
    expect(indexOf(texts, row)).toBeLessThan(indexOf(texts, heading));
    expect(indexOf(texts, row)).toBeGreaterThan(-1);
    expect(texts.join(' ')).not.toMatch(/Mindestpause|minimum rest/);
  });

  it('ohne Mindestpause keine Zeile', async () => {
    const texts = await textOf('de', asStored(cupNord({ minRestSlots: 0 })));

    expect(texts.filter((s) => PAUSE_ROW.test(s))).toEqual([]);
  });

  it('Viertelfinale: vor Halbfinale 1, zwischen den Halbfinals und vor Platz 3', async () => {
    const texts = await textOf('de', cup());

    expect(texts.filter((s) => PAUSE_ROW.test(s))).toHaveLength(3);
    expect(texts.join(' ')).not.toContain('Mindestpause');
  });

  it('die Pausen zählen zur Höhe, und jede steht auf der Seite ihres Spiels – auch bei Seitenumbrüchen', () => {
    const tournament = cup();
    for (const room of [0, 30, 60, 90, 120]) {
      const geo = (base: PageGeometry): PageGeometry => ({ ...base, bottom: base.bottom - room });
      const { model, geo: used } = modelOf(FALL_B, { tournament, geo });
      const finals = model.pages.flatMap((page) => page.blocks.filter((b): b is FinalsBlock => b.kind === 'finals'));
      let pauses = 0;
      for (const block of finals) {
        for (const round of block.rounds) {
          pauses += (round.pauseBefore === undefined ? 0 : 1) + Object.keys(round.rowPauses ?? {}).length;
          for (const row of round.rows) {
            expect(row.box.y + row.box.h).toBeLessThanOrEqual(block.top + block.height + 0.001);
          }
        }
        expect(block.top + block.height).toBeLessThanOrEqual(used.bottom + 0.001);
      }
      expect(pauses).toBe(3);
      expect(matchPages(model).length).toBeGreaterThan(0);
    }
  });
});
