/**
 * B2b (hf-xos.14): Der Abschluss nennt den offenen Folgen-Hinweis und führt dorthin (@TM-077, @LZ-029, @AZ-013 Z.2).
 * Vorher führte die Zeile nach /standings, wo kein Hinweis steht (Sackgasse, Befund C-FOLGEN-HINWEIS-OHNE-OBERFLAECHE).
 * Erwartungen aus den Szenarien; echte deutsche Texte.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
vi.unmock('i18next');
vi.unmock('react-i18next');
import i18n from 'i18next';
import { initRealDeI18n } from '../../../test/realDeI18n';
import type { FinishItem } from '../../../core/repositories/lifecycleRpc';
import { describeFinishItem, finishItemTarget, type FinishT } from '../model/finishItems';
import { folgenTurnier, SPIEL } from '../../folgenhinweise/__tests__/folgenKit';

const t: FinishT = (key, options) => String(i18n.t(key, options as never));
beforeAll(async () => { await initRealDeI18n(); });

const turnier = folgenTurnier({ finale: 'finished' });
const offen = (noticeId: number, matchId: string, side = 'A'): FinishItem => ({ kind: 'notice_open', noticeId, matchId, side });

describe('@TM-077 / @LZ-029 Abschluss nennt den Folgen-Hinweis und führt dorthin', () => {
  it('@TM-077 der Eintrag führt in die Liste der Folgen-Hinweise, zum betroffenen Hinweis (Spielplan, ?folgen=1&hinweis=<id>)', () => {
    expect(finishItemTarget(offen(4, SPIEL.finale), 'folgen-cup')).toBe('/tournament/folgen-cup/schedule?folgen=1&hinweis=4');
  });

  it('@LZ-029 der Eintrag nennt das Finale („Folgen-Hinweis ist offen“, „… wer im Finale antritt“)', () => {
    const v = describeFinishItem(offen(4, SPIEL.finale), turnier, t, 0);
    expect(v.title).toBe('Folgen-Hinweis ist offen');
    expect(v.detail).toBe('Eine Korrektur ändert, wer im Finale antritt. Prüfe den Hinweis.');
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
    expect(v.target).toContain('?folgen=1&hinweis=6');
  });
});
