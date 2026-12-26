/**
 * 20261226_001 „Nachrücken statt doppelter Teams“ (@TM-217 bis @TM-221). Diff-Wächter wie koFortsetzenMigration.test.ts.
 * Den Verhaltensbeweis gegen echtes Postgres führt scripts/nachruecken-check.sh; dieser Wächter hält fest:
 *  - Prüfsummen der alten und neuen `complete_group` und der neuen Rechnung,
 *  - Rückweg = `complete_group` wörtlich aus dem Vorgänger,
 *  - Drift-Zuordnung und Rechte-Assertion, keine PENDING-LIVE-Zeile.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { functionBlock, latestBefore, readMigration } from './migrationFunctionDiff';

const ROOT = resolve(__dirname, '../../..');
const MIGRATION_NAME = '20261226_001_runde_und_achtelfinale.sql';
const BASE_NAME = '20261110_006_group_completion.sql';
const FN = 'public.complete_group';
const PLAN_FN = 'match_engine.plan_group_sides';
const ASSERTION = 'nachruecken-runde-achtelfinale';
const OLD_MD5 = '157f5f6267844b16a13308188e4a53fe';
const NEW_MD5 = 'e62ab1ddcc05b18b3de9cb3695b18d61';
const PLAN_MD5 = 'a225008978c4698a1cecbcbbaa2600e9';

const migration = readMigration(MIGRATION_NAME);
const rollback = readFileSync(resolve(ROOT, `supabase/rollbacks/${MIGRATION_NAME.replace('.sql', '_rollback.sql')}`), 'utf8');
const drift = readFileSync(resolve(ROOT, 'scripts/db-drift-check.sh'), 'utf8');
const assertions = readFileSync(resolve(ROOT, 'scripts/db_privilege_assertions.sql'), 'utf8');
const pending = readFileSync(resolve(ROOT, 'supabase/migrations/PENDING-LIVE.txt'), 'utf8');

/** md5 des Funktionskörpers wie `md5(pg_proc.prosrc)`. */
function bodyMd5(text: string, fn: string): string {
  const block = functionBlock(text, fn).join('\n');
  const body = block.slice(block.indexOf('AS $$') + 'AS $$'.length, block.lastIndexOf('$$;'));
  return createHash('md5').update(body).digest('hex');
}

describe('20261226_001: Diff-Wächter', () => {
  it('Prüfsummen: complete_group alt und neu, plan_group_sides neu', () => {
    expect(latestBefore(MIGRATION_NAME, FN)).toBe(BASE_NAME);
    expect(latestBefore(MIGRATION_NAME, PLAN_FN)).toBe('');
    expect(bodyMd5(readMigration(BASE_NAME), FN)).toBe(OLD_MD5);
    expect(bodyMd5(migration, FN)).toBe(NEW_MD5);
    expect(bodyMd5(migration, PLAN_FN)).toBe(PLAN_MD5);
  });

  it('Kopf nennt alle drei Prüfsummen; Fail-fast in Migration und Rückweg die zwei von complete_group', () => {
    expect(migration).toContain(`-- md5(prosrc) complete_group: alt ${OLD_MD5}, neu ${NEW_MD5}.`);
    expect(migration).toContain(`-- md5(prosrc) plan_group_sides: neu ${PLAN_MD5}.`);
    const failFast = `md5(p.prosrc) IN ('${OLD_MD5}', '${NEW_MD5}')`;
    expect(migration).toContain(failFast);
    expect(rollback).toContain(failFast);
  });

  it('Rückweg enthält complete_group wörtlich aus 20261110_006', () => {
    const previous = functionBlock(readMigration(BASE_NAME), FN);
    expect(previous.length).toBeGreaterThan(0);
    expect(rollback).toContain(previous.join('\n'));
  });

  it('die Assertion steht in der SQL-Datei, in PRIVILEGE_ASSERTION_NAMES und in pending_assertions_for', () => {
    const mapping = drift.match(new RegExp(`    ${MIGRATION_NAME.replace('.', '\\.')}\\)\\n(?:\\s+#[^\\n]*\\n)*\\s+echo "([^"]+)"`));
    expect(mapping?.[1]).toBe(ASSERTION);
    expect(assertions).toContain(`SELECT '${ASSERTION}',`);
    const names = drift.slice(drift.indexOf('PRIVILEGE_ASSERTION_NAMES=('));
    expect(names.slice(0, names.indexOf('\n)'))).toContain(`  "${ASSERTION}"`);
  });

  it('keine PENDING-LIVE-Zeile: vor dem Merge eingespielt – sonst ließe der Drift-Check die Assertion aus', () => {
    const lines = pending.split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean);
    expect(lines.filter((l) => l.startsWith(`${MIGRATION_NAME} `))).toHaveLength(0);
  });
});
