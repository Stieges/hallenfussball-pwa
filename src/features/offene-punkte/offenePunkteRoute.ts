/**
 * Adresse der Ansicht „Offene Punkte“ (@TM-110, URL-ROUTING „Query-Parameter“): der Zustand steht in der Adresse, Zurück schließt die Ansicht,
 * Neuladen behält sie. Rein, ohne React.
 * - `?offen=1` öffnet die Ansicht (Spielplan, Live und Cockpit gleichermaßen).
 * - `&abschnitt=festlegen|klaeren|konflikte|folgen` springt zu einem Abschnitt, `&hinweis=<id>` hebt einen Folgen-Hinweis hervor,
 *   `&konflikt=<id>` eine Klärung (@LZ-102; nicht `klaerung`, das ist die alte Adresse der Klärungsliste). Sprünge aus dem Abschluss.
 * - Alte Adressen `?klaerung=1` und `?folgen=1[&hinweis=<id>]` (vor dem 18.12.) werden auf die neuen umgeschrieben.
 */
export const OFFENE_PUNKTE_PARAM = 'offen';
export const ABSCHNITT_PARAM = 'abschnitt';
export const HINWEIS_PARAM = 'hinweis';
export const KONFLIKT_PARAM = 'konflikt';
const ALT_KLAERUNG_PARAM = 'klaerung';
const ALT_FOLGEN_PARAM = 'folgen';

export type Abschnitt = 'festlegen' | 'klaeren' | 'konflikte' | 'folgen';

export function leseAbschnitt(params: URLSearchParams): Abschnitt | undefined {
  const wert = params.get(ABSCHNITT_PARAM);
  return wert === 'festlegen' || wert === 'klaeren' || wert === 'konflikte' || wert === 'folgen' ? wert : undefined;
}

const leseNummer = (params: URLSearchParams, name: string): number | undefined => {
  const nummer = Number(params.get(name));
  return Number.isInteger(nummer) && nummer > 0 ? nummer : undefined;
};

export const leseHinweis = (params: URLSearchParams): number | undefined => leseNummer(params, HINWEIS_PARAM);
export const leseKonflikt = (params: URLSearchParams): number | undefined => leseNummer(params, KONFLIKT_PARAM);

/** Suchteil (ohne `?`) für ein Sprungziel, z. B. aus dem Abschluss: `offen=1&abschnitt=folgen&hinweis=4`. */
export function offenePunkteSuche(ziel: { abschnitt?: Abschnitt; hinweis?: number; konflikt?: number } = {}): string {
  const teile = [`${OFFENE_PUNKTE_PARAM}=1`];
  if (ziel.abschnitt !== undefined) {
    teile.push(`${ABSCHNITT_PARAM}=${ziel.abschnitt}`);
  }
  if (ziel.hinweis !== undefined) {
    teile.push(`${HINWEIS_PARAM}=${ziel.hinweis}`);
  }
  if (ziel.konflikt !== undefined) {
    teile.push(`${KONFLIKT_PARAM}=${ziel.konflikt}`);
  }
  return teile.join('&');
}

/** Öffnet die Ansicht (ohne Sprungziel) in einer Kopie der Parameter. */
export function mitOffenePunkte(params: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(params);
  next.set(OFFENE_PUNKTE_PARAM, '1');
  next.delete(ABSCHNITT_PARAM);
  next.delete(HINWEIS_PARAM);
  next.delete(KONFLIKT_PARAM);
  return next;
}

/** Schließt die Ansicht und räumt ihre Sprungziele weg. */
export function ohneOffenePunkte(params: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(params);
  next.delete(OFFENE_PUNKTE_PARAM);
  next.delete(ABSCHNITT_PARAM);
  next.delete(HINWEIS_PARAM);
  next.delete(KONFLIKT_PARAM);
  return next;
}

/** Springt zu einem Abschnitt; ein früheres Hinweis-Ziel entfällt. */
export function mitAbschnitt(params: URLSearchParams, abschnitt: Abschnitt): URLSearchParams {
  const next = new URLSearchParams(params);
  next.set(OFFENE_PUNKTE_PARAM, '1');
  next.set(ABSCHNITT_PARAM, abschnitt);
  next.delete(HINWEIS_PARAM);
  next.delete(KONFLIKT_PARAM);
  return next;
}

/** Alte Adresse (`?klaerung=1`, `?folgen=1`) → neue; `null`, wenn nichts umzuschreiben ist. */
export function migriereAlteParameter(params: URLSearchParams): URLSearchParams | null {
  const folgen = params.get(ALT_FOLGEN_PARAM) === '1';
  const klaerung = params.get(ALT_KLAERUNG_PARAM) === '1';
  if (!folgen && !klaerung) {
    return null;
  }
  const next = new URLSearchParams(params);
  next.delete(ALT_FOLGEN_PARAM);
  next.delete(ALT_KLAERUNG_PARAM);
  next.set(OFFENE_PUNKTE_PARAM, '1');
  next.set(ABSCHNITT_PARAM, folgen ? 'folgen' : 'klaeren');
  return next;
}
