/**
 * finals-chain-fixture.ts — Hilfe für scripts/finals-chain-check.sh (Finalrunde für 4 und 8 Gruppen, @TM-175, @TM-177).
 *
 *   npx tsx scripts/finals-chain-fixture.ts publish <owner-uuid> <gruppen> <teams-je-gruppe> <datum>
 *     Turnier mit Vorlage top-8 über TournamentCreationService.publish() → mapTournamentToSupabase() als INSERT-SQL.
 *     Teamnamen = Gruppenbuchstabe + Nummer („A1“).
 *   npx tsx scripts/finals-chain-fixture.ts snapshot < zeilen.json
 *     Endstand zum Speichern wie die App beim Abschluss (buildFinalStandingsSnapshot) aus den Cloud-Zeilen (lc.rows).
 * Keine Verbindung zu irgendeiner Datenbank.
 */
import { randomUUID, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { TournamentCreationService } from '../src/core/services/TournamentCreationService';
import { buildFinalStandingsSnapshot } from '../src/core/services/finishPreparation';
import { mapTournamentFromSupabase, mapTournamentToSupabase } from '../src/core/repositories/supabaseMappers';
import type { ITournamentRepository } from '../src/core/repositories/ITournamentRepository';
import type { Tournament } from '../src/core/models/types';

// publish() erzeugt den Share-Code über window.crypto (src/utils/shareCode.ts).
(globalThis as unknown as { window: { crypto: typeof webcrypto } }).window = { crypto: webcrypto };

function insertSql(table: string, rows: object[]): string {
  const cols = [...new Set(rows.flatMap((row) => Object.keys(row)))].map((c) => `"${c}"`).join(', ');
  const json = JSON.stringify(rows);
  if (json.includes('$J$')) { throw new Error('Trennzeichen $J$ im JSON'); }
  return `INSERT INTO public.${table} (${cols}) SELECT ${cols} FROM jsonb_populate_recordset(NULL::public.${table}, $J$${json}$J$::jsonb);`;
}

async function publish(ownerId: string, groups: number, size: number, date: string): Promise<void> {
  let saved: Tournament | undefined;
  const repository = { save: (t: Tournament) => { saved = t; return Promise.resolve(); } } as unknown as ITournamentRepository;
  const teams = Array.from({ length: groups * size }, (_, i) => {
    const group = 'ABCDEFGH'[Math.floor(i / size)];
    return { id: randomUUID(), name: `${group}${(i % size) + 1}`, group };
  });
  const tournament = await new TournamentCreationService(repository).publish({
    title: `Hallencup Nord ${groups}x${size}`,
    date,
    startTime: '13:00',
    numberOfFields: 2,
    numberOfTeams: teams.length,
    numberOfGroups: groups,
    groupSystem: 'groupsAndFinals',
    finalsConfig: { preset: 'top-8', placements: [3] },
    teams,
  });
  if (saved?.id !== tournament.id) { throw new Error('publish() hat nicht gespeichert'); }
  const { tournamentRow, teamRows, matchRows } = mapTournamentToSupabase(tournament, ownerId);
  process.stdout.write(JSON.stringify({
    tournamentId: tournament.id,
    sql: [
      insertSql('tournaments', [{ ...tournamentRow, version: 1 }]),
      insertSql('teams', teamRows),
      insertSql('matches', matchRows),
    ].join('\n'),
  }));
}

function snapshot(): void {
  const input = JSON.parse(readFileSync(0, 'utf8')) as { tournament: unknown; teams: unknown[]; matches: unknown[] };
  const tournament = mapTournamentFromSupabase(input.tournament as never, input.teams as never, input.matches as never);
  const built = buildFinalStandingsSnapshot(tournament as never, { appVersion: '2.3.0', computedAt: new Date().toISOString() } as never);
  if (!built.ok) { throw new Error(`Endstand nicht fest: ${JSON.stringify(built.blocker)}`); }
  process.stdout.write(JSON.stringify(built.snapshot));
}

async function main(): Promise<void> {
  const [mode, ownerId, groups, size, date] = process.argv.slice(2);
  if (mode === 'publish') { await publish(ownerId, Number(groups), Number(size), date); return; }
  if (mode === 'snapshot') { snapshot(); return; }
  throw new Error('Aufruf: publish <owner> <gruppen> <je-gruppe> <datum> | snapshot');
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
  process.exit(1);
});
