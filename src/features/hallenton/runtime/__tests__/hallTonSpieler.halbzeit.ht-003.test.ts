/**
 * Kürzerer Halbzeit-Ton: @HT-003 („der kürzere Halbzeit-Ton“) und @HT-025 („„Hupe 1“ klingt bei der Halbzeit immer gekürzt
 * (1,5 Sekunden), auch beim „Anhören“ der Halbzeit“; „ohne Wahl … beim Abpfiff „Hupe 1“ und bei der Halbzeit „Hupe 1““).
 * Gegenbeispiele: Abpfiff, „Hupe 2/3“, eigene Töne; Rückfall auf „Hupe 1“ zur Halbzeit (@HT-028) ebenfalls gekürzt.
 * „Hupe 1“ ist im Test 8 s lang (wie die mitgelieferte Datei) und wird nach 5 s hart gestoppt.
 */
import { describe, expect, it } from 'vitest';
import { FalscherAudioKontext, tonDaten, type FalscherGain } from '../../../../test/hallenton/falscherAudioKontext';
import { erzeugeHallTonSpieler, type TonWahl } from '../hallTonSpieler';

const EIGEN = 'https://halle.test/hallenton-sounds/eigen.mp3';
const KAPUTT = 'https://halle.test/hallenton-sounds/kaputt.mp3';
const HYMNE = 'https://halle.test/hallenton-sounds/hymne.mp3';
const DATEN: Record<string, number> = {
  '/sounds/horn-1.mp3': 8, '/sounds/horn-2.mp3': 2, '/sounds/horn-3.mp3': 3, [EIGEN]: 4, [HYMNE]: 8,
};

async function bereit(abpfiff: TonWahl = 'horn-1', halbzeit: TonWahl = 'horn-1') {
  const kontext = new FalscherAudioKontext();
  const spieler = erzeugeHallTonSpieler({
    erzeugeKontext: () => kontext,
    ladeDaten: (url) => (DATEN[url] ? Promise.resolve(tonDaten(DATEN[url])) : Promise.reject(new TypeError('Failed to fetch'))),
    speicher: null,
  });
  await spieler.laden({ abpfiff, halbzeit });
  await spieler.aktivieren();
  await spieler.hymnen.laden([HYMNE]);
  kontext.currentTime = 100;
  return { kontext, spieler };
}

const quelle = (k: FalscherAudioKontext) => k.quellen.at(-1);
const stopp = (k: FalscherAudioKontext): number => Math.min(...(quelle(k)?.stops ?? []).map((s) => s ?? Infinity));
const blenden = (k: FalscherAudioKontext): FalscherGain[] => k.gains.filter((g) => g.rampen.length > 0);

