/**
 * 20261204_001 „Fortsetzen nach dem Folgespiel“ (Befund C-REOPEN-NACH-FOLGESPIEL, @ZM-180 Z. 3, @SL-146 Z. 2, @SL-258, @SL-263):
 * Diff-Wächter der Migration (ersetzte Fassung vom 06.12.2026, Regel D: nur ein SPÄTER angepfiffenes Spiel sperrt; nicht eingespielt). Den Szenario-Beweis gegen echtes Postgres führt scripts/fortsetzen-spaet-check.sh
 * (Wegwerf-Container, Fälle Z3-L, Z3-H2, A8, G7 bis G24, Regel-D-Fälle, Gegenprobe M7 bis M17); dieser Wächter hält fest:
 *  - append_match_events = Fassung 20261118_009 + NUR hinzugefügte Zeilen (44), Basisdatei unverändert (SHA-256),
 *  - Fail-fast: genau die drei Funktionstext-Prüfsummen (md5 des Funktionskörpers: 20261118_009, die ersetzte erste Fassung dieser Datei, diese Fassung),
 *  - die Weiche zur Klärungsliste steht NACH der Rechenfunktion und nach der Weiche von 009; die Abfrage nach dem Folgespiel
 *    gilt nur für ein Fortsetzen ohne „Wertung zurücknehmen“, zählt ausgefallene Spiele nicht und misst am Feld des Spiels,
 *  - Rückweg = Funktionstext aus 20261118_009 wörtlich, mit Prüfsummen-Wächter auf diese Fassung,
 *  - Rechte-Assertion, Drift-Check-Zuordnung, PENDING-LIVE bis zum Einspielen.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { functionBlock, latestBefore, lineDiff, readMigration } from './migrationFunctionDiff';

const ROOT = resolve(__dirname, '../../..');
const MIGRATION_NAME = '20261204_001_fortsetzen_nach_folgespiel.sql';
const BASE = '20261118_009_fortsetzen_spaet.sql';
const migration = readMigration(MIGRATION_NAME);
const rollback = readFileSync(resolve(ROOT, 'supabase/rollbacks/20261204_001_fortsetzen_nach_folgespiel_rollback.sql'), 'utf8');
const drift = readFileSync(resolve(ROOT, 'scripts/db-drift-check.sh'), 'utf8');
const assertions = readFileSync(resolve(ROOT, 'scripts/db_privilege_assertions.sql'), 'utf8');
const pending = readFileSync(resolve(ROOT, 'supabase/migrations/PENDING-LIVE.txt'), 'utf8');
const FN = 'public.append_match_events';
const ASSERTION = 'folgespiel-append-reopen-review';
const MD5_009 = 'a6f3496ea9773be2f0dd33f2b372d446';
const MD5_ALT = '0e551ddbc872d443590586793503463a'; // erste, ersetzte Fassung der Datei (nur lokale Stacks)
const MD5_NEU = 'abd514dc4f21b78f9abd912d880cdd25';

/** Funktionskörper wie `pg_proc.prosrc`: der Text zwischen „AS $$“ und dem schließenden „$$;“ (mit den Zeilenumbrüchen davor und danach). */
function prosrc(text: string): string {
  const block = functionBlock(text, FN).join('\n');
  return block.slice(block.indexOf('AS $$') + 'AS $$'.length, block.lastIndexOf('$$;'));
}
const md5 = (text: string): string => createHash('md5').update(text).digest('hex');

