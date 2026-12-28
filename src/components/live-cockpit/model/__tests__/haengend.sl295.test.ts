/**
 * @SL-295 (hf-x94t), rein: `actualStart` ist die Ankunft des Anpfiffs am Server, `finishedAt` die Zeit des Abpfiffs am Gerät. Endete ein Spiel vor seinem
 * gemerkten Anpfiff, taugt dieser nicht als Vergleich für „hängt“. Die Sperre „Spiel fortsetzen“ (Regel D) rechnet dagegen wie der Server.
 */
import { describe, it, expect } from 'vitest';
import type { MatchEngine } from '../../../../core/match/client';
import { feldSpieleOf, folgespielAmFeldOf } from '../../../../features/tournament-management/hooks/useFolgespielAmFeld';
import { anzeigeSpielBeiHaengend, haengendeSpiele } from '../haengend';

const T = (hm: string): string => `2026-12-09T${hm}:00.000Z`;
const SPIELE = [{ id: 'm09' }, { id: 'm11' }];
const KEINE = new Map<string, never>();

/** Engine-Sicht, die nur den Anpfiff (`MATCH_START`) der genannten Spiele kennt. */
const engineMit = (anpfiffe: Record<string, string>): Pick<MatchEngine, 'view'> => ({
  view: (id: string) => (id in anpfiffe
    ? { result: { state: { accepted: { s: { id: 's', type: 'MATCH_START', at: Date.parse(anpfiffe[id]) } }, retracted: [] } } }
    : null),
}) as unknown as Pick<MatchEngine, 'view'>;

const neunSpaet = { id: 'm09', matchStatus: 'finished', actualStart: T('15:20'), finishedAt: T('14:55') };
const elf = { id: 'm11', matchStatus: 'running', actualStart: T('15:05') };

describe('@SL-295 verspätet angekommener Anpfiff [Rein]', () => {
  it('[Rein] @SL-295 Spiel 11 gilt nicht als hängend, und kein anderes Spiel verdrängt es', () => {
    const feld = feldSpieleOf(SPIELE, KEINE, null, [neunSpaet, elf]);
    expect(haengendeSpiele(feld)).toEqual([]);
    expect(anzeigeSpielBeiHaengend(feld)).toBeNull();
  });

  it('[Rein] @SL-295 „Spiel fortsetzen“ für Spiel 11 bleibt gesperrt (Regel D wie der Server: Ankunft von Spiel 9 nach der von Spiel 11)', () => {
    expect(folgespielAmFeldOf('m11', SPIELE, KEINE, null, [neunSpaet, { ...elf, matchStatus: 'finished', finishedAt: T('15:15') }])).toBe(true);
  });

  // Restfall: Spiel 9 endet erst NACH der Ankunft seines Anpfiffs (erstmals oder erneut nach „Wieder öffnen“). Dann ist der Serverzeit nichts anzusehen;
  // kennt das Gerät die Einträge beider Spiele, entscheiden deren Anpfiffzeiten.
  const endetNachAnkunft = { ...neunSpaet, finishedAt: T('15:30') };

  it('[Rein] @SL-295 Spiel 9 endet erst nach der Ankunft, das Gerät kennt beide Einträge: Spiel 11 gilt nicht als hängend', () => {
    const feld = feldSpieleOf(SPIELE, KEINE, engineMit({ m09: T('14:40'), m11: T('15:05') }), [endetNachAnkunft, elf]);
    expect(haengendeSpiele(feld)).toEqual([]);
    expect(anzeigeSpielBeiHaengend(feld)).toBeNull();
  });

  it('[Rein] @SL-295 auch mit den Einträgen bleibt „Spiel fortsetzen“ für Spiel 11 gesperrt (Regel D zählt die Ankunft am Server)', () => {
    const engine = engineMit({ m09: T('14:40'), m11: T('15:05') });
    expect(folgespielAmFeldOf('m11', SPIELE, KEINE, engine, [endetNachAnkunft, { ...elf, matchStatus: 'finished', finishedAt: T('15:15') }])).toBe(true);
  });

  it.fails('[Rein] @SL-295 C-COCKPIT-VERSPAETETER-ANPFIFF Grenze: Spiel 9 endet erst nach der Ankunft, das Gerät kennt die Einträge nicht', () => {
    expect(haengendeSpiele(feldSpieleOf(SPIELE, KEINE, null, [endetNachAnkunft, elf]))).toEqual([]);
  });
});

/** Spiel 9 nie beendet (14:40); Spiel 11 lief danach ganz ohne Netz und kam erst nach seinem Ende an. */
describe('@SL-264 vergessenes Spiel, das spätere lief ganz ohne Netz [Rein]', () => {
  const neunOffen = { id: 'm09', matchStatus: 'running', actualStart: T('14:40') };
  const elfSpaet = { id: 'm11', matchStatus: 'finished', actualStart: T('15:25'), finishedAt: T('15:15') };

  it('[Rein] @SL-264 das Gerät kennt die Einträge beider Spiele: die Zeile zu Spiel 9 bleibt', () => {
    const feld = feldSpieleOf(SPIELE, KEINE, engineMit({ m09: T('14:40'), m11: T('15:05') }), [neunOffen, elfSpaet]);
    expect(haengendeSpiele(feld).map((s) => s.id)).toEqual(['m09']);
  });

  it.fails('[Rein] @SL-264 C-COCKPIT-VERGESSENES-SPIEL-OHNE-ZEILE ohne die Einträge fehlt die Zeile zu Spiel 9', () => {
    expect(haengendeSpiele(feldSpieleOf(SPIELE, KEINE, null, [neunOffen, elfSpaet])).map((s) => s.id)).toEqual(['m09']);
  });
});
