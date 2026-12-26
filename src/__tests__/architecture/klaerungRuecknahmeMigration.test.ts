/**
 * 20261227_001 „Zurückgenommenes zählt nach der Übernahme nicht, altes Spielende blockiert nicht“ (hf-gi8h; @FU-147 bis
 * @FU-151). Diff-Wächter. Den Verhaltensbeweis gegen echtes Postgres führt scripts/klaerung-ruecknahme-check.sh; dieser
 * Wächter hält fest:
 *  - genau zwei Funktionen, je jüngste Fassung davor (20261117_005) plus Hinzufügungen; geänderte Zeilen sind benannt,
 *  - Rückweg = beide Funktionen wörtlich aus dem Vorgänger, Fail-fast mit alten und neuen Prüfsummen,
 *  - keine Tabelle, Spalte, Policy, kein Trigger, keine Rechte- oder Datenänderung,
 *  - die Liste der von selbst einsortierten Eintragsarten bleibt gleich `REVIEW_COPY_TYPES`,
 *  - PENDING-LIVE, Drift-Zuordnung und Rechte-Assertion.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { REVIEW_COPY_TYPES } from '../../core/match/handlers/reviewCopy';
import { functionBlock, latestBefore, lineDiff, readMigration } from './migrationFunctionDiff';

const ROOT = resolve(__dirname, '../../..');
const MIGRATION_NAME = '20261227_001_klaerung_ruecknahme_ende.sql';
const BASE = '20261117_005_klaerungsliste.sql';
const ASSERTION = 'klaerung-ruecknahme-ende';

/** Funktion → die Zeilen des Vorgängers, die nicht wörtlich bleiben. */
const FUNCTIONS: ReadonlyArray<{ fn: string; changed: readonly string[] }> = [
  {
    fn: 'match_engine.review_store',
    changed: [
      "(p_event ->> 'id')::uuid, p_match.id, p_event ->> 'type', (p_event ->> 'teamId')::uuid, NULL,",
      "VALUES ((p_event ->> 'id')::uuid, p_match.tournament_id, p_uid, p_device_id, nullif(p_event -> 'baseState', 'null'::jsonb));",
      "VALUES ((p_event ->> 'id')::uuid, p_match.tournament_id, p_match.id, p_match.field, 'review', p_reason, p_uid, p_device_id,",
    ],
  },
  {
    fn: 'match_engine.review_route',
    changed: [
      'IF NOT (v_type = ANY (c_record_types)) THEN',
      'IF EXISTS (SELECT 1 FROM public.match_events e',
    ],
  },
];

const migration = readMigration(MIGRATION_NAME);
const rollback = readFileSync(resolve(ROOT, `supabase/rollbacks/${MIGRATION_NAME.replace('.sql', '_rollback.sql')}`), 'utf8');
const drift = readFileSync(resolve(ROOT, 'scripts/db-drift-check.sh'), 'utf8');
const assertions = readFileSync(resolve(ROOT, 'scripts/db_privilege_assertions.sql'), 'utf8');

/** Funktionskörper wie `pg_proc.prosrc`. */
function prosrc(text: string, fn: string): string {
  const block = functionBlock(text, fn).join('\n');
  return block.slice(block.indexOf('AS $$') + 'AS $$'.length, block.lastIndexOf('$$;'));
}
const md5 = (text: string): string => createHash('md5').update(text).digest('hex');
const code = migration.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n');

describe('20261227_001: Diff-Wächter je Funktion', () => {
  it('die Migration ersetzt genau diese zwei Funktionen', () => {
    const defined = [...migration.matchAll(/^CREATE OR REPLACE FUNCTION ([a-z_.]+)\(/gm)].map((m) => m[1]);
    expect(defined).toEqual(FUNCTIONS.map((f) => f.fn));
  });

  describe.each(FUNCTIONS)('$fn', ({ fn, changed }) => {
    it('Vorgänger ist die jüngste Fassung davor', () => {
      expect(latestBefore(MIGRATION_NAME, fn)).toBe(BASE);
    });

    it('Vorgängertext plus Hinzufügungen; nur die benannten Zeilen ändern sich', () => {
      const diff = lineDiff(functionBlock(readMigration(BASE), fn), functionBlock(migration, fn));
      expect(diff.removed).toEqual(changed);
      expect(diff.added.length).toBeGreaterThan(0);
    });

    it('Signatur, Sprache und search_path wie vorher', () => {
      const head = (text: string) => functionBlock(text, fn).slice(0, functionBlock(text, fn).indexOf('AS $$'));
      expect(head(migration)).toEqual(head(readMigration(BASE)));
    });

    it('Fail-fast nennt die Prüfsummen der alten und der neuen Fassung', () => {
      expect(migration).toContain(`'${md5(prosrc(readMigration(BASE), fn))}', '${md5(prosrc(migration, fn))}'`);
      expect(rollback).toContain(`'${md5(prosrc(readMigration(BASE), fn))}', '${md5(prosrc(migration, fn))}'`);
    });

    it('Rückweg enthält den Vorgängertext wörtlich', () => {
      expect(rollback).toContain(functionBlock(readMigration(BASE), fn).join('\n'));
    });
  });

  it('nur Funktionen: keine Tabelle, Spalte, Policy, kein Trigger, keine Rechte, keine Daten außerhalb der Funktionen', () => {
    expect(code).not.toMatch(/\b(CREATE|ALTER|DROP)\s+(TABLE|POLICY|TRIGGER|INDEX|VIEW|TYPE|SCHEMA)\b/i);
    expect(code).not.toMatch(/^\s*(GRANT|REVOKE)\b/im);
    const outside = FUNCTIONS.reduce((text, { fn }) => text.replace(functionBlock(text, fn).join('\n'), ''), migration);
    expect(outside).not.toMatch(/^\s*(INSERT|UPDATE|DELETE|TRUNCATE)\b/im);
  });

  it('von selbst einsortierte Eintragsarten = REVIEW_COPY_TYPES', () => {
    const list = functionBlock(migration, 'match_engine.review_route').join('\n').match(/c_record_types constant text\[\] := ARRAY\[([^\]]+)\]/)?.[1] ?? '';
    expect([...list.matchAll(/'([A-Z_]+)'/g)].map((m) => m[1]).sort()).toEqual([...REVIEW_COPY_TYPES].sort());
  });
});

describe('20261227_001: Drift-Check', () => {
  it('die Assertion steht in der SQL-Datei, in PRIVILEGE_ASSERTION_NAMES und in pending_assertions_for', () => {
    const mapping = drift.match(new RegExp(`    ${MIGRATION_NAME.replace('.', '\\.')}\\)\\n(?:\\s+#[^\\n]*\\n)*\\s+echo "([^"]+)"`));
    expect(mapping?.[1]).toBe(ASSERTION);
    expect(assertions).toContain(`SELECT '${ASSERTION}',`);
    expect(drift).toContain(`  "${ASSERTION}"`);
  });
});
