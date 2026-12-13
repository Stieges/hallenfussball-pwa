/**
 * 20261213_001 „Weichen beim Fortsetzen“ (Fortsetzen PR-9 Teil A; @SL-266, @SL-267 Z. 1 bis 3, @AP-015 Z. 12). Diff-Wächter der Migration.
 * Den Szenario-Beweis gegen echtes Postgres führt scripts/fortsetzen-spaet-check.sh (Kategorie V, V1 bis V12); dieser Wächter hält fest:
 *  - public.append_match_events = Fassung 20261212_001, nur hinzugefügte Zeilen (die Weichen liegen allein in der Serverschicht, kein Zwilling in der Engine),
 *  - Fail-fast: die Prüfsummen der alten und der neuen Fassung, Rückweg = der Funktionstext wörtlich aus 20261212_001, mit Prüfsummen-Wächter,
 *  - keine neue Konstante (gleiche Regel, gleiche Zahl: die Fristen bleiben die aus @SL-147), keine Tabelle/Spalte/Policy/Trigger, eine Funktion,
 *  - Rechte-Assertion + Zuordnung im Drift-Check, PENDING-LIVE-Zeile (Format, Frist 7 Tage).
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { CONTINUE_ARRIVAL_WINDOW_MS } from '../../core/match/handlers/reopen';
import { functionBlock, lineDiff, readMigration } from './migrationFunctionDiff';

const ROOT = resolve(__dirname, '../../..');
const MIGRATION_NAME = '20261213_001_fortsetzen_weichen.sql';
const ASSERTION = 'fortsetzen-weichen-append';
const APPEND = 'public.append_match_events';
const BASE_APPEND = '20261212_001_golden_goal_fortsetzen.sql';
const MD5_APPEND_ALT = '569491e1c4c7e962c6ec6e5b845cd8b9';
const MD5_APPEND_NEU = '19ffbf3f139a2257e8a054b1d6af6ef4';
const migration = readMigration(MIGRATION_NAME);
const rollback = readFileSync(resolve(ROOT, 'supabase/rollbacks/20261213_001_fortsetzen_weichen_rollback.sql'), 'utf8');
const drift = readFileSync(resolve(ROOT, 'scripts/db-drift-check.sh'), 'utf8');
const assertions = readFileSync(resolve(ROOT, 'scripts/db_privilege_assertions.sql'), 'utf8');
const pending = readFileSync(resolve(ROOT, 'supabase/migrations/PENDING-LIVE.txt'), 'utf8');

/** Funktionskörper wie `pg_proc.prosrc`: der Text zwischen „AS $$“ und dem schließenden „$$;“. */
function prosrc(text: string, fn: string): string {
  const block = functionBlock(text, fn).join('\n');
  return block.slice(block.indexOf('AS $$') + 'AS $$'.length, block.lastIndexOf('$$;'));
}
const md5 = (text: string): string => createHash('md5').update(text).digest('hex');