describe('20261204_001: Diff-Wächter', () => {
  it('append_match_events baut auf 20261118_009 auf und hat nur hinzugefügte Zeilen (44)', () => {
    expect(latestBefore(MIGRATION_NAME, FN)).toBe(BASE);
    const diff = lineDiff(functionBlock(readMigration(BASE), FN), functionBlock(migration, FN));
    expect(diff.removed).toEqual([]);
    expect(diff.added).toHaveLength(44);
  });

  it('Basisdatei 20261118_009 unverändert (SHA-256)', () => {
    expect(createHash('sha256').update(readMigration(BASE)).digest('hex')).toBe('f5d6a656824f829d021c10d07bb9731dade0c42c135282a731d530ff269bb873');
  });

  it('die Prüfsummen im Fail-fast sind die der drei Fassungen (md5 des Funktionskörpers; die ältere erste Fassung ist nur erlaubt, kein Text im Repo)', () => {
    expect(md5(prosrc(readMigration(BASE)))).toBe(MD5_009);
    expect(md5(prosrc(migration))).toBe(MD5_NEU);
    expect(migration).toContain(`md5(v_append) NOT IN ('${MD5_009}', '${MD5_ALT}', '${MD5_NEU}')`);
  });

  it('die Weiche zur Klärung steht nach der Rechenfunktion und nach der Weiche von 009 und nur für ein angenommenes Fortsetzen', () => {
    const body = functionBlock(migration, FN).join('\n');
    const weiche = "IF v_result ->> 'status' = 'accepted' AND v_reopen_follow_id IS NOT NULL THEN";
    expect(body).toContain(weiche);
    expect(body.indexOf(weiche)).toBeGreaterThan(body.indexOf('public.match_continue(v_state'));
    expect(body.indexOf(weiche)).toBeGreaterThan(body.indexOf("IF v_result ->> 'status' = 'accepted' AND v_reopen_late_ms IS NOT NULL THEN"));
    expect(body).toContain("jsonb_build_object('why', 'FOLLOW_MATCH_STARTED', 'followMatchId', v_reopen_follow_id)");
  });

  it('[Werkzeug] @SL-258 @SL-263 die Abfrage nach dem Folgespiel: nur Fortsetzen ohne „Wertung zurücknehmen“, Feld des Spiels, ohne ausgefallene Spiele, Anpfiff nach diesem Spiel', () => {
    const body = functionBlock(migration, FN).join('\n');
    expect(body).toContain("IF v_event ->> 'type' = 'REOPEN' AND NOT v_forfeit_reopen THEN");
    expect(body).toContain('m2.field = v_match.field AND m2.id <> v_match.id');
    expect(body).toContain("m2.match_status IS DISTINCT FROM 'skipped'");
    expect(body).toContain('m2.actual_start > v_match.actual_start');
    expect(body).toContain('v_reopen_follow_id := NULL;');
  });

  it('[Werkzeug] @SL-263 Regel D: ein früher angepfiffenes laufendes oder pausiertes Spiel sperrt nicht; laufend/pausiert zählt nur im Rückfall bei unbekanntem Anpfiff; die Meldung nennt das erste später angepfiffene Spiel', () => {
    const body = functionBlock(migration, FN).join('\n');
    const abfrage = body.slice(body.indexOf('SELECT m2.id INTO v_reopen_follow_id'), body.indexOf('LIMIT 1;', body.indexOf('SELECT m2.id INTO v_reopen_follow_id')));
    // laufend/pausiert steht nur hinter der Bedingung „Anpfiff dieses oder des anderen Spiels unbekannt“
    expect(abfrage).toContain("OR (m2.match_status IN ('running', 'paused')\n                      AND (m2.actual_start IS NULL OR v_match.actual_start IS NULL))");
    expect(abfrage.match(/m2\.match_status IN \('running', 'paused'\)/g)).toHaveLength(1);
    // die alte Sortierung „laufende zuerst, jüngster Anpfiff zuerst“ ist weg
    expect(abfrage).not.toContain('DESC');
    expect(abfrage).toContain('ORDER BY m2.actual_start ASC NULLS LAST, m2.id');
  });

  it('Rückweg = append_match_events aus 20261118_009 wörtlich, mit Prüfsummen-Wächter auf diese Fassung', () => {
    const base = functionBlock(readMigration(BASE), FN).join('\n');
    expect(rollback).toContain(base);
    expect(md5(prosrc(rollback))).toBe(MD5_009);
    expect(rollback).toContain(`NOT IN ('${MD5_ALT}', '${MD5_NEU}')`);
  });

  it('keine Tabelle, Spalte, Policy, kein Trigger, keine Rechteänderung', () => {
    expect(migration).not.toMatch(/\b(CREATE|ALTER|DROP)\s+(TABLE|POLICY|TRIGGER|INDEX|VIEW)\b/i);
    expect(migration).not.toMatch(/\b(GRANT|REVOKE)\b/);
    expect(migration.match(/CREATE OR REPLACE FUNCTION/g)).toHaveLength(1);
  });
});

