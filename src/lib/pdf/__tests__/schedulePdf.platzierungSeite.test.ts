/**
 * B-28 C4 – Platzierung ohne Finalrunde beginnt keine eigene Seite (Daniel 15.10., @DR-009): sie steht direkt unter
 * der Tabelle, wenn sie auf die Seite passt. Mit Finalrunde folgen Finalrunde und Platzierung auf der Seite der Tabellen, wenn
 * sie dort ganz Platz haben, sonst auf einer neuen Seite (@DR-002).
 */
import { describe, expect, it } from 'vitest';
import { generateFullSchedule } from '../../../core/generators';
import type { Team } from '../../../types/tournament';
import { HALLENCUP_TEAMS, hallencupTournament } from './pdfFixture';
import { ohneNummer } from './pdfFixtureLayout';
import { pageGeometry } from '../layout';
import { printType } from '../../../design-tokens/print';
import { kopfPdf } from './pdfKopfSupport';
import type { LayoutPage } from './pdfjsLayout';
import type { RankEntry } from '../placement';
import { testUuid } from '../../../test/testIds';

/** Seite der Überschrift (die letzte mit dem Wort als eigenem Textstück; „Platzierung“ steht auch als Bezeichnung im Kopf). */
const pageOf = (pages: LayoutPage[], title: string): number => pages.map(p => p.texts.some(t => ohneNummer(t.str).toLocaleLowerCase('de') === title.toLocaleLowerCase('de'))).lastIndexOf(true);
/** Seite der Gruppenspiele: die erste Seite mit dem Spaltenkopf der Spiele („Nr.“); die Finalrunde trägt ihn ebenfalls. */
const spielSeite = (pages: LayoutPage[]): number => pages.findIndex(p => p.texts.some(t => t.str.trim() === 'Nr.'));
/** Seite der Gruppentabelle: die erste Seite mit dem Spaltenkopf „Sp.“. */
const tabellenSeite = (pages: LayoutPage[]): number => pages.findIndex(p => p.texts.some(t => t.str.trim() === 'Sp.'));

function jederGegenJeden(count: number) {
  const teams: Team[] = Array.from({ length: count }, (_, i) => ({ id: testUuid(i), name: `Team ${String.fromCharCode(65 + i)}`, group: undefined }));
  const tournament = hallencupTournament({ teams, numberOfTeams: count, groupSystem: 'roundRobin', numberOfGroups: 1 });
  return { tournament, schedule: generateFullSchedule(tournament, 'de') };
}

describe('@DR-009 Platzierung unter der Tabelle', () => {
  it('Jeder gegen jeden mit 5 Teams: Seite 1 mit den Spielen, Seite 2 mit der Tabelle und darunter der Platzierung', async () => {
    const { tournament, schedule } = jederGegenJeden(5);
    const { pages } = await kopfPdf({}, tournament, schedule);

    expect(pageOf(pages, 'Platzierung')).toBe(1);
    expect(tabellenSeite(pages)).toBe(1);
    expect(spielSeite(pages)).toBe(0);
    expect(pages).toHaveLength(2);
  });

  it('Gruppen ohne Finalrunde (preset none): Platzierung direkt unter den Tabellen, nicht auf einer eigenen Seite', async () => {
    const tournament = hallencupTournament({
      finalsConfig: { preset: 'none' },
      finals: { final: false, thirdPlace: false, fifthSixth: false, seventhEighth: false },
    });
    const { pages } = await kopfPdf({}, tournament, generateFullSchedule(tournament, 'de'));
    const tabellen = pages.map((p, i) => (p.texts.some(t => ohneNummer(t.str).startsWith('Gruppe A')) ? i : -1)).filter(i => i >= 0);

    expect(pageOf(pages, 'Platzierung')).toBe(Math.max(...tabellen));
  });

  it('Gegenbeispiel: passt die Platzierung nicht mehr unter die Tabelle, folgt sie auf der nächsten Seite', async () => {
    const { tournament, schedule } = jederGegenJeden(16);
    const { pages } = await kopfPdf({}, tournament, schedule);
    expect(pageOf(pages, 'Platzierung')).toBeGreaterThan(tabellenSeite(pages));
  });

  it('@DR-002 mit Finalrunde: Finalrunde und Platzierung folgen auf der Seite der Tabellen, wenn sie dort ganz Platz haben (ein Feld)', async () => {
    // minRestSlots 0: mit der Pausenzeile (@W4-010) passen Finalrunde und Platzierung hier nicht mehr auf die Seite der Tabellen; der Fall prüft das Passen.
    const tournament = hallencupTournament({ numberOfFields: 1, minRestSlots: 0 });
    const { pages } = await kopfPdf({}, tournament, generateFullSchedule(tournament, 'de'));
    const finale = pageOf(pages, 'Halbfinale');

    expect(finale).toBeGreaterThan(spielSeite(pages));
    expect(pageOf(pages, 'Gruppe A')).toBe(finale);
    expect(pageOf(pages, 'Platzierung')).toBe(finale);
    expect(HALLENCUP_TEAMS.length).toBeGreaterThan(0);
  });

  it('@DR-002 mit der Vorgabe-Mindestpause (8 Teams, ein Feld) passt es nicht mehr: Finalrunde und Platzierung beginnen auf einer neuen Seite', async () => {
    const tournament = hallencupTournament({ numberOfFields: 1 });
    const { pages } = await kopfPdf({}, tournament, generateFullSchedule(tournament, 'de'));
    const finale = pageOf(pages, 'Halbfinale');

    expect(finale).toBeGreaterThan(tabellenSeite(pages));
    expect(pageOf(pages, 'Platzierung')).toBe(finale);
  });

  it('@DR-002 Gegenbeispiel: haben Finalrunde und Platzierung auf der Seite der Tabellen nicht ganz Platz, beginnen beide auf einer neuen Seite', async () => {
    const teams: Team[] = Array.from({ length: 12 }, (_, i) => ({ id: testUuid(i), name: `Verein ${String.fromCharCode(65 + i)}`, group: i < 6 ? 'A' : 'B' }));
    const tournament = hallencupTournament({ teams, numberOfTeams: 12 });
    const { pages } = await kopfPdf({}, tournament, generateFullSchedule(tournament, 'de'));
    const tabellen = pageOf(pages, 'Gruppe A');
    const finale = pageOf(pages, 'Halbfinale');

    expect(finale).toBeGreaterThan(tabellen);
    expect(pageOf(pages, 'Platzierung')).toBe(finale);
  });
});

