/**
 * Regel D in der App (Entscheidung D, @SL-263, @SL-258-Zusatz, @AP-015 Z. 7 und 8): „Spiel fortsetzen“ für Spiel 11 sperrt nur ein
 * SPÄTER angepfiffenes anderes Spiel des Felds (läuft, pausiert oder beendet); ein früher angepfiffenes, noch laufendes („hängendes“)
 * sperrt nicht. Rückfall: Ist der Anpfiff von Spiel 11 oder des anderen Spiels nicht gleichartig bekannt und das andere läuft oder ruht,
 * sperrt es. Verglichen werden nur gleichartige Zeiten (Server mit Server, Engine mit Engine), nie Server- gegen Engine-Zeit (N5).
 * Tests aus dem Gherkin der Anforderung `2026-10-02_spiel-leiten.md`, Ebene `[App]` im Titel; Gegenstück am Server: `fortsetzen-spaet-check.sh`.
 */
import { describe, expect, it } from 'vitest';
import { folgespielAmFeld, fortsetzenMoeglich, type FeldSpiel, type FortsetzenAnsicht } from '../fortsetzen';

/** Spiel 11 ist vor 10 Sekunden von Hand abgepfiffen (Endstand steht, Quittung läuft). */
const BEENDET: FortsetzenAnsicht = {
  status: 'finished', quittungRestMs: 20_000, fortsetzenSperre: null, sectionLimitMs: 360_000, fortsetzenFruehestMs: 60_000, limitClockMs: 720_000,
};
const kannSteuern = { kannSteuern: true, endstandSteht: true };

/** Zeiten in ms: früh 1 000, Spiel 11 bei 2 000, später 3 000. `server` = `matches.actual_start`, `engine` = angenommener Anpfiff der Engine. */
const spiel = (id: string, laeuft: boolean, zeiten: { server?: number; engine?: number; ausgefallen?: boolean } = {}): FeldSpiel => ({
  id, laeuft, angepfiffenAm: zeiten.engine ?? null, actualStart: zeiten.server ?? null, ausgefallen: zeiten.ausgefallen ?? false,
});
const ELF = spiel('m11', false, { server: 2_000, engine: 2_000 });

/** Bietet das Cockpit von Toms Gerät „Spiel fortsetzen“ an, wenn die anderen Spiele des Felds so stehen? */
const angeboten = (dieses: FeldSpiel, andere: readonly FeldSpiel[]): boolean =>
  fortsetzenMoeglich(BEENDET, { ...kannSteuern, folgespielAmFeld: folgespielAmFeld(dieses, andere) });

describe('@SL-263 Ein hängendes älteres Spiel desselben Felds sperrt „Spiel fortsetzen“ nicht, ein später angepfiffenes schon', () => {
  it('[App] @SL-263 Z. 1 Spiel 9 wurde vor Spiel 11 angepfiffen, seine Uhr wurde angehalten, beendet nie (Tom): „Spiel fortsetzen“ wird angeboten', () => {
    expect(angeboten(ELF, [spiel('m09', true, { server: 1_000, engine: 1_000 })])).toBe(true);
  });

  it('[App] @SL-263 Z. 2 Spiel 9 wurde vor Spiel 11 angepfiffen, sein Abpfiff wurde vergessen, es läuft noch (Olli): „Spiel fortsetzen“ wird angeboten', () => {
    expect(angeboten(ELF, [spiel('m09', true, { server: 1_000 })])).toBe(true);
  });

  it('[App] @SL-263 Z. 3 Spiel 12 ist nach Spiel 11 angepfiffen und läuft (Tom): „Spiel fortsetzen“ wird nicht angeboten (@SL-075)', () => {
    expect(angeboten(ELF, [spiel('m12', true, { server: 3_000, engine: 3_000 })])).toBe(false);
  });

  it('[App] @SL-263 Z. 4 Spiel 12 ist nach Spiel 11 angepfiffen und schon beendet (Tom): „Spiel fortsetzen“ wird nicht angeboten (@SL-258)', () => {
    expect(angeboten(ELF, [spiel('m12', false, { server: 3_000, engine: 3_000 })])).toBe(false);
  });
});

