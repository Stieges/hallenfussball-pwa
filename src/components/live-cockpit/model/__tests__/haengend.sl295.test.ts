/**
 * @SL-295 (hf-x94t), rein: `actualStart` ist die Ankunft des Anpfiffs am Server, `finishedAt` die Zeit des Abpfiffs am Gerät. Endete ein Spiel vor seinem
 * gemerkten Anpfiff, taugt dieser nicht als Vergleich für „hängt“. Die Sperre „Spiel fortsetzen“ (Regel D) rechnet dagegen wie der Server.
 */
import { describe, it, expect } from 'vitest';
import { feldSpieleOf, folgespielAmFeldOf } from '../../../../features/tournament-management/hooks/useFolgespielAmFeld';
import { anzeigeSpielBeiHaengend, haengendeSpiele } from '../haengend';

const T = (hm: string): string => `2026-12-09T${hm}:00.000Z`;
const SPIELE = [{ id: 'm09' }, { id: 'm11' }];
const KEINE = new Map<string, never>();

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

  // Grenze (Bericht hf-x94t): eine Korrektur oder ein erneutes Ende setzt `finishedAt` auf eine Zeit nach der Ankunft – dann ist dem Gerät nicht mehr
  // anzusehen, dass der Anpfiff verspätet kam. Dafür braucht es die Gerätezeit des Anpfiffs beider Spiele.
  it.fails('[Rein] @SL-295 C-COCKPIT-VERSPAETETER-ANPFIFF Grenze: Spiel 9 wird nach der verspäteten Übertragung noch korrigiert', () => {
    const korrigiert = { ...neunSpaet, finishedAt: T('15:30') };
    expect(haengendeSpiele(feldSpieleOf(SPIELE, KEINE, null, [korrigiert, elf]))).toEqual([]);
  });
});
