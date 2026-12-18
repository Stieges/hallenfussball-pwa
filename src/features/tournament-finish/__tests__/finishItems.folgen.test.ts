/**
 * B2b (hf-xos.14): Der Abschluss nennt den offenen Folgen-Hinweis und führt dorthin (@TM-077, @LZ-029, @AZ-013 Z.2).
 * Vorher führte die Zeile nach /standings, wo kein Hinweis steht (Sackgasse, Befund C-FOLGEN-HINWEIS-OHNE-OBERFLAECHE).
 * Erwartungen aus den Szenarien; echte deutsche Texte.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
vi.unmock('i18next');
vi.unmock('react-i18next');
import i18n from 'i18next';
import enTournament from '../../../i18n/locales/en/tournament.json';
import { initRealDeI18n } from '../../../test/realDeI18n';
import type { FinishItem } from '../../../core/repositories/lifecycleRpc';
import { describeFinishItem, finishItemTarget, type FinishT } from '../model/finishItems';
import { folgenTurnier, hinweis, SPIEL, TEAM } from '../../folgenhinweise/__tests__/folgenKit';

const t: FinishT = (key, options) => String(i18n.t(key, options as never));
beforeAll(async () => { await initRealDeI18n(); });

const turnier = folgenTurnier({ finale: 'finished' });
const offen = (noticeId: number, matchId: string, side = 'A'): FinishItem => ({ kind: 'notice_open', noticeId, matchId, side });

describe('@TM-077 / @LZ-029 Abschluss nennt den Folgen-Hinweis und führt dorthin', () => {
  it('@TM-077 der Eintrag führt in die Ansicht „Offene Punkte“, Abschnitt Folgen, zum betroffenen Hinweis (Spielplan, ?offen=1&abschnitt=folgen&hinweis=<id>)', () => {
    expect(finishItemTarget(offen(4, SPIEL.finale), 'folgen-cup')).toBe('/tournament/folgen-cup/schedule?offen=1&abschnitt=folgen&hinweis=4');
  });

  it('@LZ-029 der Eintrag nennt die Teams: „DJK Berg statt FC Nord im Finale“', () => {
    const h = hinweis({ id: 4, kind: 'started_follow_up', matchId: SPIEL.finale, originTeamId: TEAM.berg, currentTeamId: TEAM.nord });
    const v = describeFinishItem(offen(4, SPIEL.finale), turnier, t, 0, 'de', [h]);
    expect(v.title).toBe('Folgen-Hinweis ist offen');
    expect(v.detail).toContain('DJK Berg statt FC Nord im Finale');
  });

  it('@LZ-029 ohne Team aus der Herkunft (kein Sieger mehr) steht der neutrale Satz mit dem Spiel statt eines falschen Teams', () => {
    const h = hinweis({ id: 4, kind: 'started_follow_up', matchId: SPIEL.finale, currentTeamId: TEAM.nord });
    const v = describeFinishItem(offen(4, SPIEL.finale), turnier, t, 0, 'de', [h]);
    expect(v.detail).toBe('Eine Korrektur ändert, wer im Finale antritt. Prüfe den Hinweis.');
  });

  it('@LZ-029 ohne gelesene Hinweise (kein Recht, offline) bleibt der Eintrag mit dem Spiel stehen', () => {
    expect(describeFinishItem(offen(4, SPIEL.finale), turnier, t, 0).detail).toBe('Eine Korrektur ändert, wer im Finale antritt. Prüfe den Hinweis.');
  });

  it('@TM-077 zwei offene Hinweise: je Hinweis ein Eintrag mit eigenem Sprungziel und dem Namen des Spiels', () => {
    const a = describeFinishItem(offen(4, SPIEL.finale), turnier, t, 0);
    const b = describeFinishItem(offen(5, SPIEL.platz3, 'B'), turnier, t, 1);
    expect(b.detail).toBe('Eine Korrektur ändert, wer im Spiel um Platz 3 antritt. Prüfe den Hinweis.');
    expect(new Set([a.target, b.target]).size).toBe(2);
  });

  it('Gegenbeispiel: Spiel nicht mehr im Turnier – neutraler Text, Sprung trotzdem in die Liste', () => {
    const v = describeFinishItem(offen(6, 'weg'), turnier, t, 0);
    expect(v.detail).toBe('Eine Korrektur ändert, wer in einem Folgespiel antritt. Prüfe den Hinweis.');
    expect(v.target).toContain('?offen=1&abschnitt=folgen&hinweis=6');
  });
});

describe('Englisch: Artikel nur beim Endspiel (N1)', () => {
  it('„in Game 16“ statt „in the Game 16“, „in the Final“ beim Finale', async () => {
    i18n.addResourceBundle('en', 'tournament', enTournament, true, true);
    const tEn: FinishT = (key, options) => String(i18n.t(key, { ...options, lng: 'en' } as never));
    const spiel16 = { ...turnier, matches: turnier.matches.map((m) => (m.id === SPIEL.finale ? { ...m, finalType: undefined, label: undefined } : m)) };
    expect(describeFinishItem(offen(4, SPIEL.finale), spiel16, tEn, 0).detail).toBe('A correction changes who plays in Game 16. Check the notice.');
    expect(describeFinishItem(offen(4, SPIEL.finale), turnier, tEn, 0).detail).toBe('A correction changes who plays in the Final. Check the notice.');
  });
});
