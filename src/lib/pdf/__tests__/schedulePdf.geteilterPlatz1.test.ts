/**
 * Endstand-PDF mit geteiltem Platz 1 (A5-1; @ET-045, @ET-067): die Seite „Siegerehrung“ zeigt zweimal „1.“, dann „3.“.
 * Zusätzlich der echte Weg der Turnierform „mehrere Gruppen ohne Finalrunde“: Endstand berechnet, gespeichert, ins PDF
 * übernommen (Review PR #814, V4 und V5).
 */
import { describe, expect, it } from 'vitest';
import { rankEntriesOf } from '../../../components/dialogs/pdfExport/finalPdfSource';
import { generateFullSchedule } from '../../../core/generators';
import { buildFinalStandingsSnapshot } from '../../../core/services/finishPreparation';
import { abgeschlossen, geteilterErster, west } from '../../../core/standings/finalStandings/__tests__/gruppenOhneFinalrundeKit';
import type { Tournament } from '../../../types/tournament';
import { calculateStandings } from '../../../utils/calculations';
import { endstandNikolaus, endstandPages, type EndstandFall } from './endstandSupport';
import { hallencupTournament } from './pdfFixture';

/** Abgeschlossenes Turnier dieser Form; die Plätze gehen den Weg der App (Snapshot, dann `rankEntriesOf`). */
function endstandFall(form: Tournament): EndstandFall {
  const built = buildFinalStandingsSnapshot(form, { engineEventsById: new Map(), appVersion: 'test', computedAt: '2026-11-28T12:00:00.000+00:00' });
  if (!built.ok) {
    throw new Error(`Endstand nicht speicherbar: ${built.blocker.code}`);
  }
  const tournament = hallencupTournament({
    teams: form.teams, numberOfTeams: form.teams.length, matches: form.matches, placementLogic: form.placementLogic,
    groupCompletions: form.groupCompletions, finalsConfig: { preset: 'none' }, finals: { final: false, thirdPlace: false, fifthSixth: false, seventhEighth: false }, lifecycleStatus: 'finished',
  });
  return {
    tournament,
    schedule: generateFullSchedule(tournament, 'de'),
    standings: calculateStandings(tournament.teams, tournament.matches, tournament),
    ranking: rankEntriesOf(built.snapshot.ranking, tournament.teams),
    scorers: [],
  };
}

async function siegerehrung(fall: EndstandFall): Promise<string[]> {
  const pages = await endstandPages(fall);
  return pages.at(-1)!.texts.map((t) => t.str.trim());
}
const nummern = (texte: readonly string[]): string[] => texte.filter((s) => /^\d+\.$/.test(s));

describe('@ET-045 @ET-067 PDF: geteilter Platz 1 bleibt geteilt', () => {
  it('Siegerehrung: Platznummern 1., 1., 3., 4., 5., 6.', async () => {
    const fall = endstandNikolaus();
    const ranking = fall.ranking.map((entry, i) => ({ ...entry, place: i === 1 ? 1 : entry.place }));
    expect(nummern(await siegerehrung({ ...fall, ranking }))).toEqual(['1.', '1.', '3.', '4.', '5.', '6.']);
  });

  it('zwei Gruppen ohne Finalrunde: der berechnete Endstand steht mit zweimal Platz 1 auf der Siegerehrung', async () => {
    const texte = await siegerehrung(endstandFall(geteilterErster()));
    // Zweite: Süd (+2) vor Berg (+1); Dritte: West (+1) vor Ufer (0); Vierte: Tal (−5) vor Ost (−7).
    expect(nummern(texte)).toEqual(['1.', '1.', '3.', '4.', '5.', '6.', '7.', '8.']);
    expect(texte).toEqual(expect.arrayContaining(['FC Nord', 'SG Mitte']));
  });

  // Befund C-PDF-SIEGEREHRUNG-ENTFERNTES-TEAM (alt, `lib/pdf/placement.ts`): Zahl der Plätze (7) ≠ Zahl der Teams im Plan (8),
  // deshalb druckt das PDF trotz Abschluss Schreiblinien statt der Siegerehrung. Nicht Teil von PR #814.
  it.fails('@ET-058 mit einem entfernten Team zeigt die Siegerehrung die sieben übrigen Plätze (C-PDF-SIEGEREHRUNG-ENTFERNTES-TEAM)', async () => {
    const fertig = abgeschlossen(west());
    const ohneWest = { ...fertig, teams: fertig.teams.map((team) => (team.name === 'TSV West' ? { ...team, isRemoved: true } : team)) };
    const fall = endstandFall(ohneWest);
    expect(fall.ranking).toHaveLength(7);
    const texte = await siegerehrung(fall);
    expect(texte).not.toContain('Die Platzierung steht nach dem letzten Spiel fest');
    expect(nummern(texte)).toEqual(['1.', '2.', '3.', '4.', '5.', '6.', '7.']);
  });
});
