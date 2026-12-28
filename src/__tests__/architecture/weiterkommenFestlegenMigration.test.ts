/**
 * 20261229_001 „Weiterkommen festlegen“ nach beidseitigem Nichtantritt (hf-pt8f; @TM-062, @TM-081, @TM-083, @ET-004,
 * @ET-006, @LZ-015, @LZ-103). Diff-Wächter. Den Verhaltensbeweis gegen echtes Postgres führt
 * scripts/weiterkommen-festlegen-check.sh; dieser Wächter hält fest:
 *  - genau sechs Funktionen; jede ersetzte hat die jüngste Fassung davor als Vorgänger,
 *  - entfernt sind nur die eine Zeile in `match_winner` und die zwei in `finish_open_items`, sonst nur Hinzufügungen,
 *  - alte und neue Prüfsumme in Migration und Rückweg, Rückweg = Vorgänger und Auslöser (20261225_001) wörtlich,
 *  - die Migration ändert keine Datenzeile; Drift-Zuordnung und Rechte-Assertions.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { functionBlock, latestBefore, lineDiff, readMigration } from './migrationFunctionDiff';

const ROOT = resolve(__dirname, '../../..');
const MIGRATION_NAME = '20261229_001_weiterkommen_festlegen.sql';
const TRIGGER_BASE = '20261225_001_ko_fortsetzen_zurueckdrehen.sql';
const ASSERTIONS = ['weiterkommen-festlegen-rpc', 'weiterkommen-festlegen-schutz'];
const NEW_FN = 'public.set_advancement';
const REPLACED = [
  { fn: 'public.matches_guard_ga4_columns', base: '20261110_006_group_completion.sql', removed: [] as string[] },
  {
    fn: 'match_engine.match_winner',
    base: '20261113_003_tournament_lifecycle.sql',
    removed: ['WHEN p_match.forfeit_absent IS NOT NULL THEN NULL'],
  },
  {
    fn: 'match_engine.finish_open_items',
    base: '20261118_004_abschluss_nachzug.sql',
    removed: [
      "OR (m.match_status = 'finished' AND coalesce(m.is_final, false) AND m.forfeit_absent IS NULL",
      'AND match_engine.match_winner(m) IS NULL))',
    ],
  },
  { fn: 'match_engine.final_standings_consistent', base: '20261113_003_tournament_lifecycle.sql', removed: [] },
  { fn: 'public_view.public_payload', base: '20261119_001_gatherings.sql', removed: [] },
];

const read = (path: string): string => readFileSync(resolve(ROOT, path), 'utf8');
const migration = readMigration(MIGRATION_NAME);
const rollback = read(`supabase/rollbacks/${MIGRATION_NAME.replace('.sql', '_rollback.sql')}`);
const drift = read('scripts/db-drift-check.sh');
const assertions = read('scripts/db_privilege_assertions.sql');

/** Funktionskörper wie `pg_proc.prosrc`. */
function prosrc(text: string, fn: string): string {
  const block = functionBlock(text, fn).join('\n');
  return block.slice(block.indexOf('AS $$') + 'AS $$'.length, block.lastIndexOf('$$;'));
}
const md5 = (text: string): string => createHash('md5').update(text).digest('hex');
const trigger = (text: string): string =>
  text.slice(text.indexOf('CREATE TRIGGER matches_advance_knockout'), text.indexOf('EXECUTE FUNCTION public.matches_advance_knockout();'));
/** SQL ohne Funktionsblöcke und Kommentarzeilen. */
function topLevel(text: string): string {
  let rest = text;
  for (const fn of [...REPLACED.map((r) => r.fn), NEW_FN]) {
    const block = functionBlock(rest, fn).join('\n');
    if (block !== '') {
      rest = rest.replace(block, '');
    }
  }
  return rest.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n');
}

describe('20261229_001: Diff-Wächter', () => {
  it('genau sechs Funktionen: fünf ersetzte und set_advancement', () => {
    const defined = [...migration.matchAll(/^CREATE OR REPLACE FUNCTION ([a-z_0-9.]+)\(/gm)].map((m) => m[1]);
    expect(defined.sort()).toEqual([...REPLACED.map((r) => r.fn), NEW_FN].sort());
    expect(latestBefore(MIGRATION_NAME, NEW_FN)).toBe('');
  });

  it.each(REPLACED)('$fn: Vorgänger ist die jüngste Fassung davor, entfernt nur die benannten Zeilen', ({ fn, base, removed }) => {
    expect(latestBefore(MIGRATION_NAME, fn)).toBe(base);
    const diff = lineDiff(functionBlock(readMigration(base), fn), functionBlock(migration, fn));
    expect(diff.removed).toEqual(removed);
    expect(diff.added.length).toBeGreaterThan(0);
  });

  it.each(REPLACED)('$fn: alte und neue Prüfsumme in Migration und Rückweg, Rückweg mit Vorgängertext', ({ fn, base }) => {
    const pair = `'${md5(prosrc(readMigration(base), fn))}', '${md5(prosrc(migration, fn))}'`;
    expect(migration).toContain(pair);
    expect(rollback).toContain(pair);
    expect(rollback).toContain(functionBlock(readMigration(base), fn).join('\n'));
  });

  it('Auslöser: nur advance_team_id kommt hinzu; Rückweg trägt den Auslöser aus 20261225_001 wörtlich', () => {
    const before = trigger(readMigration(TRIGGER_BASE));
    const without = trigger(migration).replace(', NEW.advance_team_id)', ')').replace(', OLD.advance_team_id))', '))');
    expect(without).toBe(before);
    expect(trigger(migration)).not.toBe(before);
    expect(rollback).toContain(before);
  });

  it('Rückweg entfernt Werkzeug und beide Spalten', () => {
    expect(rollback).toContain('DROP FUNCTION IF EXISTS public.set_advancement(uuid, uuid, text, uuid, boolean, boolean);');
    expect(rollback).toContain('DROP COLUMN IF EXISTS advance_team_id;');
    expect(rollback).toContain('DROP COLUMN IF EXISTS advance_shared;');
  });

  it('die Migration ändert keine Datenzeile', () => {
    expect(topLevel(migration)).not.toMatch(/^\s*(INSERT|UPDATE|DELETE|TRUNCATE)\b/im);
  });
});

describe('20261229_001: Drift-Check und Rechte-Prüfung', () => {
  it('die Zuordnung nennt beide neuen Assertions und public-read-core-unchanged', () => {
    const mapping = drift.match(new RegExp(`    ${MIGRATION_NAME.replace('.', '\\.')}\\)\\n(?:\\s+#[^\\n]*\\n)*\\s+echo "([^"]+)"`));
    expect(mapping?.[1].split(' ').sort()).toEqual([...ASSERTIONS, 'public-read-core-unchanged'].sort());
  });

  it.each(ASSERTIONS)('%s steht in der SQL-Datei und in PRIVILEGE_ASSERTION_NAMES', (name) => {
    expect(assertions).toContain(`SELECT '${name}',`);
    expect(drift).toContain(`  "${name}"`);
  });
});
