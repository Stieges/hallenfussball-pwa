/**
 * Task 11a.6 (Auflage Review 4, R4-2): Gleichlauf von `minute.ts` (Minute -> Rechenzeit) mit `spielminute.ts` (Rechenzeit -> Minute),
 * @AE-021 (angefangene Minute), @AE-022 (Grenzen, genau 10:00, verspäteter Pfiff) und @AE-023 (Schreibweise „10(+1)“ ohne Punkt).
 * Ohne diesen Test gäbe es eine sechste, abweichende Minutenrechnung. Spiel 2 mal 10 Minuten.
 */
import { describe, expect, it } from 'vitest';
import { spielminute } from '../../../spielminute';
import { rechenzeitVonMinute } from '../minute';
import { nachtragen } from '../nachtragen';
import { A, anpfiff, bauen, ctx, ev, jetztBei, regeln } from './spielAufbau';

const ZWEI_MAL_ZEHN = { sections: 2, sectionSeconds: 600 };

/** Anzeige der Rechenzeit einer Minute, wie Cockpit, Zuschauer-Seite und Export sie rechnen. */
function anzeige(clockMs: number, section: number, mass: { sections: number; sectionSeconds: number }) {
  return spielminute({ clockMs, abschnitt: section, phase: 'regular', regulaerEndeMs: mass.sections * mass.sectionSeconds * 1000, verlaengerungAbMs: null, abschnitte: mass.sections });
}

describe('Task 11a.6 Gleichlauf: spielminute(Rechenzeit(m)).zahl === m', () => {
  it.each(Array.from({ length: 20 }, (_, index) => index + 1))('@AE-021 @AE-022 Minute %i (Spiel 2 mal 10 Minuten)', (minute) => {
    const rechenzeit = rechenzeitVonMinute(minute, ZWEI_MAL_ZEHN);
    if (!rechenzeit.ok) {throw new Error('Minute im Spiel');}
    expect(anzeige(rechenzeit.clockMs, rechenzeit.section, ZWEI_MAL_ZEHN)?.zahl).toBe(minute);
  });

  it.each(Array.from({ length: 15 }, (_, index) => index + 1))('@AE-021 Minute %i (Spiel 2 mal 7:30, Abschnitt keine ganze Minute)', (minute) => {
    const mass = { sections: 2, sectionSeconds: 450 };
    const rechenzeit = rechenzeitVonMinute(minute, mass);
    if (!rechenzeit.ok) {throw new Error('Minute im Spiel');}
    expect(anzeige(rechenzeit.clockMs, rechenzeit.section, mass)?.zahl).toBe(minute);
  });

  it('@AE-022 Minute 21 gibt es bei 2 mal 10 Minuten nicht: weder Rechenzeit noch Anzeige „21“ ohne Nachspiel', () => {
    expect(rechenzeitVonMinute(21, ZWEI_MAL_ZEHN)).toEqual({ ok: false, grund: 'minuteNachSpielende' });
  });
});

describe('Gleichlauf im Nachtragen: Anzeige „10(+1)“ ohne Punkt, ohne das Wort „Minute“ (@AE-022, @AE-023)', () => {
  const trage = (state: ReturnType<typeof bauen>, atSek: number, minute: number | null) =>
    nachtragen(state, ctx, { typ: 'YELLOW_CARD', teamId: A, minute, akteur: 'helper', jetzt: jetztBei(atSek), ereignisId: 'nachtrag' });

  it('@AE-022 Pause bei 10:30 nach 30 Sekunden zu spätem Pfiff: leer eingetragen steht „10(+1)“', () => {
    const state = bauen([anpfiff(regeln()), ev('hz', 'SECTION_END', 630, 1, 630_000)]);
    const ergebnis = trage(state, 700, null);
    expect(ergebnis).toMatchObject({ ok: true, ereignis: { clockMs: 630_000, section: 1 } });
    if (!ergebnis.ok) {return;}
    const minute = anzeige(ergebnis.ereignis.clockMs ?? 0, ergebnis.ereignis.section ?? 1, ZWEI_MAL_ZEHN);
    expect(minute).toMatchObject({ text: '10(+1)', kurz: '10(+1)' });
  });

  it('@AE-022 dieselbe Pause bei 10:30: Minute 10 trägt den Anfang der 10. Minute ein („10\'“), Minute 11 liegt vor Abschnitt 2 in der Zukunft', () => {
    const state = bauen([anpfiff(regeln()), ev('hz', 'SECTION_END', 630, 1, 630_000)]);
    const zehn = trage(state, 700, 10);
    expect(zehn).toMatchObject({ ok: true, ereignis: { clockMs: 540_000, section: 1 } });
    if (!zehn.ok) {return;}
    expect(anzeige(zehn.ereignis.clockMs ?? 0, zehn.ereignis.section ?? 1, ZWEI_MAL_ZEHN)?.text).toBe("10'");
    expect(trage(state, 700, 11)).toEqual({ ok: false, grund: 'liegtInDerZukunft' });
  });

  it('@AE-022 Ende erst bei 20:30, Tor bei 20:10 (2. Halbzeit läuft): leer eingetragen steht „20(+1)“, Minute 20 gibt „20\'“, Minute 21 gibt es nicht', () => {
    const state = bauen([anpfiff(regeln()), ev('hz', 'SECTION_END', 600, 1, 600_000), ev('hz2', 'SECTION_START', 660, 2, 600_000)]);
    const jetzt = 660 + 610; // 20:10 gespielt
    const leer = trage(state, jetzt, null);
    expect(leer).toMatchObject({ ok: true, ereignis: { clockMs: 1_210_000, section: 2 } });
    if (!leer.ok) {return;}
    expect(anzeige(leer.ereignis.clockMs ?? 0, leer.ereignis.section ?? 2, ZWEI_MAL_ZEHN)).toMatchObject({ text: '20(+1)', kurz: '20(+1)' });
    const zwanzig = trage(state, jetzt, 20);
    expect(zwanzig).toMatchObject({ ok: true, ereignis: { clockMs: 1_140_000, section: 2 } });
    if (!zwanzig.ok) {return;}
    expect(anzeige(zwanzig.ereignis.clockMs ?? 0, zwanzig.ereignis.section ?? 2, ZWEI_MAL_ZEHN)?.text).toBe("20'");
    expect(trage(state, jetzt, 21)).toEqual({ ok: false, grund: 'minuteNachSpielende' });
  });
});
