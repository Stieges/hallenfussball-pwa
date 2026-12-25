/** 20261226_001 „Nachrücken statt doppelter Teams“: Verhalten in scripts/nachruecken-check.sh. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';

const MIGRATION_NAME = '20261226_001_runde_und_achtelfinale.sql';
const pending = readFileSync(resolve(__dirname, '../../../supabase/migrations/PENDING-LIVE.txt'), 'utf8');

describe('20261226_001 ist live', () => {
  it('keine PENDING-LIVE-Zeile: vor dem Merge eingespielt – sonst ließe der Drift-Check die Assertion aus', () => {
    const lines = pending.split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean);
    expect(lines.filter((l) => l.startsWith(`${MIGRATION_NAME} `))).toHaveLength(0);
  });
});
