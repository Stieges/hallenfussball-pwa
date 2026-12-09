/**
 * Lage der Felder aus Turnierspielen und Engine-Stand (rein, ohne React): welches Spiel läuft, wie viele sind noch offen.
 * Grundlage für „Feld beim Öffnen“ (@AB-036, nur Felder mit laufendem Spiel) und für den Hinweis „Feld fertig, anderes läuft“ (@AB-070).
 * „Läuft“ ist `laeuftOderRuht` (PR #633; Review PR #636 K-7): ein angehaltenes Spiel zählt als laufend, es gibt eine Regel.
 */
import { laeuftOderRuht } from '../../../core/models/feldAnpfiff';
import { nextCandidateOf, openMatchesInPlayOrder } from '../../../core/models/nextMatch';
import type { Match } from '../../../types/tournament';
import type { FeldLage } from './leerHinweis';

export type SpielStatusQuelle = (matchId: string) => string | undefined;

export function felderLage(matches: readonly Match[], anzahlFelder: number, liveStatus: SpielStatusQuelle): FeldLage[] {
  const anzahl = Math.max(1, anzahlFelder);
  return Array.from({ length: anzahl }, (_, i) => {
    const feld = i + 1;
    const jeFeld = matches.filter((m) => m.field === feld);
    // Beendet gilt auch, wenn nur die Engine-Sicht des Geräts „beendet“ sagt (der Turnierstatus zieht nach)
    const offen = openMatchesInPlayOrder(jeFeld.map(nextCandidateOf), feld).filter((m) => liveStatus(m.id) !== 'FINISHED').length;
    const laufendes = jeFeld.find((m) => laeuftOderRuht({ liveStatus: liveStatus(m.id), kopieStatus: m.matchStatus }));
    return {
      feld,
      offen,
      laufend: laufendes === undefined ? null : { nummer: laufendes.matchNumber ?? 0, anpfiffMs: laufendes.scheduledTime?.getTime() ?? Number.POSITIVE_INFINITY },
    };
  });
}

/** Felder, auf denen ein Spiel läuft oder ruht (Eingabe von `feldBeimOeffnen`). */
export function felderMitLaufendemSpiel(lage: readonly FeldLage[]): number[] {
  return lage.filter((f) => f.laufend !== null).map((f) => f.feld);
}
