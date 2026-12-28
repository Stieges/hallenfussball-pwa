/**
 * Hängendes Spiel (@SL-264, @SL-276; Plan Spiel fortsetzen, PR-8). Rein, ohne React.
 *
 * Ein Spiel „hängt“, wenn es angepfiffen und nicht beendet ist (läuft oder ruht) UND auf demselben Feld ein anderes, nicht ausgefallenes
 * Spiel SPÄTER angepfiffen wurde. Kennt das Gerät die Anpfiffe beider Spiele aus ihren Einträgen (`MATCH_START`), zählen diese (sie sagen, wann wirklich
 * angepfiffen wurde), sonst die Zeiten des Servers. Ist der Anpfiff nicht gleichartig vergleichbar (ein Anpfiff unbekannt oder Mischfall der Quellen, N5),
 * hängt kein Spiel: lieber keine Zeile als eine falsche – anders als Regel D (`folgespielAmFeld`), die dann vorsichtig sperrt.
 * Ein verspätet angekommener Anpfiff (das Spiel endete vor ihm) zählt nicht als „später“ (@SL-295); Regel D bleibt bei der Zeit des Servers.
 * Ein pausiertes Spiel, nach dem nichts angepfiffen wurde (Verletzungspause), hängt nie: es ist das Spiel, das auf dem Feld geleitet wird.
 */
import { anpfiffBrauchbar } from '../../../core/models/feldAnpfiff';
import { spaeterAngepfiffen, type FeldSpiel } from './fortsetzen';

/** Ein hängendes Spiel für die Zeile (@SL-264). */
export interface HaengendesSpiel {
  id: string;
  /** Spielnummer, wie sie im Spielplan steht. */
  nummer: number;
}

/** Rückweg zum geleiteten Spiel, solange ein hängendes zur Ansicht offen ist (@SL-277). */
export interface RueckwegZumLaufenden {
  nummer: number;
  onZurueck(): void;
}

const imSpiel = (s: FeldSpiel): boolean => s.ausgefallen !== true;

const fuerVergleich = (feld: readonly FeldSpiel[]): FeldSpiel[] =>
  feld.map((s) => ({ ...s, actualStart: anpfiffBrauchbar(s.actualStart, s.abgepfiffenAm) }));

/** Wie `spaeterAngepfiffen`, aber nur für „hängt“: zuerst die Anpfiffe aus den Einträgen beider Spiele (@SL-295). Regel D bleibt bei der Serverzeit. */
function wirklichSpaeter(dieses: FeldSpiel, andere: FeldSpiel): boolean | null {
  if (dieses.angepfiffenAm !== null && andere.angepfiffenAm !== null) { return andere.angepfiffenAm > dieses.angepfiffenAm; }
  return spaeterAngepfiffen(dieses, andere);
}

/** Die hängenden Spiele des Felds (in der Reihenfolge der Eingabe). */
export function haengendeSpiele(eingabe: readonly FeldSpiel[]): FeldSpiel[] {
  const feld = fuerVergleich(eingabe);
  return feld.filter((x) => x.laeuft && imSpiel(x) && feld.some((a) => a.id !== x.id && imSpiel(a) && wirklichSpaeter(x, a) === true));
}

/**
 * Das Spiel, das das Cockpit bei hängenden Spielen zeigt (@SL-276): das jüngste, das nach einem hängenden angepfiffen wurde – ob es läuft
 * oder schon beendet ist (dann bleibt „Spiel fortsetzen“ erreichbar, Entscheidung D). `null`, wenn nichts hängt.
 */
export function anzeigeSpielBeiHaengend(eingabe: readonly FeldSpiel[]): FeldSpiel | null {
  const feld = fuerVergleich(eingabe);
  const haengend = haengendeSpiele(eingabe);
  if (haengend.length === 0) { return null; }
  const ids = new Set(haengend.map((h) => h.id));
  const spaeter = feld.filter((a) => imSpiel(a) && !ids.has(a.id) && haengend.some((h) => wirklichSpaeter(h, a) === true));
  return spaeter.reduce<FeldSpiel | null>((best, a) => (best === null || wirklichSpaeter(best, a) === true ? a : best), null);
}
