/**
 * 20261210_001 „Fortsetzen: Frist 30 Sekunden und Abpfiff von Hand“ (Fortsetzen PR-5; @SL-147, @SL-146, @SL-074, @AP-015). Diff-Wächter der Migration.
 * Den Szenario-Beweis gegen echtes Postgres führen scripts/match-engine-parity.sh (Fixtures 62*, 64*, 65*, 69n) und scripts/append-match-events-check.sh
 * (Schreibweg, Rechte, Ankunftsfenster); dieser Wächter hält fest:
 *  - match_engine.apply_effect = Fassung 20261110_009 (die jüngste; keine spätere Datei definiert sie neu), geändert nur an drei Stellen
 *    (30000 statt 120000, kein „Ende durch Ablauf“-Vergleich, kein ALREADY_CONTINUED) plus Kommentarzeilen,
 *  - Fail-fast: genau die zwei Funktionstext-Prüfsummen (009 und diese Fassung),
 *  - Rückweg = Funktionstext aus 20261110_009 wörtlich, mit Prüfsummen-Wächter auf diese Fassung,
 *  - die Konstante der Rechenfunktion in TS (CONTINUE_WINDOW_MS) = die der Datenbank, das Ankunftsfenster in append_match_events bleibt (CONTINUE_ARRIVAL_WINDOW_MS),
 *  - keine Tabelle/Policy/Rechteänderung, Drift-Check-Zuordnung, PENDING-LIVE ohne Zeile (live seit 10.12.2026).
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { CONTINUE_ARRIVAL_WINDOW_MS, CONTINUE_WINDOW_MS } from '../../core/match/handlers/reopen';
import { functionBlock, latestBefore, lineDiff, readMigration } from './migrationFunctionDiff';

const ROOT = resolve(__dirname, '../../..');
const MIGRATION_NAME = '20261210_001_fortsetzen_frist_handabpfiff.sql';
const BASE = '20261110_009_spiel_beenden.sql';
const FN = 'match_engine.apply_effect';
const ASSERTION = 'fortsetzen-frist-handabpfiff-engine';
const MD5_009 = '25372f7e05d33ba0cf0a8bef4e05e330';
const MD5_NEU = '113039b045921971854a449998d354ad';
const migration = readMigration(MIGRATION_NAME);
const rollback = readFileSync(resolve(ROOT, 'supabase/rollbacks/20261210_001_fortsetzen_frist_handabpfiff_rollback.sql'), 'utf8');
const drift = readFileSync(resolve(ROOT, 'scripts/db-drift-check.sh'), 'utf8');
const assertions = readFileSync(resolve(ROOT, 'scripts/db_privilege_assertions.sql'), 'utf8');
const pending = readFileSync(resolve(ROOT, 'supabase/migrations/PENDING-LIVE.txt'), 'utf8');

/** Funktionskörper wie `pg_proc.prosrc`: der Text zwischen „AS $$“ und dem schließenden „$$;“. */
function prosrc(text: string): string {
  const block = functionBlock(text, FN).join('\n');
  return block.slice(block.indexOf('AS $$') + 'AS $$'.length, block.lastIndexOf('$$;'));
}
const md5 = (text: string): string => createHash('md5').update(text).digest('hex');