describe('@DR-009 Platzprüfung: die Platzierung bricht nie unter den Satzspiegel', () => {
  it.each([4, 5, 6, 7, 8, 9, 10, 11])('%s Teams: Überschrift, Satz und erste Zeile stehen auf einer Seite, über der Fußlinie', async count => {
    const { tournament, schedule } = jederGegenJeden(count);
    const { pages } = await kopfPdf({}, tournament, schedule);
    const geo = pageGeometry('a4', 'portrait');
    const index = pageOf(pages, 'Platzierung');
    const titel = pages[index].texts.find(t => ohneNummer(t.str) === 'Platzierung' && Math.abs(t.size - printType.h2) < 0.1);

    expect(titel).toBeDefined();
    expect(titel!.y).toBeLessThan(geo.bottom);
    const darunter = pages[index].texts.filter(t => t.y > titel!.y && t.y < geo.footRuleY);
    expect(darunter.some(t => t.str.startsWith('Die Platzierung')), 'Satz auf derselben Seite').toBe(true);
    expect(darunter.some(t => t.str.trim().startsWith('1.')), 'erste Zeile auf derselben Seite').toBe(true);
    pages[index].texts.filter(t => /^\d+\./.test(t.str.trim()) && t.y > titel!.y).forEach(t => expect(t.y, `„${t.str}“`).toBeLessThan(geo.footRuleY));
  });
});

