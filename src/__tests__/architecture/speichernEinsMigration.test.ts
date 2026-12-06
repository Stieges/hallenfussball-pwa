/**
 * Weg 3, PR 2 (@FU-140): Wächter für die Migration `20261207_001_speichern_in_einem_schritt.sql` und ihr Prüfskript.
 * Das Verhalten beweist `scripts/speichern-eins-check.sh` im Wegwerf-Container (CI: `.github/workflows/speichern-eins.yml`);
 * hier stehen nur die Eigenschaften, die ohne Datenbank prüfbar sind: nur ergänzend, kein Recht für anon, Rückweg und
 * Ablauf vorhanden, jede Planprüfung mit Kennung im Titel, kein Leser von `matches.updated_at` als „gespeichert“ (A11).
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const ROOT = resolve(__dirname, '../../..');
const NAME = '20261207_001_speichern_in_einem_schritt';
const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8');
const sql = (): string => read(`supabase/migrations/${NAME}.sql`).replace(/--[^\n]*/g, '');

describe('Weg 3 PR 2: Migration save_tournament nur ergänzend, nur für authenticated', () => {
  it('die Migration, der Rückweg, das Prüfskript und der Ablauf sind vorhanden', () => {
    for (const rel of [
      `supabase/migrations/${NAME}.sql`,
      `supabase/rollbacks/${NAME}_rollback.sql`,
      'scripts/speichern-eins-check.sh',
      'scripts/lib/speichern-eins-harness.sql',
      'scripts/rls-matrix.d/spur-speichern-eins.sh',
      '.github/workflows/speichern-eins.yml',
      'src/core/repositories/__fixtures__/save-besetzung-regel.json',
    ]) {
      expect(existsSync(join(ROOT, rel)), rel).toBe(true);
    }
    expect(read('.github/workflows/speichern-eins.yml')).toContain('bash scripts/speichern-eins-check.sh');
  });

  it('nur ergänzend: nichts wird entfernt, geleert oder umgeschrieben (kein DROP TABLE/COLUMN, TRUNCATE, keine Zeile außerhalb des Funktionsrumpfs)', () => {
    const s = sql();
    expect(s).not.toMatch(/\bDROP\s+(TABLE|COLUMN|POLICY|INDEX|SCHEMA)\b/i);
    expect(s).not.toMatch(/\bALTER\s+TABLE\b[^;]*\b(DROP|ALTER)\s+COLUMN\b/i);
    expect(s).not.toMatch(/\bTRUNCATE\b/i);
    // UPDATE/DELETE stehen nur im Rumpf von save_tournament (auf Wunsch des Aufrufers); außerhalb des Funktionsrumpfs schreibt die Migration keine Zeile
    const ohneRumpf = s.replace(/\$\$[\s\S]*?\$\$/g, '');
    expect(ohneRumpf).not.toMatch(/\b(DELETE\s+FROM|UPDATE|INSERT\s+INTO)\s+public\./i);
    expect(s).not.toMatch(/\bCREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.(matches_advance_knockout|complete_group|append_match_events)\b/i);
  });

  it('einzige ersetzte bestehende Funktion: tournaments_guard_lifecycle (Fassung 20261119_001, c_free um save_fingerprint), der Rückweg stellt sie wieder her', () => {
    const ersetzt = [...sql().matchAll(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.(\w+)/gi)].map((m) => m[1]).sort();
    expect(ersetzt).toEqual(['save_tournament', 'tournaments_clear_save_fingerprint', 'tournaments_guard_lifecycle']);
    const alt = read('supabase/migrations/20261119_001_gatherings.sql');
    const wacht = (t: string): string => /CREATE OR REPLACE FUNCTION public\.tournaments_guard_lifecycle\(\)[\s\S]*?\$\$;/.exec(t)![0];
    const neu = wacht(read(`supabase/migrations/${NAME}.sql`));
    const rueck = wacht(read(`supabase/rollbacks/${NAME}_rollback.sql`));
    expect(rueck).toBe(wacht(alt));
    expect(neu).toContain("'gathering_id', 'save_fingerprint'];");
    // außer der einen freien Spalte und ihrem Kommentar ist der Wächter wörtlich die Fassung aus 20261119_001
    const ohne = (t: string): string => t.replace(/\s*-- 20261207_001[^\n]*\n(\s*-- [^\n]*\n)?/, '\n').replace(", 'save_fingerprint'", '');
    expect(ohne(neu).replace(/\s+/g, ' ')).toBe(wacht(alt).replace(/\s+/g, ' '));
  });

  it('SECURITY INVOKER, kein SECURITY DEFINER, EXECUTE nur für authenticated, nichts für anon oder PUBLIC', () => {
    const s = sql();
    expect(s).toMatch(/SECURITY INVOKER/);
    expect(s).not.toMatch(/SECURITY DEFINER/);
    const grants = s.match(/GRANT\s+EXECUTE[^;]*;/gi) ?? [];
    expect(grants).toHaveLength(1);
    expect(grants[0]).toMatch(/TO\s+authenticated\s*;/);
    expect(grants[0]).not.toMatch(/anon|PUBLIC|service_role/);
    expect(s).toMatch(/REVOKE ALL ON FUNCTION public\.save_tournament\([^)]*\)\s+FROM PUBLIC, anon, service_role/);
  });

  it('der Rückweg entfernt Funktion, Auslöser und Spalte und lässt alles andere stehen', () => {
    const r = read(`supabase/rollbacks/${NAME}_rollback.sql`).replace(/--[^\n]*/g, '');
    expect(r).toMatch(/DROP TRIGGER IF EXISTS tournaments_clear_save_fingerprint/);
    expect(r).toMatch(/DROP FUNCTION IF EXISTS public\.save_tournament\(/);
    expect(r).toMatch(/DROP FUNCTION IF EXISTS public\.tournaments_clear_save_fingerprint\(\)/);
    expect(r).toMatch(/DROP COLUMN IF EXISTS save_fingerprint/);
    expect(r).not.toMatch(/DROP\s+TABLE/i);
  });
});

