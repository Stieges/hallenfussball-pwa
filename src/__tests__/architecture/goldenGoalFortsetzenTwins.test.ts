/**
 * 20261212_001 „Golden Goal fortsetzen“ (@SL-279, Befund C-GOLDEN-GOAL-RUECKNAHME, Review PR #647 K7). Diff-Wächter der Migration.
 * Den Szenario-Beweis gegen echtes Postgres führen scripts/match-engine-parity.sh (Fixtures 73a bis 73d) und scripts/fortsetzen-spaet-check.sh (Kategorie N, N14 bis N20);
 * dieser Wächter hält fest:
 *  - match_engine.apply_effect = Fassung 20261210_001, nur hinzugefügte Zeilen (Rücknahme des beendenden Tors im Zweig REOPEN),
 *  - public.append_match_events = Fassung 20261204_001, nur hinzugefügte Zeilen (Ankunft ab dem beendenden Tor, Fristen wie nach einem Abpfiff),
 *  - public_view.match_events = Fassung 20261124_001, nur hinzugefügte Zeilen (zurückgenommenes Golden-Goal-Tor nicht mehr öffentlich, @ZM-180 Z. 2),
 *  - Fail-fast: die Prüfsummen der alten und der neuen Fassung, Rückweg = die drei Funktionstexte wörtlich,
 *  - die Ankunftsfrist am Server (@SL-147: 120 s) = CONTINUE_ARRIVAL_WINDOW_MS, die Tippzeit = CONTINUE_WINDOW_MS (30 s), Zuordnung im Drift-Check, PENDING-LIVE-Zeile.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { CONTINUE_ARRIVAL_WINDOW_MS, CONTINUE_WINDOW_MS } from '../../core/match/handlers/reopen';
import { functionBlock, lineDiff, readMigration } from './migrationFunctionDiff';

const ROOT = resolve(__dirname, '../../..');
const MIGRATION_NAME = '20261212_001_golden_goal_fortsetzen.sql';
const ASSERTION = 'golden-goal-fortsetzen-engine';
const APPLY = 'match_engine.apply_effect';
const APPEND = 'public.append_match_events';
const BASE_APPLY = '20261210_001_fortsetzen_frist_handabpfiff.sql';
const BASE_APPEND = '20261204_001_fortsetzen_nach_folgespiel.sql';
const BASE_VIEW = '20261124_001_zeitstrafe_endet_bei_gegentor.sql';
const VIEW = 'public_view.match_events';
const MD5_APPLY_ALT = '113039b045921971854a449998d354ad';
const MD5_APPEND_ALT = 'abd514dc4f21b78f9abd912d880cdd25';
const MD5_APPLY_NEU = '229034daed4e3a5ae2bb17276feee136';
const MD5_APPEND_NEU = '569491e1c4c7e962c6ec6e5b845cd8b9';
const MD5_VIEW_ALT = 'c697a68d6126b0ffb045551d3d39be51';
const MD5_VIEW_NEU = '05c7a3f244f6a88b7ed646233ddd2a72';
const migration = readMigration(MIGRATION_NAME);
const rollback = readFileSync(resolve(ROOT, 'supabase/rollbacks/20261212_001_golden_goal_fortsetzen_rollback.sql'), 'utf8');
const drift = readFileSync(resolve(ROOT, 'scripts/db-drift-check.sh'), 'utf8');
const assertions = readFileSync(resolve(ROOT, 'scripts/db_privilege_assertions.sql'), 'utf8');
const pending = readFileSync(resolve(ROOT, 'supabase/migrations/PENDING-LIVE.txt'), 'utf8');

/** Funktionskörper wie `pg_proc.prosrc`: der Text zwischen „AS $$“ und dem schließenden „$$;“. */
function prosrc(text: string, fn: string): string {
  const block = functionBlock(text, fn).join('\n');
  return block.slice(block.indexOf('AS $$') + 'AS $$'.length, block.lastIndexOf('$$;'));
}
const md5 = (text: string): string => createHash('md5').update(text).digest('hex');

