/**
 * Siegerehrung im Endstand-PDF nach dem Entfernen eines Teams (@ET-058, @ET-074; Befund C-PDF-SIEGEREHRUNG-ENTFERNTES-TEAM):
 * die übrigen Teams stehen auf ihren Plätzen, das entfernte Team steht weder in der Siegerehrung noch in der Abschlusstabelle.
 * Die Plätze gehen den echten Weg der App (Endstand berechnet, gespeichert, ins PDF übernommen).
 */
import { describe, expect, it } from 'vitest';
import { finale, hallencup, platz3, semi1, semi2, RECORD_KO } from '../../../core/standings/finalStandings/__tests__/hallencupKit';
import { completeGroup } from '../../../core/standings/finalStandings/__tests__/finalStandingsKit';
import { abgeschlossen, geteilterErster, west } from '../../../core/standings/finalStandings/__tests__/gruppenOhneFinalrundeKit';
import { createMockPlacementLogic, createMockTournament } from '../../../test/factories';
import { testUuid, vs } from '../../../test/matchSlotFixtures';
import type { Match, Team, Tournament } from '../../../types/tournament';
import { endstandFallAus, endstandPages, type EndstandFall } from './endstandSupport';

const OHNE_FINALRUNDE: Partial<Tournament> = {
  finalsConfig: { preset: 'none' }, finals: { final: false, thirdPlace: false, fifthSixth: false, seventhEighth: false },
};

const entfernt = (t: Tournament, name: string): Tournament =>
  ({ ...t, teams: t.teams.map((team) => (team.name === name ? { ...team, isRemoved: true } : team)) });

const JGJ_NAMEN = ['DJK Ahorn', 'TSV Birke', 'FC Buche', 'SV Eiche', 'TuS Erle', 'SC Linde'];

/** Jeder gegen jeden mit 6 Teams ohne Gruppen: wer weiter vorne in der Liste steht, gewinnt 1:0. */
function jederGegenJeden(): Tournament {
  const teams: Team[] = JGJ_NAMEN.map((name, i) => ({ id: testUuid(200 + i), name }));
  const matches: Match[] = teams.flatMap((home, i) => teams.slice(i + 1).map((away, k) => ({
    id: `j${String(i)}-${String(k)}`, round: i + 1, field: 1, ...vs(home.id, away.id), matchStatus: 'finished' as const, scoreA: 1, scoreB: 0,
  })));
  return createMockTournament({
    teams, matches, groupSystem: 'roundRobin', numberOfGroups: 1, finalsConfig: { preset: 'none' },
    placementLogic: createMockPlacementLogic().filter((c) => c.id === 'points'),
  });
}

const jgjFall = (t: Tournament): EndstandFall =>
  endstandFallAus(completeGroup(t), { ...OHNE_FINALRUNDE, title: 'Hallencup Ahorn', groupSystem: 'roundRobin', numberOfGroups: 1 });

/** Alle Texte aller Seiten und die der letzten Seite (Siegerehrung). */
async function pdfTexte(fall: EndstandFall): Promise<{ alle: string[]; siegerehrung: string[] }> {
  const pages = await endstandPages(fall);
  const texte = pages.map((page) => page.texts.map((t) => t.str.trim()));
  return { alle: texte.flat(), siegerehrung: texte.at(-1) ?? [] };
}
const nummern = (texte: readonly string[]): string[] => texte.filter((s) => /^\d+\.$/.test(s));
const namen = (texte: readonly string[], teams: readonly string[]): string[] => texte.filter((s) => teams.includes(s));
const SCHREIBLINIEN_SATZ = 'Die Platzierung steht nach';

const CUP_NAMEN = ['FC Nord', 'SV Süd', 'TSV West', 'SC Ost', 'SG Mitte', 'DJK Berg', 'VfB Ufer', 'TuS Tal'];