describe('Weg 3 PR 2: Prüfskript trägt die Kennung jeder Planprüfung im Titel', () => {
  const script = read('scripts/speichern-eins-check.sh');
  const kennungen = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10', 'A10a', 'A10b', 'A10c', 'A10d', 'A10e', 'A8d', 'A11', 'A12', 'R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'Z1', 'X-1', 'X-2', 'W-1', 'W-2'];
  for (const k of kennungen) {
    it(`${k} steht im Titel einer Prüfung`, () => {
      const titel = new RegExp(`((check|gap) [A-Z] "${k}[ "])|(label="${k} )`);
      expect(script).toMatch(titel);
    });
  }
  it('jede Prüfung der Verklemmungsprobe nennt @TM-017 oder @TM-027', () => {
    for (const zeile of script.split('\n').filter((l) => /check A "A10[a-e]? /.test(l))) {
      expect(zeile, zeile).toMatch(/@TM-0(17|27)|B1|H3|Zaehlpruefung/);
    }
  });
});

describe('Weg 3 PR 2 (A11): kein Leser deutet matches.updated_at als „Turnier gespeichert“', () => {
  // Bisher setzte jedes Speichern updated_at ALLER Spiele neu; save_tournament lässt unveränderte Spiele stehen. Die Suche pinnt die
  // Stellen im Client, die updated_at überhaupt lesen oder schreiben; eine neue Stelle muss geprüft werden (Tabelle: tournaments, nicht matches).
  it('die Stellen mit updated_at im Client-Code sind die geprüften (ein Leser von matches.updated_at wäre hier neu)', () => {
    const suche = spawnSync('git', ['grep', '-l', '--untracked', 'updated_at', '--', 'src', ':!src/types/supabase.ts', ':!*test*', ':!*__fixtures__*', ':!*__tests__*'], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    expect([0, 1], suche.stderr).toContain(suche.status);
    expect(suche.stdout.split('\n').filter(Boolean).sort()).toEqual([
      'src/core/repositories/SupabaseRepository.ts',
      'src/core/repositories/accountTournamentList.ts',
      'src/core/repositories/shareIfUnshared.ts',
      'src/core/repositories/standingDecisionsCloud.ts',
      'src/core/repositories/supabaseMappers.ts',
      'src/features/auth/context/authMapper.ts',
    ]);
  });
});
