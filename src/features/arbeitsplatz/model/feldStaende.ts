/**
 * Stand und Restzeit je Feld für den Feld-Umschalter (@AB-034; rein, ohne React).
 * Ein Feld „läuft“, wenn dort ein Spiel läuft oder ruht (`laeuftOderRuht`, dieselbe Regel wie bei `felderLage`); sonst steht dort nur
 * „zwischen den Spielen“, nie „0 : 0“ oder „00:00“ (@AB-045). Die Restzeit ist immer Abschnittslänge minus gespielte Zeit, auch wenn die Uhr
 * des Turniers vorwärts zählt; ist die Engine-Sicht des Geräts noch nicht da, steht keine Zahl (`rest: null`), nie eine erfundene.
 * Die Restzeit kommt aus derselben Regel wie die Tafel (`getClockDisplay`, in der Pause die Restzeit der Pause), damit beide dieselbe Zahl zeigen (Plan R-5).
 */
import { getClockDisplay, type ClockMode } from '../../../core/match/clockDisplay';
import { formatUhr } from '../../../components/live-cockpit/model/toScoreboardModel';
import type { FeldLage } from './leerHinweis';

export interface FeldStand {
  feld: number;
  laeuft: boolean;
  /** Stand vom Gerät; `null`, wenn auf dem Feld kein Spiel läuft. */
  tore: { heim: number; gast: number } | null;
  /** „4:10“; `null`, wenn kein Spiel läuft oder die Engine-Sicht noch fehlt. */
  rest: string | null;
}

export interface SpielMomentaufnahme {
  tore: { heim: number; gast: number };
  /** Abschnittslänge und gespielte Zeit im Abschnitt in ms; `null`, solange die Engine-Sicht des Geräts fehlt. */
  uhr: {
    limitMs: number;
    gespieltMs: number;
    abschnitt?: number;
    abschnitte?: number;
    verlaengerung?: boolean;
    /** Restzeit der Abschnittspause in ms; `null` oder fehlend außerhalb der Pause. */
    pauseRestMs?: number | null;
  } | null;
}

export interface UhrRegeln {
  uhrArt?: ClockMode;
  schlussphaseMinuten?: number;
}

function restVon(uhr: NonNullable<SpielMomentaufnahme['uhr']>, regeln: UhrRegeln): string {
  if (uhr.pauseRestMs !== null && uhr.pauseRestMs !== undefined) { return formatUhr(uhr.pauseRestMs / 1000); }
  const anzeige = getClockDisplay({
    gespielt: uhr.gespieltMs / 1000, abschnittSekunden: uhr.limitMs / 1000, uhrArt: regeln.uhrArt, angehalten: false,
    schlussphaseMinuten: regeln.schlussphaseMinuten, abschnitt: uhr.abschnitt, abschnitteGesamt: uhr.abschnitte, verlaengerung: uhr.verlaengerung,
  });
  return formatUhr(anzeige.restSekunden);
}

export function feldStaende(lage: readonly FeldLage[], aufnahme: (spielId: string) => SpielMomentaufnahme | undefined, regeln: UhrRegeln = {}): FeldStand[] {
  return lage.map((f) => {
    const spiel = f.laufend?.spielId === undefined ? undefined : aufnahme(f.laufend.spielId);
    if (f.laufend === null || spiel === undefined) {
      return { feld: f.feld, laeuft: f.laufend !== null, tore: null, rest: null };
    }
    return {
      feld: f.feld,
      laeuft: true,
      tore: spiel.tore,
      rest: spiel.uhr === null ? null : restVon(spiel.uhr, regeln),
    };
  });
}
