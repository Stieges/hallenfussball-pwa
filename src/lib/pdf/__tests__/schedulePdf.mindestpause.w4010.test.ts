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
import { printFinals, printMatchTable } from '../../../design-tokens/print-sheet';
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
    ['de', /^Pause 11:36–11:48$/, /^Spiel um Platz 3$/i],
    ['en', /^Break 11:36–11:48$/, /^(Match for )?3rd place( match)?$/i],
  ] as const)('%s: die Zeile steht vor dem Spiel um Platz 3', async (locale, row, heading) => {
    const texts = await textOf(locale);

    expect(texts.filter((s) => row.test(s))).toHaveLength(1);
    expect(indexOf(texts, row)).toBeLessThan(indexOf(texts, heading));
    expect(indexOf(texts, row)).toBeGreaterThan(-1);
    expect(texts.join(' ')).not.toMatch(/Mindestpause|minimum rest/);
  });

  it('ohne Mindestpause: nur die eingestellte Pause vor der Finalrunde (@W4-026), keine in der Finalrunde', async () => {
    const texts = await textOf('de', asStored(cupNord({ minRestSlots: 0 })));
    // 8 Teams, 2 Felder: 12 Gruppenspiele in 6 Fenstern ab 10:00, Ende 11:10; dazu die eingestellten 5 Minuten
    expect(texts.filter((s) => PAUSE_ROW.test(s))).toEqual(['Pause 11:10–11:15']);
    expect(indexOf(texts, PAUSE_ROW)).toBeLessThan(indexOf(texts, /^Halbfinale/i));
    expect(indexOf(texts, PAUSE_ROW)).toBeLessThan(indexOf(texts, /^11:15$/));
  });

  it('ohne Mindestpause und ohne Pause vor der Finalrunde keine Zeile', async () => {
    const texts = await textOf('de', asStored(cupNord({ minRestSlots: 0, breakBetweenPhases: 0 })));

    expect(texts.filter((s) => PAUSE_ROW.test(s))).toEqual([]);
  });

  it('Viertelfinale: je eine Pause vor dem Viertelfinale, vor Halbfinale 1, zwischen den Halbfinals und vor Platz 3', async () => {
    const texts = await textOf('de', cup());
    // Gruppenphase: 24 Spiele auf 1 Feld, letzter Anstoß 14:36, Ende 14:46. Ein Team braucht 3 × (10 + 2) + 2 = 38 Minuten;
    // Gruppe D spielt zuletzt (a = 0) und erst im zweiten Viertelfinale (b = 12): 26 Minuten, Anpfiff 15:12.
    // Viertelfinals 15:12 bis 15:48 im 12-Minuten-Fenster; ein K.-o.-Spiel beginnt 4 Fenster (48 Min.) nach seinem Zuführer:
    // Halbfinale 1 = 15:24 + 48 = 16:12, Halbfinale 2 = 15:48 + 48 = 16:36, Platz 3 = 16:36 + 48 = 17:24.
    // Eine Pause beginnt ein Fenster nach dem vorigen Anstoß. Geprüft: Anstoß davor, Zeile, Anstoß danach.
    const around = texts.flatMap((s, i) => {
      if (!PAUSE_ROW.test(s)) {
        return [];
      }
      const clock = /^\d\d:\d\d$/;
      return [[texts.slice(0, i).reverse().find((t) => clock.test(t)), s, texts.slice(i + 1).find((t) => clock.test(t))]];
    });

    expect(around).toEqual([
      ['14:36', 'Pause 14:46–15:12', '15:12'],
      ['15:48', 'Pause 16:00–16:12', '16:12'],
      ['16:12', 'Pause 16:24–16:36', '16:36'],
      ['16:36', 'Pause 16:48–17:24', '17:24'],
    ]);
    expect(indexOf(texts, /^Pause 14:46/)).toBeLessThan(indexOf(texts, /^Viertelfinale/i));
    expect(texts.join(' ')).not.toContain('Mindestpause');
  });

  it('die Pausen zählen zur Höhe, und jede steht auf der Seite ihres Spiels – auch bei Seitenumbrüchen', () => {
    const tournament = cup();
    for (const room of [0, 30, 60, 90, 120]) {
      const geo = (base: PageGeometry): PageGeometry => ({ ...base, bottom: base.bottom - room });
      const { model, geo: used } = modelOf(FALL_B, { tournament, geo });
      const finals = model.pages.flatMap((page) => page.blocks.filter((b): b is FinalsBlock => b.kind === 'finals'));
      let pauses = 0;
      // @W4-026: die Pause vor der Finalrunde steht genau einmal da, im Teil mit der ersten Runde, über dessen Kopf
      const above = finals.filter((block) => block.pauseAbove !== undefined);
      expect(above).toEqual([finals[0]]);
      expect(finals[0].rounds.length).toBeGreaterThan(0);
      expect(finals[0].rounds[0].rule).toBeUndefined();
      expect(finals[0].pauseAbove?.[0].y).toBeGreaterThan(finals[0].top);
      // sie zählt zur Höhe: zwischen Blockoberkante und Kopflinie liegen Pausenzeile und Spaltenkopf
      expect(finals[0].head.rule.y - finals[0].top).toBeCloseTo(printFinals.roundHeight + printMatchTable.headHeight, 3);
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

describe('@W4-026 PDF: die Pause vor der Finalrunde', () => {
  it.each([
    ['de', /^Pause \d\d:\d\d–\d\d:\d\d$/, /^Halbfinale/i],
    ['en', /^Break \d\d:\d\d–\d\d:\d\d$/, /^Semi/i],
  ] as const)('%s: die Zeile steht vor der ersten Runde, ohne Grund', async (locale, row, heading) => {
    const texts = await textOf(locale, asStored(cupNord({ numberOfFields: 1, minRestSlots: 1 })));

    expect(indexOf(texts, row)).toBeGreaterThan(-1);
    expect(indexOf(texts, row)).toBeLessThan(indexOf(texts, heading));
    expect(texts.join(' ')).not.toMatch(/Mindestpause|minimum rest/);
  });
});