describe('@HT-003 @HT-025 „Hupe 1“ klingt bei der Halbzeit gekürzt', () => {
  it('@HT-025 ohne Wahl: Halbzeit „Hupe 1“ endet nach 1,5 s, mit Ausblendung in den letzten 0,1 s', async () => {
    const { kontext, spieler } = await bereit();
    spieler.planen('h', 'halbzeit', 110);
    expect(stopp(kontext)).toBeCloseTo(111.5, 5);
    expect(blenden(kontext)).toHaveLength(1);
    const [anfang, ende] = blenden(kontext)[0].rampen;
    expect(anfang).toMatchObject({ art: 'set', wert: 1 });
    expect(anfang.um).toBeCloseTo(111.4, 5);
    expect(ende).toMatchObject({ art: 'linear', wert: 0 });
    expect(ende.um).toBeCloseTo(111.5, 5);
  });

  it('@HT-025 Gegenbeispiel: Abpfiff „Hupe 1“ endet wie bisher nach 5 s, ohne Ausblendung', async () => {
    const { kontext, spieler } = await bereit();
    spieler.planen('a', 'abpfiff', 110);
    expect(stopp(kontext)).toBe(115);
    expect(blenden(kontext)).toHaveLength(0);
  });

  it.each([
    ['„Hupe 2“', 'horn-2'],
    ['„Hupe 3“', 'horn-3'],
    ['eigener Ton', { eigeneUrl: EIGEN }],
  ] as const)('@HT-025 Gegenbeispiel: Halbzeit %s bleibt ungekürzt', async (_name, wahl) => {
    const { kontext, spieler } = await bereit('horn-1', wahl);
    spieler.planen('h', 'halbzeit', 110);
    expect(stopp(kontext)).toBe(115);
    expect(blenden(kontext)).toHaveLength(0);
  });

  it('@HT-028 Rückfall zur Halbzeit (eigener Ton lädt nicht) → „Hupe 1“ gekürzt', async () => {
    const { kontext, spieler } = await bereit('horn-1', { eigeneUrl: KAPUTT });
    spieler.planen('h', 'halbzeit', 110);
    expect(stopp(kontext)).toBeCloseTo(111.5, 5);
  });

  it('@HT-028 Gegenbeispiel: Rückfall beim Abpfiff → „Hupe 1“ ungekürzt', async () => {
    const { kontext, spieler } = await bereit({ eigeneUrl: KAPUTT }, 'horn-2');
    spieler.planen('a', 'abpfiff', 110);
    expect(stopp(kontext)).toBe(115);
  });

  it('@HT-023 die Ausblendung geht vom eingestellten Wert aus, und der Regler hebt sie während des Tons nicht auf', async () => {
    const { kontext, spieler } = await bereit();
    spieler.setzeLautstaerke('halbzeit', 40);
    spieler.planen('h', 'halbzeit', 100);
    const laut = kontext.gains.at(-1);
    expect(laut?.gain.value).toBe(0.4);
    const rampe = [...blenden(kontext)[0].rampen];
    kontext.currentTime = 100.5;
    spieler.setzeLautstaerke('halbzeit', 80);
    expect(laut?.gain.value).toBe(0.8);
    expect(blenden(kontext)[0].rampen).toEqual(rampe);
    expect(blenden(kontext)[0].gain.value).toBe(1);
  });

  it('@HT-025 „Anhören“ der Halbzeit klingt genauso kurz', async () => {
    const { kontext, spieler } = await bereit();
    expect(spieler.anhoeren('halbzeit')).toBe(true);
    expect(stopp(kontext)).toBeCloseTo(101.5, 5);
    expect(blenden(kontext)).toHaveLength(1);
  });

  it('@HT-025 Gegenbeispiel: „Anhören“ des Abpfiffs bleibt bei 5 s', async () => {
    const { kontext, spieler } = await bereit();
    spieler.anhoeren('abpfiff');
    expect(stopp(kontext)).toBe(105);
  });

  it('@HT-024 nach dem gekürzten Ende darf die Torhymne wieder klingen, davor nicht', async () => {
    const { kontext, spieler } = await bereit();
    spieler.planen('h', 'halbzeit', 100);
    kontext.currentTime = 101;
    expect(spieler.hymnen.spielen(0)).toBe(false);
    kontext.currentTime = 101.6;
    expect(spieler.hymnen.spielen(0)).toBe(true);
  });

  it('@HT-023 nach dem gekürzten Ende ist „Anhören“ nicht mehr „belegt“', async () => {
    const { kontext, spieler } = await bereit();
    spieler.planen('h', 'halbzeit', 100);
    kontext.currentTime = 102;
    expect(spieler.anhoeren('abpfiff')).toBe(true);
  });

  it('@HT-003 ein verspätet übergebener Ton klingt trotzdem 1,5 s (Stopp ab dem wirklichen Beginn)', async () => {
    const { kontext, spieler } = await bereit();
    spieler.planen('h', 'halbzeit', 98);
    expect(stopp(kontext)).toBeCloseTo(101.5, 5);
  });
});
