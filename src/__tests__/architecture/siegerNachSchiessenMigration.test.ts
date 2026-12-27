/**
 * 20261228_001 „Strafstoßschießen nach Korrektur und Wieder öffnen nennt den Sieger“ (hf-q518, @EK-071). Diff-Wächter.
 * Den Verhaltensbeweis gegen echtes Postgres führen scripts/sieger-nach-schiessen-check.sh und
 * scripts/match-engine-parity.sh; dieser Wächter hält fest:
 *  - genau eine Funktion, jüngste Fassung davor (20261223_001); nur die eine Zeile der Entscheidungsart ändert sich,
 *  - Rückweg = Funktion wörtlich aus dem Vorgänger, Fail-fast mit alter und neuer Prüfsumme,
 *  - keine Tabelle, Spalte, Policy, kein Trigger, keine Rechte- oder Datenänderung,
 *  - Server und App tragen dieselbe Bedingung (Schießen am Feld, nicht überholt, Gleichstand),
 *  - Drift-Zuordnung und Rechte-Assertion.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { functionBlock, latestBefore, lineDiff, readMigration } from './migrationFunctionDiff';

const ROOT = resolve(__dirname, '../../..');
const MIGRATION_NAME = '20261228_001_sieger_nach_schiessen.sql';
const BASE = '20261223_001_korrektur_strafstoss.sql';
const FN = 'match_engine.cache_columns';
const ASSERTION = 'sieger-nach-schiessen-engine';
const read = (path: string): string => readFileSync(resolve(ROOT, path), 'utf8');

const migration = readMigration(MIGRATION_NAME);
const rollback = read(`supabase/rollbacks/${MIGRATION_NAME.replace('.sql', '_rollback.sql')}`);
const drift = read('scripts/db-drift-check.sh');
const assertions = read('scripts/db_privilege_assertions.sql');
const app = read('src/core/match/client/cacheColumns.ts');

/** Funktionskörper wie `pg_proc.prosrc`. */
function prosrc(text: string): string {
  const block = functionBlock(text, FN).join('\n');
  return block.slice(block.indexOf('AS $$') + 'AS $$'.length, block.lastIndexOf('$$;'));
}
const md5 = (text: string): string => createHash('md5').update(text).digest('hex');

describe('20261228_001: Diff-Wächter', () => {
  it('die Migration ersetzt genau diese eine Funktion', () => {
    const defined = [...migration.matchAll(/^CREATE OR REPLACE FUNCTION ([a-z_.]+)\(/gm)].map((m) => m[1]);
    expect(defined).toEqual([FN]);
  });

  it('Vorgänger ist die jüngste Fassung davor', () => {
    expect(latestBefore(MIGRATION_NAME, FN)).toBe(BASE);
  });

  it('nur die Zeile der Entscheidungsart ändert sich, sonst nur Hinzufügungen', () => {
    const diff = lineDiff(functionBlock(readMigration(BASE), FN), functionBlock(migration, FN));
    expect(diff.removed).toEqual(["WHEN v_decided = 'shootout' OR v_entered IS NOT NULL THEN 'penalty'"]);
    expect(diff.added.filter((line) => !line.startsWith('--'))).toEqual([
      "WHEN v_decided = 'shootout' OR v_entered IS NOT NULL",
      "OR (v_phase = 'shootout' AND NOT v_superseded",
      "AND match_engine.effective_score(p_state, v_a) = match_engine.effective_score(p_state, v_b)) THEN 'penalty'",
    ]);
  });

  it('Signatur, Sprache und search_path wie vorher', () => {
    const head = (text: string) => functionBlock(text, FN).slice(0, functionBlock(text, FN).indexOf('AS $$'));
    expect(head(migration)).toEqual(head(readMigration(BASE)));
  });

  it('Fail-fast nennt die Prüfsummen der alten und der neuen Fassung', () => {
    expect(migration).toContain(md5(prosrc(readMigration(BASE))));
    expect(migration).toContain(md5(prosrc(migration)));
  });

  it('Rückweg enthält den Vorgängertext wörtlich', () => {
    expect(rollback).toContain(functionBlock(readMigration(BASE), FN).join('\n'));
  });

  it('nur die Funktion: keine Tabelle, Spalte, Policy, kein Trigger, keine Rechte, keine Daten', () => {
    const code = migration.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n');
    expect(code).not.toMatch(/\b(CREATE|ALTER|DROP)\s+(TABLE|POLICY|TRIGGER|INDEX|VIEW|TYPE|SCHEMA)\b/i);
    expect(code).not.toMatch(/^\s*(GRANT|REVOKE)\b/im);
    expect(code.replace(functionBlock(code, FN).join('\n'), '')).not.toMatch(/^\s*(INSERT|UPDATE|DELETE|TRUNCATE)\b/im);
  });

  it('Server und App: Schießen am Feld, nicht überholt, nur bei Gleichstand', () => {
    expect(functionBlock(migration, FN).join('\n')).toContain('NOT v_superseded');
    expect(app).toContain('shootoutCounts(state) && gleichstand');
  });
});

describe('20261228_001: Drift-Check', () => {
  it('die Assertion steht in der SQL-Datei, in PRIVILEGE_ASSERTION_NAMES und in pending_assertions_for', () => {
    const mapping = drift.match(new RegExp(`    ${MIGRATION_NAME.replace('.', '\\.')}\\)\\n(?:\\s+#[^\\n]*\\n)*\\s+echo "([^"]+)"`));
    expect(mapping?.[1]).toBe(ASSERTION);
    expect(assertions).toContain(`SELECT '${ASSERTION}',`);
    expect(drift).toContain(`  "${ASSERTION}"`);
  });
});
