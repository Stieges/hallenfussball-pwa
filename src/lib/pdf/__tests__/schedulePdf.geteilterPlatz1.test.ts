/**
 * Endstand-PDF mit geteiltem Platz 1 (A5-1; @ET-045, @ET-067): die Seite „Siegerehrung“ zeigt zweimal „1.“, dann „3.“.
 * Zusätzlich der echte Weg der Turnierform „mehrere Gruppen ohne Finalrunde“: Endstand berechnet, gespeichert, ins PDF
 * übernommen (Review PR #814, V4 und V5).
 */
import { describe, expect, it } from 'vitest';
import { abgeschlossen, geteilterErster, west } from '../../../core/standings/finalStandings/__tests__/gruppenOhneFinalrundeKit';
import type { Tournament } from '../../../types/tournament';
import { endstandFallAus, endstandNikolaus, endstandPages, type EndstandFall } from './endstandSupport';

/** Zwei Gruppen ohne Finalrunde: Plan und Endstand ohne Finalspiele. */
const endstandFall = (form: Tournament): EndstandFall => endstandFallAus(form, {
  finalsConfig: { preset: 'none' }, finals: { final: false, thirdPlace: false, fifthSixth: false, seventhEighth: false },
});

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

  it('@ET-058 mit einem entfernten Team zeigt die Siegerehrung die sieben übrigen Plätze', async () => {
    const fertig = abgeschlossen(west());
    const ohneWest = { ...fertig, teams: fertig.teams.map((team) => (team.name === 'TSV West' ? { ...team, isRemoved: true } : team)) };
    const fall = endstandFall(ohneWest);
    expect(fall.ranking).toHaveLength(7);
    const texte = await siegerehrung(fall);
    expect(texte).not.toContain('Die Platzierung steht nach dem letzten Spiel fest');
    expect(nummern(texte)).toEqual(['1.', '2.', '3.', '4.', '5.', '6.', '7.']);
  });
});
