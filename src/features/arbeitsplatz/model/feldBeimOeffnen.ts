/**
 * Welches Feld zeigt der Arbeitsplatz beim Öffnen? (@AB-036, rein, ohne React.)
 * Reihenfolge: Adresse (`f`), sonst ein laufendes Spiel (bei mehreren das zuletzt gesehene Feld, sonst das kleinste), sonst Feld 1.
 * Liest `f` selbst und importiert nicht `useFieldMatchSelection`.
 */

export interface FeldBeimOeffnenEingabe {
  anzahlFelder: number;
  /** Rohwert von `?f=` oder `null`, wenn die Adresse kein Feld nennt. */
  adresseFeld: string | null;
  /** Felder (1-basiert), auf denen ein Spiel läuft. */
  felderMitLaufendemSpiel: readonly number[];
  /** Das Feld, das diese Leitung auf diesem Gerät zuletzt gesehen hat. */
  zuletztGesehen: number | null;
}

function gueltigesFeld(wert: number | null, anzahlFelder: number): wert is number {
  return wert !== null && Number.isInteger(wert) && wert >= 1 && wert <= Math.max(1, anzahlFelder);
}

export function feldBeimOeffnen(eingabe: FeldBeimOeffnenEingabe): number {
  const { anzahlFelder, adresseFeld, felderMitLaufendemSpiel, zuletztGesehen } = eingabe;
  const ausAdresse = adresseFeld === null || adresseFeld.trim() === '' ? null : Number(adresseFeld);
  if (gueltigesFeld(ausAdresse, anzahlFelder)) {
    return ausAdresse;
  }
  const laufend = felderMitLaufendemSpiel.filter((feld) => gueltigesFeld(feld, anzahlFelder)).sort((a, b) => a - b);
  const [erstes] = laufend;
  if (erstes === undefined) {
    return 1;
  }
  return zuletztGesehen !== null && laufend.includes(zuletztGesehen) ? zuletztGesehen : erstes;
}
