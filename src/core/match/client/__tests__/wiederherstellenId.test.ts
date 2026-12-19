/**
 * wiederherstellenId (PR-09 Task 9.3, Voraussetzung für @AE-027): dasselbe Rückgängig ergibt auf zwei
 * Geräten dieselbe ID, ein anderes Rückgängig eine andere. Kein Szenario-Test (Baustein).
 */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { wiederherstellenId } from '../wiederherstellenId';

const RUECKGAENGIG = '11111111-1111-4111-8111-000000000001';

describe('wiederherstellenId', () => {
  it('gleiches Rückgängig, gleiche ID (zwei Geräte)', () => {
    expect(wiederherstellenId(RUECKGAENGIG)).toBe(wiederherstellenId(RUECKGAENGIG));
  });

  it('ist eine gültige UUID (Umschlag des Servers verlangt eine)', () => {
    expect(z.uuid().safeParse(wiederherstellenId(RUECKGAENGIG)).success).toBe(true);
  });

  it('Gegenbeispiel: ein anderes Rückgängig ergibt eine andere ID', () => {
    expect(wiederherstellenId('11111111-1111-4111-8111-000000000002')).not.toBe(wiederherstellenId(RUECKGAENGIG));
  });

  it('Gegenbeispiel: die ID ist nicht die ID des Rückgängig selbst', () => {
    expect(wiederherstellenId(RUECKGAENGIG)).not.toBe(RUECKGAENGIG);
  });

  it('Fixture 72b trägt genau diese ID für das Wiederherstellen ihres Rückgängig', () => {
    const datei = path.join(__dirname, '..', '..', '__fixtures__', '72b-wiederherstellen-feste-id-zweimal.json');
    const events = (JSON.parse(fs.readFileSync(datei, 'utf-8')) as { events: Array<{ id: string; type: string }> }).events;
    const rueckgaengig = events.find((event) => event.type === 'RETRACT');
    const wiederhergestellt = events.filter((event) => event.type === 'GOAL' && event.id !== events[1].id);
    expect(rueckgaengig).toBeDefined();
    expect(wiederhergestellt.map((event) => event.id)).toEqual([wiederherstellenId(rueckgaengig?.id ?? ''), wiederherstellenId(rueckgaengig?.id ?? '')]);
  });
});
