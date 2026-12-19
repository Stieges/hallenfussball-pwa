/**
 * B2 (hf-xos.2) „Sieger rückt nach dem Spielende am Server weiter“: Wächter für die Migration 20261130_001. Den Szenario-Beweis
 * gegen echtes Postgres führt scripts/ko-weiterrueck-check.sh (@TM-017, @TM-051, @TM-052, @TM-061, @TM-062, @TM-070, @TM-027,
 * @TM-155 bis @TM-160, @EK-015, @EK-017, @EK-051, Bestands-Nullbeweis, Gegenprobe). Dieser Test hält fest:
 *  - die Migration und ihr Rückweg sind genau die vom Product Owner am 30.11.2026 zum Bauen freigegebenen Dateien (Prüfsumme):
 *    jede stille Änderung am SQL fällt hier auf und braucht eine neue Freigabe,
 *  - der Rückweg nennt jedes Objekt, das die Migration anlegt,
 *  - die zwei Hilfen in match_engine sind aus den Zählungen der Engine-Assertionen ausgenommen (52/51/52), die neue Assertion
 *    steht in SQL-Datei, Namensliste und Zuordnung des Drift-Checks,
 *  - PENDING-LIVE nennt die Migration nicht mehr: sie ist am 03.12.2026 eingespielt (sonst ließe der Drift-Check die Assertion aus).
 * Nichts wird hier eingespielt.
 */
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(__dirname, '../../..');
const MIGRATION_NAME = '20261130_001_ko_weiterrueck_server.sql';
const ROLLBACK_NAME = '20261130_001_ko_weiterrueck_server_rollback.sql';
const MIGRATION_PATH = resolve(ROOT, 'supabase/migrations', MIGRATION_NAME);
const ROLLBACK_PATH = resolve(ROOT, 'supabase/rollbacks', ROLLBACK_NAME);

/** Freigabe des Product Owners 30.11.2026 (zum Bauen, nicht zum Einspielen). */
const MIGRATION_SHA256 = '12c74804836b8a583f133ee73824349e8d6bd63d55bd6440846e61882fff4dc5';
const ROLLBACK_SHA256 = 'e0b2917e587c219aafcf3a83db5e08750b0efe45b5960afea8e1b29ba90539fd';
const ASSERTION = 'ko-weiterrueck-functions-no-client-execute';

const sha256 = (path: string): string => createHash('sha256').update(readFileSync(path)).digest('hex');
const text = (relative: string): string => readFileSync(resolve(ROOT, relative), 'utf8');

describe('B2 Migration 20261130_001: freigegebene Fassung', () => {
  it('Migration und Rückweg-Datei gibt es', () => {
    expect(existsSync(MIGRATION_PATH)).toBe(true);
    expect(existsSync(ROLLBACK_PATH)).toBe(true);
  });

  it('die Migration ist byte-gleich zur freigegebenen Fassung (Prüfsumme); eine Änderung braucht eine neue Freigabe', () => {
    expect(sha256(MIGRATION_PATH)).toBe(MIGRATION_SHA256);
  });

  it('der Rückweg ist byte-gleich zur freigegebenen Fassung (Prüfsumme)', () => {
    expect(sha256(ROLLBACK_PATH)).toBe(ROLLBACK_SHA256);
  });

  it('der Rückweg entfernt jeden Ausloeser und jede Funktion, die die Migration anlegt', () => {
    const migration = text(`supabase/migrations/${MIGRATION_NAME}`).split('\n').map((line) => line.replace(/--.*$/, '')).join('\n');
    const rollback = text(`supabase/rollbacks/${ROLLBACK_NAME}`).split('\n').map((line) => line.replace(/--.*$/, '')).join('\n');
    const functions = [...migration.matchAll(/^CREATE OR REPLACE FUNCTION ([a-z0-9_]+\.[a-z0-9_]+)\(/gm)].map((m) => m[1]);
    const triggers = [...migration.matchAll(/^CREATE TRIGGER ([a-z0-9_]+)/gm)].map((m) => m[1]);
    expect(functions.sort()).toEqual(['match_engine.advance_knockout', 'match_engine.knockout_winner_side', 'public.matches_advance_knockout']);
    expect(triggers).toEqual(['matches_advance_knockout']);
    for (const name of [...functions, ...triggers]) {
      expect(rollback, name).toContain(name);
    }
    expect(rollback).not.toMatch(/\bDROP\s+(TABLE|COLUMN)\b/i);
  });

  it('Bestandsschutz: die Migration enthält keine Anweisung, die eine Bestandszeile ändert (kein UPDATE, DELETE, INSERT, ALTER TABLE)', () => {
    const migration = text(`supabase/migrations/${MIGRATION_NAME}`).split('\n').map((line) => line.replace(/--.*$/, '')).join('\n');
    expect(migration).not.toMatch(/^\s*(UPDATE|DELETE|INSERT|ALTER\s+TABLE|TRUNCATE)\b/im);
  });
});

describe('B2 Rechte-Assertionen, Drift-Check und PENDING-LIVE', () => {
  it('die vier Engine-Assertionen nehmen die zwei neuen Hilfen aus (Zählung bleibt bei 52/51/52)', () => {
    const assertions = text('scripts/db_privilege_assertions.sql');
    const exclusion = "AND p.proname NOT IN ('knockout_winner_side', 'advance_knockout')";
    expect(assertions.split(exclusion).length - 1).toBe(4);
  });

  it('die neue Assertion steht in der SQL-Datei, in der Namensliste und in der Zuordnung des Drift-Checks', () => {
    expect(text('scripts/db_privilege_assertions.sql')).toContain(`SELECT '${ASSERTION}'`);
    const drift = text('scripts/db-drift-check.sh');
    expect(drift).toContain(`  "${ASSERTION}"`);
    expect(drift).toContain(`    ${MIGRATION_NAME})\n      echo "${ASSERTION}"`);
  });

  it('keine PENDING-LIVE-Zeile: 20261130_001 ist live (eingespielt 03.12.2026) – sonst ließe der Drift-Check die Assertion aus', () => {
    const lines = text('supabase/migrations/PENDING-LIVE.txt').split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean);
    expect(lines.filter((l) => l.startsWith(`${MIGRATION_NAME} `))).toHaveLength(0);
  });

  it('der Workflow ko-weiterrueck.yml läuft bei Migrationen, dem Skript, den Spiel-Engine-Pfaden und der Gleichlauf-Fixture', () => {
    const workflow = text('.github/workflows/ko-weiterrueck.yml');
    for (const path of ['supabase/migrations/**', 'scripts/ko-weiterrueck-check.sh', 'scripts/lib/ko-weiterrueck-harness.sql', 'src/core/match/**', 'src/core/generators/__fixtures__/knockout-winner.json']) {
      expect(workflow, path).toContain(`'${path}'`);
    }
  });
});