describe('20261204_001: Drift-Check (Rechte-Assertion, PENDING-LIVE)', () => {
  it('die Assertion steht in der SQL-Datei, in PRIVILEGE_ASSERTION_NAMES und in pending_assertions_for', () => {
    const mapping = drift.match(new RegExp(`    ${MIGRATION_NAME.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\)\\n(?:\\s+#[^\\n]*\\n)*\\s+echo "([^"]+)"`));
    expect(mapping?.[1]).toBe(ASSERTION);
    expect(assertions).toContain(`SELECT '${ASSERTION}',`);
    expect(drift).toContain(`  "${ASSERTION}"`);
  });

  it('[Werkzeug] @SL-263 die Assertion beschreibt die Regel D (später angepfiffen), nicht „läuft/pausiert“; sie prüft Kennzeichen, Zusatz nach der Rechenfunktion, die Weiche und die Rechte', () => {
    const start = assertions.indexOf(`SELECT '${ASSERTION}',`);
    const block = assertions.slice(start, assertions.indexOf('-- A1 Veranstaltung', start));
    expect(block).toContain("position('20261204_001' IN p.prosrc) > 0");
    const kommentar = assertions.slice(assertions.indexOf('-- C-REOPEN-NACH-FOLGESPIEL (20261204_001'), start);
    expect(kommentar).toContain('nach diesem Spiel angepfiffen, Regel D @SL-263');
    expect(kommentar).not.toContain('laeuft/pausiert oder nach diesem Spiel');
    expect(block).toContain("position('''FOLLOW_MATCH_STARTED''' IN p.prosrc) > position('public.match_continue(v_state' IN p.prosrc)");
    expect(block).toContain("IF v_result ->> ''status'' = ''accepted'' AND v_reopen_follow_id IS NOT NULL THEN");
    expect(block).toContain('p.prosecdef');
    expect(block).toContain("has_function_privilege('authenticated', p.oid, 'EXECUTE')");
    expect(block).toContain("NOT has_function_privilege('anon', p.oid, 'EXECUTE')");
  });

  it('PENDING-LIVE nennt die Migration bis zum Einspielen (Controller entfernt die Zeile; Frist und Stand davor sind wohlgeformt)', () => {
    const line = pending
      .split('\n')
      .map((l) => l.replace(/#.*/, '').trim())
      .filter(Boolean)
      .find((l) => l.startsWith(MIGRATION_NAME));
    expect(line).toBeDefined();
    const parts = (line ?? '').split(/\s+/);
    expect(parts).toHaveLength(3);
    expect(parts[1]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(parts[2]).toMatch(/^[0-9a-f]{40}$/);
  });
});

describe('20261204_001: Container-Beweis in der CI', () => {
  it('ein eigener Workflow führt das Skript samt beider Gegenproben aus (Szenario-Beweis nicht nur lokal)', () => {
    const workflow = readFileSync(resolve(ROOT, '.github/workflows/fortsetzen-folgespiel.yml'), 'utf8');
    expect(workflow).toContain('bash scripts/fortsetzen-spaet-check.sh\n');
    expect(workflow).toContain('bash scripts/fortsetzen-spaet-check.sh --without-migration');
    expect(workflow).toContain('bash scripts/fortsetzen-spaet-check.sh --gegenprobe');
    expect(workflow).toContain("'supabase/migrations/**'");
  });
});
