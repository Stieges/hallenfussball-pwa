/**
 * Lage eines Turniers und Zählbeginn je Zeilenart (@VS-029, @VS-035, Frage 4 des Plans).
 * Der Zählbeginn steht als Tabelle, nicht als verstreute `if`.
 */
import type { Lage, TurnierSicht, ZeilenArt } from './zeile';

const TAG_MS = 86_400_000;

/** `JJJJ-MM-TT` der Zeit in der Zeitzone des Turniers. */
function ortsdatum(jetzt: Date, zeitzone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zeitzone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(jetzt);
}

/** Entwurf, fertig vor dem Vortag, Vortag, Turniertag oder vorbei. Zeit und Zeitzone werden eingereicht. */
export function bestimmeLage(turnier: TurnierSicht, jetzt: Date, zeitzone: string): Lage {
  if (turnier.beendet) {return 'vorbei';}
  if (!turnier.fertiggestellt) {return 'entwurf';}
  if (turnier.datum === null) {return 'fertigVorTag';}
  const tage = Math.round((Date.parse(turnier.datum) - Date.parse(ortsdatum(jetzt, zeitzone))) / TAG_MS);
  if (tage < 0) {return 'vorbei';}
  if (tage === 0) {return 'turniertag';}
  if (tage === 1) {return 'vortag';}
  return 'fertigVorTag';
}

export type Zaehlbeginn = 'keine' | 'hinweis' | 'zaehlt';

const LAGEN: readonly Lage[] = ['entwurf', 'fertigVorTag', 'vortag', 'turniertag', 'vorbei'];

/** Zählbeginn je Art und Lage, für ein Turnier mit Konto. Reihenfolge der Spalten wie `LAGEN`. */
const ZAEHLBEGINN_MIT_KONTO: Record<ZeilenArt, readonly Zaehlbeginn[]> = {
  //                      entwurf  fertigVorTag  vortag     turniertag  vorbei
  pflichtangabe: ['zaehlt', 'zaehlt', 'zaehlt', 'zaehlt', 'keine'],
  teamname: ['zaehlt', 'zaehlt', 'zaehlt', 'zaehlt', 'keine'],
  trikotfarben: ['zaehlt', 'zaehlt', 'zaehlt', 'zaehlt', 'keine'],
  unversendet: ['zaehlt', 'zaehlt', 'zaehlt', 'zaehlt', 'keine'],
  // Zuteilung der Helfer: ab dem Fertigstellen (@VS-035)
  onlineGeteilt: ['keine', 'zaehlt', 'zaehlt', 'zaehlt', 'keine'],
  feldOhneHelfer: ['keine', 'zaehlt', 'zaehlt', 'zaehlt', 'keine'],
  anfrageWartet: ['keine', 'zaehlt', 'zaehlt', 'zaehlt', 'keine'],
  // Geräte melden sich erst in der Halle: davor Hinweis, am Turniertag zählt es (@VS-035)
  bildschirm: ['keine', 'hinweis', 'hinweis', 'zaehlt', 'keine'],
  lautsprecher: ['keine', 'hinweis', 'hinweis', 'zaehlt', 'keine'],
  helferHandy: ['keine', 'hinweis', 'hinweis', 'zaehlt', 'keine'],
  testton: ['keine', 'keine', 'keine', 'zaehlt', 'keine'],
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

/** Wann eine Zeile der Art in der Lage auftaucht und ob sie zählt. Gast: „online geteilt“ nur als Hinweis (@VS-030). */
export function zaehlbeginn(art: ZeilenArt, lage: Lage, gast: boolean): Zaehlbeginn {
  const mitKonto = ZAEHLBEGINN_MIT_KONTO[art][LAGEN.indexOf(lage)] ?? 'keine';
  if (!gast) {return mitKonto;}
  if (NUR_MIT_KONTO.has(art)) {return 'keine';}
  if (art === 'onlineGeteilt') {return mitKonto === 'keine' ? 'keine' : 'hinweis';}
  return mitKonto;
}

/** Wo die Zahl steht: Karte auf der Startseite bis zum Vortag, Zahl oben in der Übersicht am Vortag (@VS-029, @VS-038). */
export function anzeigeFuerLage(lage: Lage): { karte: boolean; zahlOben: boolean } {
  return { karte: lage === 'entwurf' || lage === 'fertigVorTag' || lage === 'vortag', zahlOben: lage === 'vortag' };
}
