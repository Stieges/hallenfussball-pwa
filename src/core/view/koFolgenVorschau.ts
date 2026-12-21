/**
 * Folgen einer Korrektur im K.-o. (@EK-015, @EK-017; Record ergebnisse-korrigieren): welche Folgespiele hängen am Sieger oder
 * Verlierer des korrigierten Spiels, und wer käme dort statt des bisherigen Teams hin?
 *
 * Reine Vorwarnung für den Korrektur-Dialog; der Server bleibt maßgeblich (er besetzt angepfiffene und gespielte Folgespiele
 * nicht neu und gibt je Spiel einen Folgen-Hinweis, `scripts/ko-weiterrueck-check.sh` P-7/P-8). Das Team je Seite kommt aus dem
 * Stand vor und nach der Korrektur (nicht aus dem Platz des Folgespiels, den der Server vielleicht schon besetzt hat).
 * Leer, wenn der Sieger gleich bleibt (@EK-017), das Spiel unbekannt ist oder vorher/nachher kein Sieger feststeht.
 */
import type { Match, MatchStatus } from '../../types/tournament';
import { slotSource, slotTeamId } from '../models/matchSlot';

/** Stand eines Spiels: Tore je Seite (Heim = a) und, bei Gleichstand im K.-o., das Strafstoßergebnis. */
export interface KoStand {
  a: number;
  b: number;
  penalty?: { a: number; b: number };
}

export type FolgeStatus = 'scheduled' | 'running' | 'finished';

export interface FolgeVorschau {
  folgespielId: string;
  /** Spielnummer, `null` solange der Plan keine vergeben hat */
  matchNumber: number | null;
  /** Art des Folgespiels (`finalType`), `null` für ein Spiel ohne Art (z. B. Finale nach Halbfinale ohne Typ) */
  art: NonNullable<Match['finalType']> | null;
  /** Welche Seite des Folgespiels betroffen ist (Heim = A) */
  seite: 'A' | 'B';
  bisherTeamId: string;
  neuTeamId: string;
  status: FolgeStatus;
}

const leader = (pair: { a: number; b: number }): 'a' | 'b' | null => (pair.a === pair.b ? null : pair.a > pair.b ? 'a' : 'b');

/** Sieger-Seite eines Stands: Tore, bei Gleichstand das Strafstoßergebnis; sonst `null`. */
const winnerSide = (stand: KoStand): 'a' | 'b' | null => leader(stand) ?? (stand.penalty === undefined ? null : leader(stand.penalty));

const folgeStatus = (status: MatchStatus | undefined): FolgeStatus => {
  if (status === 'running' || status === 'paused') {
    return 'running';
  }
  return status === 'finished' ? 'finished' : 'scheduled';
};

export function koFolgenVorschau(tournament: { matches: readonly Match[] }, matchId: string, bisher: KoStand, neu: KoStand): FolgeVorschau[] {
  const match = tournament.matches.find((m) => m.id === matchId);
  const teamA = match === undefined ? undefined : slotTeamId(match.slotA);
  const teamB = match === undefined ? undefined : slotTeamId(match.slotB);
  const before = winnerSide(bisher);
  const after = winnerSide(neu);
  if (teamA === undefined || teamB === undefined || before === null || after === null || before === after) {
    return [];
  }
  const team = (side: 'a' | 'b', role: 'winner' | 'loser'): string => {
    const winnerTeam = side === 'a' ? teamA : teamB;
    return role === 'winner' ? winnerTeam : winnerTeam === teamA ? teamB : teamA;
  };
  const folgen: FolgeVorschau[] = [];
  for (const folge of tournament.matches) {
    for (const seite of ['A', 'B'] as const) {
      const source = slotSource(seite === 'A' ? folge.slotA : folge.slotB);
      if (source?.kind !== 'matchResult' || source.matchId !== matchId) {
        continue;
      }
      folgen.push({
        folgespielId: folge.id,
        matchNumber: folge.matchNumber ?? null,
        art: folge.finalType ?? null,
        seite,
        bisherTeamId: team(before, source.role),
        neuTeamId: team(after, source.role),
        status: folgeStatus(folge.matchStatus),
      });
    }
  }
  return folgen;
}
