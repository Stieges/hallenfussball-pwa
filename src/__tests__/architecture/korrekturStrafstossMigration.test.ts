/**
 * 20261223_001 „Korrektur trägt und löscht das Strafstoßergebnis“ (Korrektur-Paket PR C; @EK-018, @EK-053, @EK-064). Diff-Wächter.
 * Den Verhaltensbeweis gegen echtes Postgres führt scripts/korrektur-strafstoss-check.sh, den Gleichlauf mit der TS-Engine
 * scripts/match-engine-parity.sh; dieser Wächter hält fest:
 *  - jede der sechs Funktionen = jüngste Fassung davor plus Hinzufügungen; geänderte Zeilen sind einzeln benannt,
 *  - Rückweg = ALLE Funktionen der Migration wörtlich aus den Vorgängern, Fail-fast mit alten und neuen Prüfsummen,
 *  - keine Tabelle, Spalte, Policy, kein Trigger, keine Rechte- oder Datenänderung,
 *  - PENDING-LIVE ohne Zeile (eingespielt wird vor dem Merge), Drift-Zuordnung und Rechte-Assertion.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { functionBlock, latestBefore, lineDiff, readMigration } from './migrationFunctionDiff';

const ROOT = resolve(__dirname, '../../..');
const MIGRATION_NAME = '20261223_001_korrektur_strafstoss.sql';
const ASSERTION = 'korrektur-strafstoss-engine';

/** Funktion → Vorgänger und die Zeilen, die nicht wörtlich bleiben (geteilt oder um eine Bedingung ergänzt). */
const FUNCTIONS: ReadonlyArray<{ fn: string; base: string; changed: readonly string[] }> = [
  { fn: 'match_engine.payload_valid', base: '20261110_009_spiel_beenden.sql', changed: [] },
  { fn: 'match_engine.apply_correction', base: '20260928_002_match_engine.sql', changed: ["'seq', p_state -> 'nextSeq')),"] },
  { fn: 'match_engine.apply_retract', base: '20261028_001_transitions_za3.sql', changed: [] },
  { fn: 'match_engine.apply_effect', base: '20261212_001_golden_goal_fortsetzen.sql', changed: ["IF p_state ->> 'phase' = 'shootout' THEN"] },
  {
    fn: 'match_engine.cache_columns',
    base: '20261110_005_result_entry_forfeit.sql',
    changed: [
      "'penalty_score_a', CASE WHEN v_phase = 'shootout' AND NOT v_unplayed THEN (p_state -> 'scores' -> v_a -> 'shootout')::numeric",
      "'penalty_score_b', CASE WHEN v_phase = 'shootout' AND NOT v_unplayed THEN (p_state -> 'scores' -> v_b -> 'shootout')::numeric",
    ],
  },
  { fn: 'public.append_match_events', base: '20261213_001_fortsetzen_weichen.sql', changed: [] },
];

const migration = readMigration(MIGRATION_NAME);
const rollback = readFileSync(resolve(ROOT, `supabase/rollbacks/${MIGRATION_NAME.replace('.sql', '_rollback.sql')}`), 'utf8');
const drift = readFileSync(resolve(ROOT, 'scripts/db-drift-check.sh'), 'utf8');
const assertions = readFileSync(resolve(ROOT, 'scripts/db_privilege_assertions.sql'), 'utf8');
const pending = readFileSync(resolve(ROOT, 'supabase/migrations/PENDING-LIVE.txt'), 'utf8');

/** Funktionskörper wie `pg_proc.prosrc`. */
function prosrc(text: string, fn: string): string {
  const block = functionBlock(text, fn).join('\n');
  return block.slice(block.indexOf('AS $$') + 'AS $$'.length, block.lastIndexOf('$$;'));
}
const md5 = (text: string): string => createHash('md5').update(text).digest('hex');
const code = migration.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n');

describe('20261223_001: Diff-Wächter je Funktion', () => {
  it('die Migration ersetzt genau diese sechs Funktionen', () => {
    const defined = [...migration.matchAll(/^CREATE OR REPLACE FUNCTION ([a-z_.]+)\(/gm)].map((m) => m[1]);
    expect(defined).toEqual(FUNCTIONS.map((f) => f.fn));
  });

  describe.each(FUNCTIONS)('$fn', ({ fn, base, changed }) => {
    it('Vorgänger ist die jüngste Fassung davor', () => {
      expect(latestBefore(MIGRATION_NAME, fn)).toBe(base);
    });

    it('Vorgängertext plus Hinzufügungen; nur die benannten Zeilen ändern sich', () => {
      const diff = lineDiff(functionBlock(readMigration(base), fn), functionBlock(migration, fn));
      expect(diff.removed).toEqual(changed);
      expect(diff.added.length).toBeGreaterThan(0);
    });

    it('Fail-fast nennt die Prüfsummen der alten und der neuen Fassung', () => {
      expect(migration).toContain(`'${md5(prosrc(readMigration(base), fn))}', '${md5(prosrc(migration, fn))}'`);
    });

    it('Rückweg prüft vorher die Fassung dieser Migration', () => {
      expect(rollback).toContain(`('${fn}(`);
      expect(rollback).toContain(`'${md5(prosrc(migration, fn))}'`);
    });

    it('Rückweg enthält den Vorgängertext wörtlich', () => {
      expect(rollback).toContain(functionBlock(readMigration(base), fn).join('\n'));
    });
  });

  it('nur Funktionen: keine Tabelle, Spalte, Policy, kein Trigger, keine Rechte, keine Daten außerhalb der Funktionen', () => {
    expect(code).not.toMatch(/\b(CREATE|ALTER|DROP)\s+(TABLE|POLICY|TRIGGER|INDEX|VIEW|TYPE|SCHEMA)\b/i);
    expect(code).not.toMatch(/^\s*(GRANT|REVOKE)\b/im);
    const outside = FUNCTIONS.reduce((text, { fn }) => text.replace(functionBlock(text, fn).join('\n'), ''), migration);
    expect(outside).not.toMatch(/^\s*(INSERT|UPDATE|DELETE|TRUNCATE)\b/im);
  });
});

describe('20261223_001: Drift-Check, PENDING-LIVE', () => {
  it('die Assertion steht in der SQL-Datei, in PRIVILEGE_ASSERTION_NAMES und in pending_assertions_for', () => {
    const mapping = drift.match(new RegExp(`    ${MIGRATION_NAME.replace('.', '\\.')}\\)\\n(?:\\s+#[^\\n]*\\n)*\\s+echo "([^"]+)"`));
    expect(mapping?.[1]).toBe(ASSERTION);
    expect(assertions).toContain(`SELECT '${ASSERTION}',`);
    expect(drift).toContain(`  "${ASSERTION}"`);
  });

  it('keine PENDING-LIVE-Zeile: 20261223_001 wird vor dem Merge eingespielt – sonst ließe der Drift-Check die Assertion aus', () => {
    const lines = pending.split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean);
    expect(lines.filter((l) => l.startsWith(`${MIGRATION_NAME} `))).toHaveLength(0);
  });
});
