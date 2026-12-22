/**
 * „Wieder öffnen“ der Turnierleitung (Regel D, @SL-075, @FU-133, @AP-015; Abgrenzung @EK-061): nach dem Abpfiff ohne Frist, solange auf demselben Feld
 * kein NACH dem Spiel angepfiffenes Spiel steht – danach bleibt nur „Korrigieren“. Ein hängendes älteres Spiel sperrt nicht. Tests aus dem Gherkin
 * (Grundrisse @FU-133, @SL-075, @SL-263), Ebene `[App]` im Titel; die Gegenstücke am Server stehen in den Migrationen 20261204_001 und 20261213_001.
 */
import { describe, expect, it } from 'vitest';
import { folgespielAmFeld, type FeldSpiel, type FortsetzenAnsicht } from '../fortsetzen';
import { wiederOeffnenMoeglich } from '../wiederOeffnen';

/** Spiel 9 ist vor 20 Minuten von Hand abgepfiffen: die 30 Sekunden Endstand sind lange um. */
const SPAET: FortsetzenAnsicht = {
  status: 'finished', quittungRestMs: 0, fortsetzenSperre: 'CONTINUE_WINDOW_EXPIRED', sectionLimitMs: 360_000, fortsetzenFruehestMs: 60_000, limitClockMs: 720_000,
  fortsetzenDurchAblauf: false, fortsetzenAbpfiffUhrMs: 60_000,
};
const olli = { kannSteuern: true, istLeitung: true, endstandSteht: false };

const spiel = (id: string, laeuft: boolean, zeiten: { server?: number; engine?: number } = {}): FeldSpiel => ({
  id, laeuft, angepfiffenAm: zeiten.engine ?? null, actualStart: zeiten.server ?? null, ausgefallen: false,
});
/** Spiel 9 des Felds 2 wurde bei 2 000 angepfiffen; früher 1 000, später 3 000. */
const NEUN = spiel('m09', false, { server: 2_000, engine: 2_000 });
const darfWiederOeffnen = (andere: readonly FeldSpiel[], lage = olli): boolean =>
  wiederOeffnenMoeglich(SPAET, { ...lage, folgespielAmFeld: folgespielAmFeld(NEUN, andere) });

describe('@FU-133 Wieder öffnen nur mit Grund und solange auf dem Feld kein später angepfiffenes Spiel steht', () => {
  it('[App] @FU-133 Z. 1 Spiel 10 auf Feld 2 ist noch nicht angepfiffen (Olli, Leitung): „Wieder öffnen“ wird angeboten, auch 20 Minuten nach dem Abpfiff', () => {
    expect(darfWiederOeffnen([spiel('m10', false)])).toBe(true);
  });

  it('[App] @FU-133 Z. 2 Spiel 10 auf Feld 2 ist schon angepfiffen (Olli): „Wieder öffnen“ wird nicht angeboten', () => {
    expect(darfWiederOeffnen([spiel('m10', true, { server: 3_000, engine: 3_000 })])).toBe(false);
  });

  it('[App] @SL-075 Spiel 10 ist nach Spiel 9 angepfiffen und schon beendet: auch dann nicht (läuft, pausiert oder beendet)', () => {
    expect(darfWiederOeffnen([spiel('m10', false, { server: 3_000, engine: 3_000 })])).toBe(false);
  });

  it('[App] @FU-133 Z. 3 Spiel 10 noch nicht angepfiffen, aber ein älteres Spiel 8 desselben Felds hängt (Olli): „Wieder öffnen“ wird angeboten, Spiel 8 sperrt nicht', () => {
    expect(darfWiederOeffnen([spiel('m10', false), spiel('m08', true, { server: 1_000, engine: 1_000 })])).toBe(true);
  });

  it('[App] @FU-133 Z. 4 Spiel 10 noch nicht angepfiffen (Tom, Helfer): „Wieder öffnen“ wird nicht angeboten', () => {
    expect(darfWiederOeffnen([spiel('m10', false)], { ...olli, istLeitung: false })).toBe(false);
  });

  it('[App] @FU-133 ein K.-o.-Folgespiel auf einem anderen Feld ist angepfiffen (@SL-266, gleiche Sperre wie der Server): nicht angeboten', () => {
    expect(wiederOeffnenMoeglich(SPAET, { ...olli, folgespielAmFeld: true })).toBe(false);
  });

  it('[App] @FU-070 ohne Steuerrecht dieses Geräts bleibt nur der Weg über „Übernehmen“: nicht angeboten', () => {
    expect(darfWiederOeffnen([spiel('m10', false)], { ...olli, kannSteuern: false })).toBe(false);
  });
});

describe('@SL-075 Zusammenspiel mit „Spiel fortsetzen“ und dem Strafstoßschießen', () => {
  it('[App] @EK-061 die 30 Sekunden sind vorbei oder eine Korrektur hat das Fenster beendet (kein „Spiel fortsetzen“ mehr): „Wieder öffnen“ steht da', () => {
    expect(wiederOeffnenMoeglich({ ...SPAET, quittungRestMs: 10_000 }, { ...olli, endstandSteht: false, folgespielAmFeld: false })).toBe(true);
  });

  it('[App] @SL-075 innerhalb der 30 Sekunden steht „Spiel fortsetzen“ an dem Platz: „Wieder öffnen“ wird daneben nicht doppelt angeboten', () => {
    expect(wiederOeffnenMoeglich({ ...SPAET, quittungRestMs: 20_000, fortsetzenSperre: null }, { ...olli, endstandSteht: true, folgespielAmFeld: false })).toBe(false);
  });

  it('[App] @SL-075 nach gültigem Strafstoßschießen (B-U11) öffnet die Engine nie wieder: nicht angeboten', () => {
    expect(wiederOeffnenMoeglich({ ...SPAET, fortsetzenSperre: 'SHOOTOUT_FINISHED' }, { ...olli, folgespielAmFeld: false })).toBe(false);
  });

  it('[App] @SL-075 ein laufendes Spiel (nicht beendet) hat nichts wieder zu öffnen', () => {
    expect(wiederOeffnenMoeglich({ ...SPAET, status: 'running' }, { ...olli, folgespielAmFeld: false })).toBe(false);
  });

  it('[App] ohne Engine-Ansicht wird nie angeboten', () => {
    expect(wiederOeffnenMoeglich(null, { ...olli, folgespielAmFeld: false })).toBe(false);
  });
});
