/**
 * Lage eines Turniers und Zählbeginn je Zeilenart (@VS-029, @VS-035, Frage 4 des Plans).
 * Die Lage hat zwei Achsen: Status (Entwurf, fertig, beendet) und Tag (Abstand zum Turniertag).
 * Der Zählbeginn steht als Tabelle, nicht als verstreute `if`.
 */
import { localDateIso } from '../../view/time';
import type { Lage, TurnierSicht, TurnierStatus, TurnierTag, ZeilenArt } from './zeile';

const TAG_MS = 86_400_000;
const ISO_TAG = /^\d{4}-\d{2}-\d{2}/;

function tagVon(datum: string | null, jetzt: Date, zeitzone: string): TurnierTag {
  const tag = datum?.match(ISO_TAG)?.[0];
  if (!tag) {
    return 'vorher';
  }
  const tage = Math.round((Date.parse(tag) - Date.parse(localDateIso(jetzt, zeitzone))) / TAG_MS);
  if (tage < 0) {
    return 'danach';
  }
  if (tage === 0) {
    return 'turniertag';
  }
  return tage === 1 ? 'vortag' : 'vorher';
}

/**
 * Tag `danach`: der Turniertag ist vorbei. Ist das Turnier noch nicht als beendet markiert (z. B. über Mitternacht),
 * behält es seine Turnier- und Helfer-Zeilen, die Geräte-Zeilen entfallen um 0 Uhr, und die Karte zeigt nichts mehr.
 *
 * Status aus dem Turnier, Tag aus Datum und eingereichter Zeit in Turnier-Ortszeit.
 */
export function bestimmeLage(turnier: TurnierSicht, jetzt: Date, zeitzone: string): Lage {
  const status: TurnierStatus = turnier.beendet ? 'beendet' : turnier.fertiggestellt ? 'fertig' : 'entwurf';
  return { status, tag: tagVon(turnier.datum, jetzt, zeitzone) };
}

export type Zaehlbeginn = 'keine' | 'hinweis' | 'zaehlt';

type NachStatus = Readonly<Record<TurnierStatus, Zaehlbeginn>>;
type NachTag = Readonly<Record<TurnierTag, Zaehlbeginn>>;

const IMMER: NachStatus = { entwurf: 'zaehlt', fertig: 'zaehlt', beendet: 'zaehlt' };
const BIS_BEENDET: NachStatus = { entwurf: 'zaehlt', fertig: 'zaehlt', beendet: 'keine' };
const AB_FERTIG: NachStatus = { entwurf: 'keine', fertig: 'zaehlt', beendet: 'keine' };

/** Arten, die am Status hängen, für ein Turnier mit Konto. Helfer-Zuteilung zählt ab dem Fertigstellen (@VS-035). */
const NACH_STATUS: Partial<Record<ZeilenArt, NachStatus>> = {
  pflichtangabe: BIS_BEENDET,
  teamname: BIS_BEENDET,
  trikotfarben: BIS_BEENDET,
  // Datenrisiko: nach dem Finale ist dies der wichtigste Hinweis; die Zeile zählt nie in der Zahl für alle (H3).
  unversendet: IMMER,
  onlineGeteilt: AB_FERTIG,
  feldOhneHelfer: AB_FERTIG,
  anfrageWartet: AB_FERTIG,
};

const GERAET: NachTag = { vorher: 'hinweis', vortag: 'hinweis', turniertag: 'zaehlt', danach: 'keine' };

/** Geräte melden sich erst in der Halle: davor Hinweis, am Turniertag zählt es; sie hängen nur am Tag (@VS-035). */
const NACH_TAG: Partial<Record<ZeilenArt, NachTag>> = {
  bildschirm: GERAET,
  lautsprecher: GERAET,
  helferHandy: GERAET,
  testton: { vorher: 'keine', vortag: 'keine', turniertag: 'zaehlt', danach: 'keine' },
};

/** Arten, die es ohne Konto nie gibt (@VS-022 „nie im Gast-Turnier“, @VS-035). */
const NUR_MIT_KONTO: ReadonlySet<ZeilenArt> = new Set([
  'feldOhneHelfer',
  'anfrageWartet',
  'bildschirm',
  'lautsprecher',
  'helferHandy',
  'testton',
]);

/** Wann eine Zeile der Art in der Lage auftaucht und ob sie zählt. Gast: „online geteilt“ ab dem Anlegen als Hinweis (@VS-030). */
export function zaehlbeginn(art: ZeilenArt, lage: Lage, gast: boolean): Zaehlbeginn {
  if (gast && NUR_MIT_KONTO.has(art)) {
    return 'keine';
  }
  if (gast && art === 'onlineGeteilt') {
    return lage.status === 'beendet' ? 'keine' : 'hinweis';
  }
  const status = NACH_STATUS[art];
  if (status) {
    return status[lage.status];
  }
  return lage.status === 'beendet' ? 'keine' : (NACH_TAG[art]?.[lage.tag] ?? 'keine');
}

/** Wo die Zahl steht: Karte auf der Startseite bis zum Vortag, Zahl oben in der Übersicht am Vortag (@VS-029, @VS-038). Nur der Tag zählt. */
export function anzeigeFuerLage(lage: Lage): { karte: boolean; zahlOben: boolean } {
  return { karte: lage.tag === 'vorher' || lage.tag === 'vortag', zahlOben: lage.tag === 'vortag' };
}
