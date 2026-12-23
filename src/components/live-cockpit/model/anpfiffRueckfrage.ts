/**
 * Rückfrage vor dem Anpfiff (@SL-290, @SL-291). Rein, ohne React.
 *
 * Gefragt wird, wenn auf demselben Feld ein ANDERES Spiel angepfiffen und nicht beendet ist (läuft, Halbzeit oder pausiert) und nicht
 * ausgefallen ist. Anders als „hängend“ (`haengend.ts`, „später angepfiffen“): das Zielspiel ist noch nicht angepfiffen, ein Vergleich mit
 * ihm gibt es nicht. Stehen mehrere offen, nennt die Frage das zuletzt angepfiffene; sind die Anpfiffe nicht gleichartig vergleichbar, das
 * frühere in der Spielfolge.
 */
import { spaeterAngepfiffen, type FeldSpiel } from './fortsetzen';

export function offenesSpielVorAnpfiff(zielId: string, feld: readonly FeldSpiel[]): FeldSpiel | null {
  const offene = feld.filter((s) => s.id !== zielId && s.laeuft && s.ausgefallen !== true);
  return offene.reduce<FeldSpiel | null>((best, s) => (best === null || spaeterAngepfiffen(best, s) === true ? s : best), null);
}
