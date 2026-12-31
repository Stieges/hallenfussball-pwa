/**
 * Statistik-PDF und „ohne Nummer“ (hf-9ld9): laufende Turniere rechnen wie die App-Liste (@ET-065), abgeschlossene nehmen die
 * gespeicherte Torschützenliste (@ET-045). Gelesen wird die Zeile im fertigen PDF.
 */
import { describe, expect, it } from 'vitest';
import type { Match, RuntimeMatchEvent, Team } from '../../../types/tournament';
import type { ScorerRow } from '../../../core/standings/finalStandings';
import { looseVs } from '../../../test/matchSlotFixtures';
import { buildStatisticsPdf, chapterHasContent, type StatisticsPdfOptions } from '../statisticsPdf';
import type { Tournament } from '../../../types/tournament';
import { hallencupTournament } from './pdfFixture';
import { readLayout } from './pdfjsLayout';
import { translatorFor } from './pdfText';
import { cellTexts } from './statisticsSupport';

const NORD = '00000000-0000-4000-8000-000000000d01';
const SUED = '00000000-0000-4000-8000-000000000d02';
const TEAMS: Team[] = [{ id: NORD, name: 'FC Nord' }, { id: SUED, name: 'SV Süd' }];

const tor: RuntimeMatchEvent = { id: 'g1', type: 'GOAL', timestampSeconds: 180, payload: { teamId: NORD, playerNumber: 7 }, scoreAfter: { home: 1, away: 0 } };
const spiel: Match = { id: 'm9', round: 1, field: 1, ...looseVs(NORD, SUED), events: [tor], matchStatus: 'finished', scoreA: 3, scoreB: 1 };
const gespeichert: ScorerRow[] = [{ kind: 'player', rank: 1, teamId: NORD as never, teamName: 'FC Nord', number: 7, goals: 1 }];
const cup = (extra: Partial<Tournament> = {}): Tournament => hallencupTournament({ title: 'Hallencup Nord', teams: TEAMS, matches: [spiel], ...extra });

async function zellen(tournament: Tournament, options: StatisticsPdfOptions = {}): Promise<string[]> {
  const build = await buildStatisticsPdf(tournament, undefined, { chapters: ['scorers'], locale: 'de', translate: translatorFor('de'), ...options });
  return build === null ? [] : (await readLayout(build.bytes)).flatMap(cellTexts).flat();
}

describe('@ET-065 laufendes Turnier: das PDF führt fehlende Tore „ohne Nummer“', () => {
  it('3:1 mit einem gebuchten Tor', async () => {
    const texte = await zellen(cup());
    expect(texte).toContain('ohne Nummer – FC Nord');
    expect(texte).toContain('ohne Nummer – SV Süd');
  });
});

describe('@ET-045 abgeschlossenes Turnier: die gespeicherte Torschützenliste', () => {
  it('Endstand mit „#7 – 1 Tor“, Spiel 3:1 → nur #7, keine neu gerechnete Zeile', async () => {
    const texte = await zellen(cup({ lifecycleStatus: 'finished' }), { scorers: gespeichert });
    expect(texte).toContain('#7');
    expect(texte.join(' ')).not.toContain('ohne Nummer');
  });

  it('ohne gespeicherte Liste entsteht kein Kapitel (nie neu gerechnet)', async () => {
    expect(await zellen(cup({ lifecycleStatus: 'finished' }))).toEqual([]);
    expect(chapterHasContent('scorers', cup({ lifecycleStatus: 'finished' }))).toBe(false);
    expect(chapterHasContent('scorers', cup({ lifecycleStatus: 'finished' }), undefined, [], gespeichert)).toBe(true);
  });
});
