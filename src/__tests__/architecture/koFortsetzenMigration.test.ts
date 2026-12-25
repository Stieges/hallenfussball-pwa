/**
 * 20261225_001 „Fortsetzen dreht das Weiterrücken zurück“ (A7-1; @AP-015, @SL-266, @TM-157). Diff-Wächter.
 * Den Verhaltensbeweis gegen echtes Postgres führt scripts/ko-fortsetzen-check.sh; dieser Wächter hält fest:
 *  - `advance_knockout` = Fassung aus 20261130_001 plus Hinzufügungen, geänderte Zeilen sind einzeln benannt,
 *  - die Trigger-Funktion `public.matches_advance_knockout()` wird nicht angefasst,
 *  - Rückweg = Funktion und Auslöser wörtlich aus dem Vorgänger, Fail-fast mit alter und neuer Prüfsumme,
 *  - keine Tabelle, Spalte, Policy, Rechte- oder Datenänderung; Drift-Zuordnung und Rechte-Assertion.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { functionBlock, latestBefore, lineDiff, readMigration } from './migrationFunctionDiff';

const ROOT = resolve(__dirname, '../../..');
const MIGRATION_NAME = '20261225_001_ko_fortsetzen_zurueckdrehen.sql';
const BASE_NAME = '20261130_001_ko_weiterrueck_server.sql';
const FN = 'match_engine.advance_knockout';
const ASSERTION = 'ko-fortsetzen-zurueckdrehen';

const migration = readMigration(MIGRATION_NAME);
const rollback = readFileSync(resolve(ROOT, `supabase/rollbacks/${MIGRATION_NAME.replace('.sql', '_rollback.sql')}`), 'utf8');
const drift = readFileSync(resolve(ROOT, 'scripts/db-drift-check.sh'), 'utf8');
const assertions = readFileSync(resolve(ROOT, 'scripts/db_privilege_assertions.sql'), 'utf8');
const pending = readFileSync(resolve(ROOT, 'supabase/migrations/PENDING-LIVE.txt'), 'utf8');

/** Funktionskörper wie `pg_proc.prosrc`. */
function prosrc(text: string): string {
  const block = functionBlock(text, FN).join('\n');
  return block.slice(block.indexOf('AS $$') + 'AS $$'.length, block.lastIndexOf('$$;'));
}
const md5 = (text: string): string => createHash('md5').update(text).digest('hex');
const trigger = (text: string): string =>
  text.slice(text.indexOf('CREATE TRIGGER matches_advance_knockout'), text.indexOf('EXECUTE FUNCTION public.matches_advance_knockout();'));

describe('20261225_001: Diff-Wächter', () => {
  it('ersetzt genau eine Funktion und den Auslöser; die Trigger-Funktion bleibt', () => {
    const defined = [...migration.matchAll(/^CREATE OR REPLACE FUNCTION ([a-z_.]+)\(/gm)].map((m) => m[1]);
    expect(defined).toEqual([FN]);
    expect([...migration.matchAll(/^CREATE TRIGGER ([a-z_]+)/gm)].map((m) => m[1])).toEqual(['matches_advance_knockout']);
    expect(latestBefore(MIGRATION_NAME, FN)).toBe(BASE_NAME);
  });

  it('Vorgängertext plus Hinzufügungen; nur der Kommentar am alten ELSE-Zweig ändert sich', () => {
    const diff = lineDiff(functionBlock(readMigration(BASE_NAME), FN), functionBlock(migration, FN));
    expect(diff.removed).toEqual(['RETURN 0;   -- laufend, unterbrochen, wieder geoeffnet: Besetzung bleibt bis zum erneuten Ende']);
    expect(diff.added.length).toBeGreaterThan(0);
  });

  it('Auslöser: die bisherigen Bedingungen bleiben wörtlich, dazu finished -> running/paused', () => {
    const diff = lineDiff(trigger(readMigration(BASE_NAME)).split('\n'), trigger(migration).split('\n'));
    expect(diff.removed).toEqual(["AND NEW.match_status = 'scheduled' AND NEW.forfeit_absent IS NULL)))"]);
    expect(diff.added).toEqual([
      "AND NEW.match_status = 'scheduled' AND NEW.forfeit_absent IS NULL)",
      '-- 20261225_001: ein beendetes Spiel laeuft wieder ("Spiel fortsetzen", "Wieder oeffnen")',
      "OR (OLD.match_status = 'finished' AND NEW.match_status IN ('running', 'paused'))))",
    ]);
  });

  it('Fail-fast nennt die Prüfsummen der alten und der neuen Fassung, Rückweg ebenso', () => {
    const both = `'${md5(prosrc(readMigration(BASE_NAME)))}', '${md5(prosrc(migration))}'`;
    expect(migration).toContain(both);
    expect(rollback).toContain(both);
  });

  it('Rückweg enthält Funktion und Auslöser wörtlich aus 20261130_001', () => {
    expect(rollback).toContain(functionBlock(readMigration(BASE_NAME), FN).join('\n'));
    expect(rollback).toContain(trigger(readMigration(BASE_NAME)));
  });

  it('keine Tabelle, Spalte, Policy, keine Rechte, keine Daten außerhalb der Funktion', () => {
    const code = migration.replace(functionBlock(migration, FN).join('\n'), '').split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
    expect(code).not.toMatch(/\b(CREATE|ALTER|DROP)\s+(TABLE|POLICY|INDEX|VIEW|TYPE|SCHEMA)\b/i);
    expect(code).not.toMatch(/^\s*(GRANT|REVOKE|INSERT|UPDATE|DELETE|TRUNCATE)\b/im);
  });

  it('die Assertion steht in der SQL-Datei, in PRIVILEGE_ASSERTION_NAMES und in pending_assertions_for', () => {
    const mapping = drift.match(new RegExp(`    ${MIGRATION_NAME.replace('.', '\\.')}\\)\\n(?:\\s+#[^\\n]*\\n)*\\s+echo "([^"]+)"`));
    expect(mapping?.[1]).toBe(ASSERTION);
    expect(assertions).toContain(`SELECT '${ASSERTION}',`);
    expect(drift).toContain(`  "${ASSERTION}"`);
  });

  it('keine PENDING-LIVE-Zeile: 20261225_001 ist vor dem Merge eingespielt – sonst ließe der Drift-Check die Assertion aus', () => {
    const lines = pending.split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean);
    expect(lines.filter((l) => l.startsWith(`${MIGRATION_NAME} `))).toHaveLength(0);
  });
});
