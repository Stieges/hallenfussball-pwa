/**
 * Adresse des Dialogs „Weiterkommen festlegen“ (URL-ROUTING „Query-Parameter“): `?weiterkommen=<Spiel>` in Spielplan und
 * Live. Zurück schließt, Neuladen behält. Rein, ohne React.
 */
export const ADVANCEMENT_PARAM = 'weiterkommen';

/** Sprungziel z. B. aus der Abschluss-Liste (ohne `?`). */
export const advancementSearch = (matchId: string): string => `${ADVANCEMENT_PARAM}=${encodeURIComponent(matchId)}`;

export function withAdvancementDialog(params: URLSearchParams, matchId: string): URLSearchParams {
  const next = new URLSearchParams(params);
  next.set(ADVANCEMENT_PARAM, matchId);
  return next;
}

export function withoutAdvancementDialog(params: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(params);
  next.delete(ADVANCEMENT_PARAM);
  return next;
}
