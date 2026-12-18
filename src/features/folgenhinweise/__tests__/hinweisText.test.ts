/**
 * Satztabelle der Folgen-Hinweise (Plan B2b Abschnitt 5, K1): ein Satz je Zelle Art × Herkunft (Team/kein Sieger) × Spielstand,
 * Wortlaut an @TM-073 angelehnt („… neu angesetzt werden müsste“). Erwartungen aus den Szenarien @TM-156 (Beispielzeilen),
 * @EK-015 (letzte Zeile), @TM-073/@TM-074 (Gruppenherkunft), nicht am Code abgelesen. Echte deutsche Texte.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
vi.unmock('i18next');
vi.unmock('react-i18next');
import i18n from 'i18next';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { groupRank } from '../../../test/matchSlotFixtures';
import { describeFolgenHinweis, type HinweisT } from '../model/hinweisText';
import { folgenTurnier, hinweis, SPIEL, TEAM, turnierMitOffenerSeite } from './folgenKit';

const t: HinweisT = (key, options) => String(i18n.t(key, options as never));
beforeAll(async () => { await initRealDeI18n(); });

describe('@TM-156 / @EK-015 Z.letzte: Satz je Zelle der Satztabelle', () => {
  it('@TM-156 Zeile 1 (Finale läuft, kein Sieger mehr): nennt Seite, aktuelles Team und dass das Spiel läuft', () => {
    const d = describeFolgenHinweis(hinweis({ kind: 'started_follow_up', matchId: SPIEL.finale, currentTeamId: TEAM.nord }), folgenTurnier({ finale: 'running' }), t);
    expect(d.spiel).toBe('Finale');
    expect(d.seite).toBe('Heimseite');
    expect(d.satz).toBe('Für „Sieger Halbfinale 1“ steht kein Team mehr fest, im Finale steht FC Nord. Das Spiel läuft bereits.');
  });

  it('@TM-156 Zeile 2 (Finale beendet, kein Sieger mehr): „Das Spiel ist schon gespielt.“', () => {
    const d = describeFolgenHinweis(hinweis({ kind: 'started_follow_up', matchId: SPIEL.finale, currentTeamId: TEAM.nord }), folgenTurnier({ finale: 'finished' }), t);
    expect(d.satz).toBe('Für „Sieger Halbfinale 1“ steht kein Team mehr fest, im Finale steht FC Nord. Das Spiel ist schon gespielt.');
  });

  it.each(['scheduled', 'waiting'] as const)('Folgespiel (%s) nicht angepfiffen: weder „läuft bereits“ noch „gespielt“, sondern der neutrale Satz', (status) => {
    const d = describeFolgenHinweis(hinweis({ kind: 'started_follow_up', matchId: SPIEL.finale, originTeamId: TEAM.mitte, currentTeamId: TEAM.nord }), folgenTurnier({ finale: status }), t);
    expect(d.satz).toBe('Eine Korrektur ändert, wer in einem Folgespiel antritt.');
  });

  it('@EK-015 Z.letzte „laufen“: neues Team käme, Spiel läuft → müsste neu angesetzt werden', () => {
    const d = describeFolgenHinweis(hinweis({ kind: 'started_follow_up', matchId: SPIEL.finale, originTeamId: TEAM.mitte, currentTeamId: TEAM.nord }), folgenTurnier({ finale: 'running' }), t);
    expect(d.satz).toBe('Nach der Korrektur käme SG Mitte, im Finale steht FC Nord. Das Spiel läuft bereits und müsste neu angesetzt werden.');
  });

  it('@EK-015 Z.letzte „beendet“: Spiel ist schon gespielt und müsste neu angesetzt werden', () => {
    const d = describeFolgenHinweis(hinweis({ kind: 'started_follow_up', matchId: SPIEL.finale, originTeamId: TEAM.mitte, currentTeamId: TEAM.nord }), folgenTurnier({ finale: 'finished' }), t);
    expect(d.satz).toBe('Nach der Korrektur käme SG Mitte, im Finale steht FC Nord. Das Spiel ist schon gespielt und müsste neu angesetzt werden.');
  });

  it('@EK-015 Z.letzte: das Spiel um Platz 3 bekommt seinen eigenen Hinweis mit seinem Namen und der Gastseite', () => {
    const d = describeFolgenHinweis(hinweis({ kind: 'started_follow_up', side: 'B', matchId: SPIEL.platz3, originTeamId: TEAM.nord, currentTeamId: TEAM.west }), folgenTurnier(), t);
    expect(d.spiel).toBe('Spiel um Platz 3');
    expect(d.seite).toBe('Gastseite');
    expect(d.satz).toContain('Nach der Korrektur käme FC Nord');
  });

  it('@TM-156 Zeile 3 (von Hand besetzt): nennt das Handteam und was die Korrektur ergäbe', () => {
    const d = describeFolgenHinweis(hinweis({ kind: 'manual_kept', matchId: SPIEL.finale, originTeamId: TEAM.berg, currentTeamId: TEAM.sued }), folgenTurnier({ finale: 'scheduled' }), t);
    expect(d.satz).toBe('Von Hand mit SV Süd besetzt. Nach der Korrektur käme DJK Berg.');
  });

  it('@TM-156 Zeile 3 ohne Sieger: „Für … steht kein Team mehr fest“', () => {
    const d = describeFolgenHinweis(hinweis({ kind: 'manual_kept', matchId: SPIEL.finale, currentTeamId: TEAM.sued }), folgenTurnier({ finale: 'scheduled' }), t);
    expect(d.satz).toBe('Von Hand mit SV Süd besetzt. Für „Sieger Halbfinale 1“ steht kein Team mehr fest.');
  });

  it('@TM-155 Platz wieder offen: nennt die Herkunft und das vorherige Team', () => {
    const d = describeFolgenHinweis(hinweis({ kind: 'released', matchId: SPIEL.finale, currentTeamId: TEAM.nord }), turnierMitOffenerSeite(), t);
    expect(d.satz).toBe('Der Platz ist wieder offen („Sieger Halbfinale 1“), vorher FC Nord.');
  });

  it('@TM-073 Gruppenherkunft: statt „Sieger Spiel“ steht der Gruppenplatz, Satz sonst gleich', () => {
    const turnier = folgenTurnier({ finale: 'running' });
    const m = turnier.matches.find((x) => x.id === SPIEL.finale);
    if (m === undefined) { throw new Error('Finale fehlt'); }
    const gruppe = { ...turnier, matches: turnier.matches.map((x) => (x.id === SPIEL.finale ? { ...x, originA: { kind: 'groupRank', group: 'A', rank: 1 } as const, slotA: groupRank('A', 1) } : x)) };
    const d = describeFolgenHinweis(hinweis({ kind: 'started_follow_up', matchId: SPIEL.finale, originTeamId: TEAM.sued, currentTeamId: TEAM.nord }), gruppe, t);
    expect(d.satz).toBe('Nach der Korrektur käme SV Süd, im Finale steht FC Nord. Das Spiel läuft bereits und müsste neu angesetzt werden.');
    const offen = describeFolgenHinweis(hinweis({ kind: 'released', matchId: SPIEL.finale, currentTeamId: TEAM.nord }), { ...gruppe, matches: gruppe.matches.map((x) => (x.id === SPIEL.finale ? { ...x, slotA: groupRank('A', 1) } : x)) }, t);
    expect(offen.satz).toBe('Der Platz ist wieder offen („Erster Gruppe A“), vorher FC Nord.');
  });

  it('Gegenbeispiel unbekanntes Team (gelöscht): „(Team unbekannt)“, kein Abbruch', () => {
    const d = describeFolgenHinweis(hinweis({ kind: 'manual_kept', matchId: SPIEL.finale, originTeamId: TEAM.berg, currentTeamId: '00000000-0000-4000-8000-0000000000ff' }), folgenTurnier({ finale: 'scheduled' }), t);
    expect(d.satz).toBe('Von Hand mit (Team unbekannt) besetzt. Nach der Korrektur käme DJK Berg.');
  });

  it('Gegenbeispiel Spiel nicht mehr im Turnier: neutraler Satz statt eines falschen', () => {
    const d = describeFolgenHinweis(hinweis({ kind: 'released', matchId: 'weg' }), folgenTurnier(), t);
    expect(d.satz).toBe('Eine Korrektur ändert, wer in einem Folgespiel antritt.');
  });
});
