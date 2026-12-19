/**
 * Lockerer Übersetzer für Stellen, deren Schlüssel erst zur Laufzeit feststehen (dynamische Schlüssel,
 * Hilfsfunktionen, die `t` als Parameter nehmen).
 *
 * Seit i18next 27 ist `TFunction` streng typisiert (Optionen sind Pflicht, sobald ein Text Variablen hat) und lässt
 * sich nicht mehr an selbst gebaute Funktionstypen wie `(key: string) => string` zuweisen. Dieser Adapter nimmt das
 * echte `t` und gibt eine schmale Funktion zurück, an der Aufrufer ihre Schlüssel-Typen (`BadgeKey` …) selbst eng halten.
 * Zur Laufzeit ist es derselbe Aufruf.
 */
import type { Namespace, TFunction } from 'i18next';

export type LooseTranslate = (key: string, options?: Record<string, unknown>) => string;

export function toLooseTranslate<Ns extends Namespace>(t: TFunction<Ns>): LooseTranslate {
  return (key, options) => String(t(key as never, options as never));
}