describe('20261210_001: Diff-Wächter', () => {
  it('apply_effect baut auf 20261110_009 auf (die jüngste Fassung) – keine spätere Datei definiert sie neu', () => {
    expect(latestBefore(MIGRATION_NAME, FN)).toBe(BASE);
    // 20261212_001 (Golden Goal fortsetzen, @SL-279) fasst apply_effect bewusst neu: Fassung 20261210_001 plus nur hinzugefügte Zeilen (goldenGoalFortsetzenTwins.test.ts).
    // 20261223_001 (Korrektur-Paket, @SL-075) ebenso: jüngste Fassung davor plus Zusätze (korrekturStrafstossMigration.test.ts).
    const spaeter = readdirSync(resolve(ROOT, 'supabase/migrations')).filter(
      (n) =>
        n.endsWith('.sql') && n > BASE && n !== MIGRATION_NAME && n !== '20261212_001_golden_goal_fortsetzen.sql' && n !== '20261223_001_korrektur_strafstoss.sql',
    );
    for (const name of spaeter) {
      expect(readMigration(name), name).not.toContain(`CREATE OR REPLACE FUNCTION ${FN}(`);
    }
  });

  it('nur die drei Änderungen: Frist 30000, kein Vergleich mit dem Ende des Abschnitts, kein „einmal“ (Rest sind Kommentare)', () => {
    const diff = lineDiff(functionBlock(readMigration(BASE), FN), functionBlock(migration, FN));
    const entfernt = diff.removed.filter((l) => !l.startsWith('--'));
    const hinzu = diff.added.filter((l) => !l.startsWith('--'));
    expect(entfernt).toEqual([
      'c_continue_window_ms constant bigint := 120000;',
      "OR jsonb_typeof(p_state -> 'rules') IS DISTINCT FROM 'object'",
      "OR match_engine.num(p_state -> 'clock' -> 'elapsedMs')",
      "< match_engine.num(p_state -> 'sectionStartMs')",
      "+ 1000 * match_engine.num(p_state -> 'rules' -> (CASE WHEN p_state ->> 'phase' = 'overtime'",
      "THEN 'overtimeSeconds' ELSE 'sectionSeconds' END)) THEN",
      "IF (SELECT count(*) FROM jsonb_each(coalesce(p_state -> 'accepted', '{}'::jsonb)) AS a(k, v)",
      "WHERE a.v ->> 'type' = 'REOPEN') > coalesce(match_engine.num(v_undo -> 'reopensBeforeStart'), 0) THEN",
      `RETURN match_engine.reject('FORBIDDEN_ACTOR', '{"reason": "ALREADY_CONTINUED"}'::jsonb);`,
      'END IF;',
    ]);
    expect(hinzu).toEqual([
      'c_continue_window_ms constant bigint := 30000;',
      "OR jsonb_typeof(p_state -> 'rules') IS DISTINCT FROM 'object' THEN",
    ]);
  });

  it('Basisdatei 20261110_009 unverändert (Prüfsumme des Funktionstexts)', () => {
    expect(md5(prosrc(readMigration(BASE)))).toBe(MD5_009);
  });

  it('die Prüfsummen im Fail-fast sind die der zwei Fassungen (md5 des Funktionskörpers)', () => {
    expect(md5(prosrc(migration))).toBe(MD5_NEU);
    expect(migration).toContain(`md5(v_apply) NOT IN ('${MD5_009}', '${MD5_NEU}')`);
  });

  it('die Frist in der Rechenfunktion = CONTINUE_WINDOW_MS (30 s); das Ankunftsfenster in append_match_events bleibt bei 120 s (Frage 3 Weg a)', () => {
    expect(prosrc(migration)).toContain(`c_continue_window_ms constant bigint := ${CONTINUE_WINDOW_MS};`);
    expect(CONTINUE_WINDOW_MS).toBe(30_000);
    const append = functionBlock(readMigration('20261204_001_fortsetzen_nach_folgespiel.sql'), 'public.append_match_events').join('\n');
    expect(append).toContain(`c_continue_window_ms constant bigint := ${CONTINUE_ARRIVAL_WINDOW_MS};`);
    expect(migration).not.toContain('append_match_events(');
  });

  it('NOT_ENDED_BY_CLOCK bleibt für „kein Abpfiff-Ende“; ALREADY_CONTINUED und der Vergleich mit dem Ende des Abschnitts sind weg', () => {
    const body = prosrc(migration);
    expect(body).toContain('"reason": "NOT_ENDED_BY_CLOCK"');
    expect(body).toContain('"reason": "CONTINUE_WINDOW_EXPIRED"');
    expect(body).not.toContain('"reason": "ALREADY_CONTINUED"');
    expect(body).not.toContain("'sectionSeconds'");
  });

  it('Rückweg = apply_effect aus 20261110_009 wörtlich, mit Prüfsummen-Wächter auf diese Fassung', () => {
    const base = functionBlock(readMigration(BASE), FN).join('\n');
    expect(rollback).toContain(base);
    expect(md5(prosrc(rollback))).toBe(MD5_009);
    expect(rollback).toContain(`<> '${MD5_NEU}'`);
  });

  it('keine Tabelle, Spalte, Policy, kein Trigger; Rechte wie in 20261110_009 (nur Wiederherstellung auf apply_effect)', () => {
    expect(migration).not.toMatch(/\b(CREATE|ALTER|DROP)\s+(TABLE|POLICY|TRIGGER|INDEX|VIEW)\b/i);
    expect(migration.match(/CREATE OR REPLACE FUNCTION/g)).toHaveLength(1);
    expect(migration).toContain('REVOKE ALL ON FUNCTION match_engine.apply_effect(jsonb, jsonb, jsonb) FROM PUBLIC;');
    expect(migration).toContain('GRANT EXECUTE ON FUNCTION match_engine.apply_effect(jsonb, jsonb, jsonb) TO authenticated, anon, service_role;');
  });
});

describe('20261210_001: Drift-Check (Rechte-Assertion, PENDING-LIVE)', () => {
  it('die Assertion steht in der SQL-Datei, in PRIVILEGE_ASSERTION_NAMES und in pending_assertions_for', () => {
    const mapping = drift.match(new RegExp(`    ${MIGRATION_NAME.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\)\\n(?:\\s+#[^\\n]*\\n)*\\s+echo "([^"]+)"`));
    expect(mapping?.[1]).toBe(ASSERTION);
    expect(assertions).toContain(`SELECT '${ASSERTION}',`);
    expect(drift).toContain(`  "${ASSERTION}"`);
  });

  it('die Assertion prüft Kennzeichen, 30000, kein ALREADY_CONTINUED, reine Rechenfunktion und die Rechte wie 20261110_009', () => {
    const start = assertions.indexOf(`SELECT '${ASSERTION}',`);
    const block = assertions.slice(start);
    expect(block).toContain("position('20261210_001' IN p.prosrc) > 0");
    expect(block).toContain("position('c_continue_window_ms constant bigint := 30000;' IN p.prosrc) > 0");
    expect(block).toContain("position('\"reason\": \"ALREADY_CONTINUED\"' IN p.prosrc) = 0");
    expect(block).toContain('NOT p.prosecdef');
    expect(block).toContain("has_function_privilege('authenticated', p.oid, 'EXECUTE')");
    expect(block).toContain("has_function_privilege('anon', p.oid, 'EXECUTE')");
  });

  it('keine PENDING-LIVE-Zeile: 20261210_001 ist live (eingespielt 10.12.2026) – sonst ließe der Drift-Check die Assertion aus', () => {
    const lines = pending.split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean);
    expect(lines.filter((l) => l.startsWith(`${MIGRATION_NAME} `))).toHaveLength(0);
  });
});