describe('@DR-009 Abschlusstabelle bei Jeder gegen jeden in einer Gruppe ohne Finalrunde', () => {
  /** Überschrift „Platzierung“ (13 pt) bzw. Kopf der Abschlusstabelle (Spaltenkopf, 8,5 pt fett). */
  const heading = (pages: LayoutPage[], name: string) => pages.flatMap(p => p.texts).find(t => ohneNummer(t.str) === name);

  function ranking(count: number): RankEntry[] {
    const { tournament } = jederGegenJeden(count);
    return tournament.teams.map((team, i) => ({ place: count - i, team })).sort((a, b) => a.place - b.place);
  }

  it('nach dem Abschluss: „Abschlusstabelle“ mit allen Teams in Endstand-Reihenfolge, kein Block „Platzierung“ unter der Tabelle (die Platzliste steht auf der Siegerehrung, @DR-052)', async () => {
    const { tournament, schedule } = jederGegenJeden(5);
    const { pages } = await kopfPdf({ edition: 'final', closed: true, closedAt: new Date('2026-11-14T16:40:00'), ranking: ranking(5) }, tournament, schedule);
    const texte = pages.flatMap(p => p.texts.map(t => t.str.trim()));
    const seite = pages.find(p => p.texts.some(t => ohneNummer(t.str) === 'Abschlusstabelle'));

    expect(heading(pages, 'Abschlusstabelle')).toBeDefined();
    expect(texte.some(t => t.startsWith('Die Platzierung steht'))).toBe(false);
    // „Platzierung“ steht nur auf der eigenen Seite „Siegerehrung“, nie auf der Seite der Abschlusstabelle
    expect(seite?.texts.some(t => ohneNummer(t.str) === 'Platzierung')).toBe(false);
    expect(pages.filter(p => p.texts.some(t => t.str.trim().endsWith('· Siegerehrung')))).toHaveLength(1);
    const tabelle = (seite?.texts ?? []).filter(t => /^Team [A-E]$/.test(t.str.trim()) && t.y > (heading(pages, 'Abschlusstabelle')?.y ?? 0));
    expect(tabelle.map(t => t.str.trim())).toEqual(['Team E', 'Team D', 'Team C', 'Team B', 'Team A']);
  });

  it('@DR-009 im Spielplan (nicht im Endstand-PDF) entfällt nach dem Abschluss der Block „Platzierung“ ganz, die Tabelle heißt „Abschlusstabelle“', async () => {
    const { tournament, schedule } = jederGegenJeden(5);
    const { pages } = await kopfPdf({ edition: 'plan', closed: true, ranking: ranking(5) }, tournament, schedule);

    expect(heading(pages, 'Abschlusstabelle')).toBeDefined();
    expect(heading(pages, 'Platzierung')).toBeUndefined();
    expect(pages.flatMap(p => p.texts).some(t => t.str.trim().endsWith('· Siegerehrung'))).toBe(false);
  });

  it('die Spalte „Pl“ trägt den gespeicherten Platz, bei geteilten Plätzen 1., 2., 2., 4.', async () => {
    const { tournament, schedule } = jederGegenJeden(4);
    const places = [1, 2, 2, 4];
    const rank = tournament.teams.map((team, i) => ({ place: places[i], team }));
    const { pages } = await kopfPdf({ edition: 'final', closed: true, closedAt: new Date('2026-11-14T16:40:00'), ranking: rank }, tournament, schedule);
    const seite = pages.find(p => p.texts.some(t => ohneNummer(t.str) === 'Abschlusstabelle'));
    const titel = heading(pages, 'Abschlusstabelle');
    const spalte = (seite?.texts ?? []).filter(t => t.y > (titel?.y ?? 0) + 6 && t.x < 25 && /^\d+$/.test(t.str.trim())).sort((a, b) => a.y - b.y);

    expect(spalte.map(t => t.str.trim())).toEqual(['1', '2', '2', '4']);
  });

  it('Gegenbeispiel: vor dem Abschluss bleibt der Block mit Schreiblinien, keine Abschlusstabelle', async () => {
    const { tournament, schedule } = jederGegenJeden(5);
    const { pages } = await kopfPdf({}, tournament, schedule);

    expect(heading(pages, 'Platzierung')).toBeDefined();
    expect(heading(pages, 'Abschlusstabelle')).toBeUndefined();
  });

  it('Gegenbeispiel: die Fassung zum Ausfüllen bleibt beim Block, auch mit Endstand', async () => {
    const { tournament, schedule } = jederGegenJeden(5);
    const { pages } = await kopfPdf({ edition: 'blank', closed: true, ranking: ranking(5) }, tournament, schedule);

    expect(heading(pages, 'Platzierung')).toBeDefined();
    expect(heading(pages, 'Abschlusstabelle')).toBeUndefined();
  });

  it('Gegenbeispiel: mehrere Gruppen ohne Finalrunde behalten den Block nach dem Abschluss', async () => {
    const tournament = hallencupTournament({ finalsConfig: { preset: 'none' }, finals: { final: false, thirdPlace: false, fifthSixth: false, seventhEighth: false } });
    const rank = tournament.teams.map((team, i) => ({ place: i + 1, team }));
    const { pages } = await kopfPdf({ edition: 'final', closed: true, closedAt: new Date('2026-11-14T16:40:00'), ranking: rank }, tournament, generateFullSchedule(tournament, 'de'));

    expect(heading(pages, 'Platzierung')).toBeDefined();
    expect(heading(pages, 'Abschlusstabelle')).toBeUndefined();
  });

  it('Gegenbeispiel: mit Finalrunde bleibt der Block nach dem Abschluss', async () => {
    const rank = HALLENCUP_TEAMS.map((team, i) => ({ place: i + 1, team }));
    const { pages } = await kopfPdf({ edition: 'final', closed: true, closedAt: new Date('2026-11-14T16:40:00'), ranking: rank });

    expect(heading(pages, 'Platzierung')).toBeDefined();
    expect(heading(pages, 'Abschlusstabelle')).toBeUndefined();
  });
});