describe('@SL-263 Rückfall und Mischfälle: nur gleichartige Zeiten werden verglichen', () => {
  it('[App] @SL-263 Rückfall, Anpfiff von Spiel 11 unbekannt, das andere Spiel läuft: sperrt', () => {
    expect(angeboten(spiel('m11', false), [spiel('m12', true, { server: 3_000, engine: 3_000 })])).toBe(false);
  });

  it('[App] @SL-263 Rückfall, Anpfiff des anderen Spiels unbekannt, es läuft: sperrt', () => {
    expect(angeboten(ELF, [spiel('m12', true)])).toBe(false);
  });

  it('[App] @SL-263 Gegenprobe Rückfall, Anpfiff unbekannt und das andere Spiel läuft nicht (nie angepfiffen oder gewertet): sperrt nicht', () => {
    expect(angeboten(spiel('m11', false), [spiel('m12', false)])).toBe(true);
    expect(angeboten(ELF, [spiel('m12', false)])).toBe(true);
  });

  it('[App] @SL-263 Mischfall, Spiel 11 nur mit Engine-Anpfiff, das andere nur mit Server-Anpfiff, es läuft: keine Zeit gegen die andere, Rückfall sperrt', () => {
    expect(angeboten(spiel('m11', false, { engine: 2_000 }), [spiel('m09', true, { server: 1_000 })])).toBe(false);
  });

  it('[App] @SL-263 Mischfall, Spiel 11 nur mit Server-Anpfiff, das andere nur mit Engine-Anpfiff, es läuft: Rückfall sperrt', () => {
    expect(angeboten(spiel('m11', false, { server: 2_000 }), [spiel('m09', true, { engine: 1_000 })])).toBe(false);
  });

  it('[App] @SL-263 Mischfall, beide Anpfiffe fehlen, das andere Spiel läuft: Rückfall sperrt', () => {
    expect(angeboten(spiel('m11', false), [spiel('m09', true)])).toBe(false);
  });

  it('[App] @SL-263 Server-Zeit geht vor: beide Server-Zeiten bekannt, das andere Spiel ist laut Server früher, laut Engine später: sperrt nicht', () => {
    expect(angeboten(spiel('m11', false, { server: 2_000, engine: 1_000 }), [spiel('m09', true, { server: 1_500, engine: 4_000 })])).toBe(true);
  });

  it('[App] @SL-263 ohne Server-Zeit zählen beide Engine-Zeiten: das andere Spiel ist laut Engine später: sperrt', () => {
    expect(angeboten(spiel('m11', false, { engine: 2_000 }), [spiel('m12', false, { engine: 3_000 })])).toBe(false);
  });

  it('[App] @SL-263 ein ausgefallenes anderes Spiel sperrt nie, auch nicht mit späterem Anpfiff oder im Rückfall', () => {
    expect(angeboten(ELF, [spiel('m12', true, { server: 3_000, ausgefallen: true })])).toBe(true);
    expect(angeboten(spiel('m11', false), [spiel('m12', true, { ausgefallen: true })])).toBe(true);
  });
});

/** Z. 2 (pausiert) und Z. 4 (Turnierleitung) stehen in `useFolgespielAmFeld.regelD.test.ts`: dort liegen ihre eigenen Eingaben (Status „pausiert“, Anpfiff laut Kopie). */
describe('@SL-258 Zusatz „Spiel fortsetzen“ nach dem Anpfiff eines später angepfiffenen Spiels (Taste in der App)', () => {
  it('[App] @SL-258 Z. 1 Spiel 12 läuft (Anpfiff laut Server nach Spiel 11), Toms Gerät: nicht angeboten', () => {
    expect(angeboten(ELF, [spiel('m12', true, { server: 3_000 })])).toBe(false);
  });

  it('[App] @SL-258 Z. 3 Spiel 12 ist nach Spiel 11 angepfiffen und schon beendet (Engine-Zeiten), Toms Gerät: nicht angeboten', () => {
    expect(angeboten(spiel('m11', false, { engine: 2_000 }), [spiel('m12', false, { engine: 3_000 })])).toBe(false);
  });

  it('[App] @SL-258 Z. 5 Spiel 12 ist nach Spiel 11 angepfiffen und schon beendet, Helfer-Gerät: Regel D sperrt, auch wenn das Gerät steuern dürfte; ohne Steuerrecht entfällt die Taste ohnehin', () => {
    const beendet = spiel('m12', false, { server: 3_000 });
    expect(folgespielAmFeld(ELF, [beendet])).toBe(true);
    expect(fortsetzenMoeglich(BEENDET, { kannSteuern: true, endstandSteht: true, folgespielAmFeld: folgespielAmFeld(ELF, [beendet]) })).toBe(false);
    expect(fortsetzenMoeglich(BEENDET, { kannSteuern: false, endstandSteht: true, folgespielAmFeld: folgespielAmFeld(ELF, [beendet]) })).toBe(false);
  });
});

describe('@AP-015 Z. 7 und 8 Folgespiel desselben Felds beim „Spiel fortsetzen“', () => {
  it('[App] @AP-015 Z. 7 nach 20 Sekunden von Hand abgepfiffen, auf demselben Feld nach Spiel 11 angepfiffen (Olli): „Spiel fortsetzen“ nicht mehr angeboten', () => {
    expect(angeboten(ELF, [spiel('m12', true, { server: 3_000 })])).toBe(false);
  });

  it('[App] @AP-015 Z. 8 nach 20 Sekunden von Hand abgepfiffen, ein älteres Spiel 9 desselben Felds hängt (Olli): „Spiel fortsetzen“ bleibt erreichbar', () => {
    expect(angeboten(ELF, [spiel('m09', true, { server: 1_000 })])).toBe(true);
  });
});
