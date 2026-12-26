/**
 * @W4-010 (Record Wizard-Zeitrahmen): Neu-Planen erzeugt den Spielplan neu und hält die Mindestpause zwischen
 * K.-o.-Spielen ein.
 */
import { describe, expect, it } from 'vitest';
import { buildReplanPreview } from '../utils/replan';
import { asStored, cupNord, finalsOf } from '../../../core/generators/__tests__/finalsMindestpauseKit';
import { formatTime } from '../../../core/generators/scheduleHelpers';

describe('@W4-010:teil Neu-Planen', () => {
  it('Spiel um Platz 3 beginnt nach der Pause, auch wenn der alte Plan keine hatte', () => {
    const before = asStored(cupNord({ minRestSlots: 0 }));

    const preview = buildReplanPreview({ ...before, minRestSlots: 1 });

    expect(preview.status).toBe('preview');
    if (preview.status !== 'preview') { return; }
    expect(finalsOf(preview.schedule).map((m) => m.time)).toEqual(['11:15', '11:15', '11:39', '11:51']);
    expect(formatTime(preview.endTime)).toBe('12:01');
    expect((preview.schedule.restPauses ?? []).map((p) => `${formatTime(p.from)}–${formatTime(p.to)}`)).toEqual(['11:27–11:39']);
  });
});
