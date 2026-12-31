/**
 * 20261231_001 „entfallenes Tor nicht öffentlich“ (@EK-011, @EK-039, @ZM-099; hf-9ld9 Teil 2). Diff-Wächter der Migration.
 * Den Szenario-Beweis gegen echtes Postgres führt scripts/public-payload-check.sh (Abschnitt K, Gegenproben G22 bis G26);
 * dieser Wächter hält fest: public_view.match_events = Fassung 20261212_001 plus nur hinzugefügte Zeilen, Prüfsummen im
 * Fail-fast, Rückweg = der alte Funktionstext wörtlich, Zuordnung im Drift-Check.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { functionBlock, lineDiff, readMigration } from './migrationFunctionDiff';

const ROOT = resolve(__dirname, '../../..');
const NAME = '20261231_001_korrektur_entfallenes_tor.sql';
const VIEW = 'public_view.match_events';
const migration = readMigration(NAME);
const base = readMigration('20261212_001_golden_goal_fortsetzen.sql');
const rollback = readFileSync(resolve(ROOT, 'supabase/rollbacks/20261231_001_korrektur_entfallenes_tor_rollback.sql'), 'utf8');
const drift = readFileSync(resolve(ROOT, 'scripts/db-drift-check.sh'), 'utf8');

/** md5 wie über `pg_proc.prosrc`: der Text zwischen „AS $$“ und dem schließenden „$$;“. */
function md5Of(text: string): string {
  const block = functionBlock(text, VIEW).join('\n');
  return createHash('md5').update(block.slice(block.indexOf('AS $$') + 'AS $$'.length, block.lastIndexOf('$$;'))).digest('hex');
}

describe('20261231_001: Diff-Wächter', () => {
  it('match_events = Fassung 20261212_001 plus nur hinzugefügte Zeilen (nichts entfernt)', () => {
    const diff = lineDiff(functionBlock(base, VIEW), functionBlock(migration, VIEW));
    expect(diff.removed).toEqual([]);
    expect(diff.added.join('\n')).toContain("c.payload -> 'removedGoals'");
  });

  it('die Prüfsummen im Fail-fast sind die der alten und der neuen Fassung', () => {
    for (const sql of [migration, rollback]) {
      expect(sql).toContain(md5Of(base));
      expect(sql).toContain(md5Of(migration));
    }
  });

  it('der Rückweg stellt den Funktionstext der Fassung 20261212_001 wörtlich wieder her', () => {
    expect(functionBlock(rollback, VIEW)).toEqual(functionBlock(base, VIEW));
  });

  it('ersetzt nur diese eine Funktion', () => {
    expect(migration.match(/CREATE (OR REPLACE )?FUNCTION/g)).toHaveLength(1);
    expect(migration).not.toMatch(/\b(ALTER TABLE|DROP|GRANT|CREATE POLICY|CREATE TRIGGER|UPDATE public\.|DELETE FROM)\b/);
  });

  it('der Drift-Check ordnet die Datei dem Sicherheitskern zu', () => {
    expect(drift).toContain(`    ${NAME})\n      echo "public-read-core-unchanged"`);
  });
});