describe('20261213_001: Diff-Wächter', () => {
  it('append_match_events = Fassung 20261212_001 plus nur hinzugefügte Zeilen (nichts entfernt)', () => {
    const diff = lineDiff(functionBlock(readMigration(BASE_APPEND), APPEND), functionBlock(migration, APPEND));
    expect(diff.removed).toEqual([]);
    expect(diff.added.length).toBeGreaterThan(0);
    const added = diff.added.join('\n');
    expect(added).toContain("m3.origin_a ->> 'matchId' = v_match.id::text");
    expect(added).toContain('"reason": "ALREADY_CONTINUED"');
    expect(added).toContain("'CORRECTED_AFTER_END'");
    expect(added).toContain("'FOLLOW_UP_STARTED'");
  });

  it('die Prüfsummen im Fail-fast sind die der alten und der neuen Fassung (md5 des Funktionskörpers)', () => {
    expect(md5(prosrc(readMigration(BASE_APPEND), APPEND))).toBe(MD5_APPEND_ALT);
    expect(md5(prosrc(migration, APPEND))).toBe(MD5_APPEND_NEU);
    expect(migration).toContain(`md5(v_append) NOT IN ('${MD5_APPEND_ALT}', '${MD5_APPEND_NEU}')`);
  });

  it('keine neue Konstante und keine neue Frist: das Ankunftsfenster bleibt 120 s (= CONTINUE_ARRIVAL_WINDOW_MS), die Serverkonstanten stehen unverändert', () => {
    const diff = lineDiff(functionBlock(readMigration(BASE_APPEND), APPEND), functionBlock(migration, APPEND));
    expect(diff.added.filter((line) => /\bconstant\b/.test(line))).toEqual([]);
    expect(prosrc(migration, APPEND)).toContain(`c_continue_window_ms constant bigint := ${CONTINUE_ARRIVAL_WINDOW_MS};`);
  });

  it('nur eine Funktion, keine Tabelle, Spalte, Policy, kein Trigger; apply_effect (Engine-Zwilling) bleibt unberührt', () => {
    expect(migration).not.toMatch(/\b(CREATE|ALTER|DROP)\s+(TABLE|POLICY|TRIGGER|INDEX|VIEW)\b/i);
    expect(migration.match(/CREATE OR REPLACE FUNCTION/g)).toHaveLength(1);
    expect(migration).not.toContain('match_engine.apply_effect(p_state');
  });

  it('Rückweg = der Funktionstext wörtlich aus 20261212_001, mit Prüfsummen-Wächter auf diese Fassung', () => {
    expect(rollback).toContain(functionBlock(readMigration(BASE_APPEND), APPEND).join('\n'));
    expect(rollback).toContain(`<> '${MD5_APPEND_NEU}'`);
  });

  it('die Herkunft wird wie beim Weiterrücken gelesen (origin_a/origin_b, Art matchResult, matchId) – am Schema, nicht erfunden', () => {
    const advance = readMigration('20261130_001_ko_weiterrueck_server.sql');
    expect(advance).toContain("s.place_src ->> 'kind' = 'matchResult'");
    expect(advance).toContain("s.place_src ->> 'matchId' = v_m.id::text");
    expect(prosrc(migration, APPEND)).toContain("m3.origin_b ->> 'kind' = 'matchResult'");
  });
});

describe('20261213_001: Drift-Check, PENDING-LIVE', () => {
  it('die Assertion steht in der SQL-Datei, in PRIVILEGE_ASSERTION_NAMES und in pending_assertions_for', () => {
    const mapping = drift.match(new RegExp(`    ${MIGRATION_NAME.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\)\\n(?:\\s+#[^\\n]*\\n)*\\s+echo "([^"]+)"`));
    expect(mapping?.[1]).toBe(ASSERTION);
    expect(assertions).toContain(`SELECT '${ASSERTION}',`);
    expect(drift).toContain(`  "${ASSERTION}"`);
  });

  it('die Assertion prüft Kennzeichen, die drei Zusätze und die Rechte (nur authenticated, SECURITY DEFINER, fester search_path)', () => {
    const block = assertions.slice(assertions.indexOf(`SELECT '${ASSERTION}',`));
    expect(block).toContain("position('20261213_001' IN p.prosrc) > 0");
    expect(block).toContain("position('v_reopen_ko_follow_id' IN p.prosrc) > 0");
    expect(block).toContain("position('ALREADY_CONTINUED' IN p.prosrc) > 0");
    expect(block).toContain("position('CORRECTED_AFTER_END' IN p.prosrc) > 0");
    expect(block).toContain('AND p.prosecdef');
    expect(block).toContain("NOT has_function_privilege('anon', p.oid, 'EXECUTE')");
  });

  it('PENDING-LIVE: genau eine Zeile für die Datei, Frist 7 Tage nach dem Anlegen (2026-12-20), commit-vorher = 40 Hex', () => {
    const lines = pending.split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean);
    const mine = lines.filter((l) => l.startsWith(`${MIGRATION_NAME} `));
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatch(/^20261213_001_fortsetzen_weichen\.sql 2026-12-20 [0-9a-f]{40}$/);
  });
});