describe('@ET-074 Gruppen mit Finalrunde: ein ausgeschiedenes Team wurde entfernt', () => {
  it('die sieben übrigen stehen in unveränderter Reihenfolge auf den Plätzen 1 bis 7', async () => {
    const turnier = hallencup({ ko: RECORD_KO });
    const vorher = await pdfTexte(endstandFallAus(turnier));
    const nachher = await pdfTexte(endstandFallAus(entfernt(turnier, 'TSV West')));

    expect(nachher.alle.some((s) => s.includes(SCHREIBLINIEN_SATZ))).toBe(false);
    expect(nummern(nachher.siegerehrung)).toEqual(['1.', '2.', '3.', '4.', '5.', '6.', '7.']);
    expect(namen(nachher.siegerehrung, CUP_NAMEN)).toEqual(namen(vorher.siegerehrung, CUP_NAMEN).filter((n) => n !== 'TSV West'));
  });

  it('Gegenbeispiel: ohne Entfernen stehen alle acht Teams auf der Siegerehrung', async () => {
    const texte = await pdfTexte(endstandFallAus(hallencup({ ko: [semi1({ score: [2, 1] }), semi2({ score: [3, 0] }), platz3({ score: [2, 0] }), finale({ score: [2, 0] }, 'nord', 'mitte')] })));
    expect(nummern(texte.siegerehrung)).toHaveLength(8);
    expect(texte.siegerehrung).toContain('TSV West');
    expect(nummern(texte.siegerehrung)[7]).toBe('8.');
  });
});

describe('@ET-058 Jeder gegen jeden in einer Gruppe: SV Eiche wurde entfernt', () => {
  it('die übrigen fünf stehen auf den Plätzen 1 bis 5, als echte Zahlen', async () => {
    const fall = jgjFall(entfernt(jederGegenJeden(), 'SV Eiche'));
    expect(fall.ranking).toHaveLength(5);
    const { alle, siegerehrung } = await pdfTexte(fall);

    expect(alle.some((s) => s.includes(SCHREIBLINIEN_SATZ))).toBe(false);
    expect(alle.some((s) => s.includes('9007199254740991'))).toBe(false);
    // Abschlusstabelle (@DR-009): Spalte „Pl“ 1 bis 5, SV Eiche hat darin keine Zeile
    const tabellenSeite = (await endstandPages(fall)).find((page) => page.texts.some((t) => t.str.trim() === 'Abschlusstabelle'));
    expect(tabellenSeite).toBeDefined();
    const nachKopf = tabellenSeite!.texts.map((t) => t.str.trim());
    const tabelle = nachKopf.slice(nachKopf.indexOf('Abschlusstabelle'));
    expect(tabelle).not.toContain('SV Eiche');
    expect(namen(tabelle, JGJ_NAMEN)).toEqual(['DJK Ahorn', 'TSV Birke', 'FC Buche', 'TuS Erle', 'SC Linde']);
    expect(siegerehrung).not.toContain('SV Eiche');
  });

  it('Gegenbeispiel: ohne Entfernen sechs Plätze, SV Eiche in der Tabelle', async () => {
    const { alle } = await pdfTexte(jgjFall(jederGegenJeden()));
    expect(alle).toContain('SV Eiche');
    expect(alle).toContain('Abschlusstabelle');
    expect(alle.some((s) => s.includes(SCHREIBLINIEN_SATZ))).toBe(false);
  });
});

describe('@ET-058 @ET-067 geteilter Platz bleibt geteilt, wenn ein Team entfernt wurde', () => {
  it('zwei Gruppen ohne Finalrunde: 1., 1., 3. bis 7.', async () => {
    const { siegerehrung } = await pdfTexte(endstandFallAus(entfernt(geteilterErster(), 'TSV West'), OHNE_FINALRUNDE));
    expect(nummern(siegerehrung)).toEqual(['1.', '1.', '3.', '4.', '5.', '6.', '7.']);
    expect(siegerehrung).not.toContain('TSV West');
  });

  it('Gegenbeispiel: ein noch offener Endstand bleibt bei den Schreiblinien', async () => {
    const fall = endstandFallAus(abgeschlossen(west()), OHNE_FINALRUNDE);
    const { alle } = await pdfTexte({ ...fall, ranking: fall.ranking.slice(0, -1) });
    expect(alle.some((s) => s.includes(SCHREIBLINIEN_SATZ))).toBe(true);
  });
});
