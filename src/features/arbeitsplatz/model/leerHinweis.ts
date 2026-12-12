/**
 * Was die Mitte sagt, wenn auf dem gezeigten Feld kein Spiel mehr steht (rein, ohne React): @AB-070, @AB-072, @AB-073 (Feld fertig,
 * auf einem anderen läuft noch eins), @AB-071 (Gegenfall: nirgends läuft eins), @AB-045 Zeile 1 („Auf Feld 2 steht kein Spiel an“).
 *
 * Gewählt wird nur der Hinweis; Wortlaut und Tasten setzt die Ansicht. „Läuft“ zählt ab dem Anpfiff einschließlich einer Pause
 * (`laeuftOderRuht`, eine Regel mit „Nächstes Spiel“ und „Spiel fortsetzen“); das längste Spiel hat den frühesten Anpfiff,
 * bei gleicher Anpfiffzeit gilt das Feld mit der kleineren Nummer (Vorschlag im Record, @AB-072).
 */

export interface FeldLage {
  /** Nummer des Felds (1-basiert). */
  feld: number;
  /** Spiele des Felds, die noch nicht beendet sind (laufende eingeschlossen). */
  offen: number;
  /** Das Spiel, das auf dem Feld läuft oder ruht; `null`, wenn keins. */
  laufend: { nummer: number; anpfiffMs: number; /** Kennung des Spiels (für den Stand im Feld-Umschalter). */ spielId?: string } | null;
}

export interface LaufendesSpiel {
  feld: number;
  nummer: number;
}

export type LeerHinweis =
  /** @AB-070/@AB-072: dieses Feld ist fertig, auf einem anderen läuft noch ein Spiel. `mitTaste: false` (@AB-073): nur der Satz „… läuft noch Spiel …“, ohne Taste, ohne erste Satzhälfte und ohne die übrigen Felder. */
  | { art: 'andereLaeuft'; haupt: LaufendesSpiel; weitere: readonly LaufendesSpiel[]; mitTaste: boolean }
  /** @AB-045 Zeile 1, @AB-071 Zeile 1: auf dem Feld steht kein Spiel an, nirgends läuft eins, im Turnier steht noch etwas an. */
  | { art: 'keinSpielAnFeld' }
  /** @AB-071 Zeile 2, @AB-020 Zeile 3: im ganzen Turnier steht kein Spiel mehr an. */
  | { art: 'keinSpielMehr' };

export interface LeerEingabe {
  /** Das gezeigte Feld. */
  feld: number;
  felder: readonly FeldLage[];
  /** Wer nur einem Feld zugeteilt ist (@AB-073): nur der Satz „… läuft noch Spiel …“, ohne Taste und ohne ersten Satz. */
  nurEigenesFeld?: boolean;
}

/** Früher angepfiffen zuerst; bei gleicher Anpfiffzeit das kleinere Feld. */
function nachLaufzeit(a: FeldLage & { laufend: NonNullable<FeldLage['laufend']> }, b: FeldLage & { laufend: NonNullable<FeldLage['laufend']> }): number {
  return a.laufend.anpfiffMs - b.laufend.anpfiffMs || a.feld - b.feld;
}

export function leerHinweis({ feld, felder, nurEigenesFeld = false }: LeerEingabe): LeerHinweis {
  // Auf dem gezeigten Feld stehen noch Spiele an (@AB-071 Zeile 3, zwischen zwei Spielen): „alle Spiele beendet“ und „läuft noch“ wären falsch.
  // Im Regelfall zeigt die Mitte dann den Stand des letzten Spiels (@AP-047, `useFieldMatchSelection`); kommt es trotzdem hierher,
  // gilt neutral der Hinweis aus @AB-045 – ein eigener Satz steht in keinem Szenario (Review PR #646 N2).
  if (felder.some((f) => f.feld === feld && f.offen > 0)) {
    return { art: 'keinSpielAnFeld' };
  }
  const andere = felder
    .filter((f): f is FeldLage & { laufend: NonNullable<FeldLage['laufend']> } => f.feld !== feld && f.laufend !== null)
    .sort(nachLaufzeit);
  const [erstes, ...rest] = andere;
  if (erstes !== undefined) {
    return {
      art: 'andereLaeuft',
      haupt: { feld: erstes.feld, nummer: erstes.laufend.nummer },
      weitere: rest.map((f) => ({ feld: f.feld, nummer: f.laufend.nummer })),
      mitTaste: !nurEigenesFeld,
    };
  }
  return felder.some((f) => f.offen > 0) ? { art: 'keinSpielAnFeld' } : { art: 'keinSpielMehr' };
}