describe('20261212_001: Diff-Wächter', () => {
  it('apply_effect = Fassung 20261210_001 plus nur hinzugefügte Zeilen (nichts entfernt)', () => {
    const diff = lineDiff(functionBlock(readMigration(BASE_APPLY), APPLY), functionBlock(migration, APPLY));
    expect(diff.removed).toEqual([]);
    expect(diff.added.length).toBeGreaterThan(0);
    expect(diff.added.join('\n')).toContain("p_state ->> 'baseDecidedBy' = 'goldenGoal'");
  });

  it('append_match_events = Fassung 20261204_001 plus nur hinzugefügte Zeilen (nichts entfernt)', () => {
    const diff = lineDiff(functionBlock(readMigration(BASE_APPEND), APPEND), functionBlock(migration, APPEND));
    expect(diff.removed).toEqual([]);
    expect(diff.added.length).toBeGreaterThan(0);
    expect(diff.added.join('\n')).toContain("v_state ->> 'baseDecidedBy' = 'goldenGoal'");
  });

  it('public_view.match_events = Fassung 20261124_001 plus nur hinzugefügte Zeilen (nichts entfernt)', () => {
    const diff = lineDiff(functionBlock(readMigration(BASE_VIEW), VIEW), functionBlock(migration, VIEW));
    expect(diff.removed).toEqual([]);
    expect(diff.added.length).toBeGreaterThan(0);
    expect(diff.added.join('\n')).toContain("(SELECT n.type FROM ev n");
  });

  it('die Prüfsummen im Fail-fast sind die der alten und der neuen Fassung (md5 des Funktionskörpers)', () => {
    expect(md5(prosrc(readMigration(BASE_APPLY), APPLY))).toBe(MD5_APPLY_ALT);
    expect(md5(prosrc(readMigration(BASE_APPEND), APPEND))).toBe(MD5_APPEND_ALT);
    expect(md5(prosrc(migration, APPLY))).toBe(MD5_APPLY_NEU);
    expect(md5(prosrc(migration, APPEND))).toBe(MD5_APPEND_NEU);
    expect(md5(prosrc(readMigration(BASE_VIEW), VIEW))).toBe(MD5_VIEW_ALT);
    expect(md5(prosrc(migration, VIEW))).toBe(MD5_VIEW_NEU);
    expect(migration).toContain(`md5(v_apply) NOT IN ('${MD5_APPLY_ALT}', '${MD5_APPLY_NEU}')`);
    expect(migration).toContain(`md5(v_append) NOT IN ('${MD5_APPEND_ALT}', '${MD5_APPEND_NEU}')`);
    expect(migration).toContain(`md5(v_view) NOT IN ('${MD5_VIEW_ALT}', '${MD5_VIEW_NEU}')`);
  });

  it('die Fristen: Tippzeit 30 s in der Rechenfunktion = CONTINUE_WINDOW_MS; Ankunftsfrist am Server nach einem Golden Goal wie nach einem Abpfiff (@SL-147) = CONTINUE_ARRIVAL_WINDOW_MS, keine eigene engere Konstante', () => {
    const body = prosrc(migration, APPEND);
    expect(body).toContain(`c_continue_window_ms constant bigint := ${CONTINUE_ARRIVAL_WINDOW_MS};`);
    expect(body).not.toContain('c_continue_window_golden_ms');
    expect(prosrc(migration, APPLY)).toContain(`c_continue_window_ms constant bigint := ${CONTINUE_WINDOW_MS};`);
  });

  it('der Abpfiff-Fall bleibt wie er war: das Ankunftsfenster von 120 s und die Marke „jüngstes MATCH_END“ stehen unverändert in append_match_events', () => {
    const body = prosrc(migration, APPEND);
    expect(body).toContain('c_continue_window_ms constant bigint := 120000;');
    expect(body).toContain("e.type = 'MATCH_END'");
  });

  it('keine Tabelle, Spalte, Policy, kein Trigger; drei Funktionen; Rechte von apply_effect ausdrücklich wiederhergestellt', () => {
    expect(migration).not.toMatch(/\b(CREATE|ALTER|DROP)\s+(TABLE|POLICY|TRIGGER|INDEX|VIEW)\b/i);
    expect(migration.match(/CREATE OR REPLACE FUNCTION/g)).toHaveLength(3);
    expect(migration).toContain('REVOKE ALL ON FUNCTION match_engine.apply_effect(jsonb, jsonb, jsonb) FROM PUBLIC;');
    expect(migration).toContain('GRANT EXECUTE ON FUNCTION match_engine.apply_effect(jsonb, jsonb, jsonb) TO authenticated, anon, service_role;');
  });

  it('Rückweg = die drei Funktionstexte wörtlich aus 20261210_001, 20261204_001 und 20261124_001, mit Prüfsummen-Wächter auf diese Fassung', () => {
    expect(rollback).toContain(functionBlock(readMigration(BASE_APPLY), APPLY).join('\n'));
    expect(rollback).toContain(functionBlock(readMigration(BASE_APPEND), APPEND).join('\n'));
    expect(rollback).toContain(`<> '${MD5_APPLY_NEU}'`);
    expect(rollback).toContain(functionBlock(readMigration(BASE_VIEW), VIEW).join('\n'));
    expect(rollback).toContain(`<> '${MD5_APPEND_NEU}'`);
    expect(rollback).toContain(`<> '${MD5_VIEW_NEU}'`);
  });
});

describe('20261212_001: Drift-Check, PENDING-LIVE', () => {
  it('die Assertion steht in der SQL-Datei, in PRIVILEGE_ASSERTION_NAMES und in pending_assertions_for', () => {
    const mapping = drift.match(new RegExp(`    ${MIGRATION_NAME.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\)\\n(?:\\s+#[^\\n]*\\n)*\\s+echo "([^"]+)"`));
    expect(mapping?.[1]).toBe(`${ASSERTION} public-read-core-unchanged`);
    expect(assertions).toContain(`SELECT '${ASSERTION}',`);
    expect(drift).toContain(`  "${ASSERTION}"`);
  });

  it('die Assertion prüft Kennzeichen, den Zweig goldenGoal in REOPEN, die Ankunfts-Konstante, die Rechte beider Funktionen', () => {
    const block = assertions.slice(assertions.indexOf(`SELECT '${ASSERTION}',`));
    expect(block).toContain("position('20261212_001' IN p.prosrc) > 0");
    expect(block).toContain("position('goldenGoal' IN substr(p.prosrc");
    expect(block).toContain("position('v_gg_goal_id' IN p.prosrc) > 0");
    expect(block).toContain('NOT p.prosecdef');
    expect(block).toContain('AND p.prosecdef');
    expect(block).toContain("NOT has_function_privilege('anon', p.oid, 'EXECUTE')");
  });

  it('die PENDING-LIVE-Zeile steht (nicht eingespielt) mit demselben Vergleichsstand wie jede weitere Zeile', () => {
    const lines = pending.split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean);
    const meine = lines.filter((l) => l.startsWith(`${MIGRATION_NAME} `));
    expect(meine).toHaveLength(1);
    expect(meine[0]).toMatch(/^\S+ 20\d\d-\d\d-\d\d [0-9a-f]{40}$/);
  });
});
