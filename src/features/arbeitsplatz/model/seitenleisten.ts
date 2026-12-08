/**
 * Seitenleisten des Arbeitsplatzes: Zustand und Übergänge (rein, ohne React).
 * @AB-011 Eine Seitenleiste klappt nie von selbst auf; @AB-012 "Vollbild" klappt beide weg und wieder auf;
 * @AB-013 eine aufgeklappte Leiste bleibt offen, bis sie wieder eingeklappt wird.
 */

/** `true` = die Seitenleiste ist offen. */
export interface SeitenleistenZustand {
  links: boolean;
  rechts: boolean;
}

/** Ereignisse, die nie eine Leiste aufklappen (@AB-011): sie ändern höchstens Zähler oder Warnzeichen am Symbol. */
export type SeitenleistenEreignis =
  | { art: 'helferAnfrage' }
  | { art: 'bildschirmVerbindungVerloren' }
  | { art: 'torAufZweitemGeraet' }
  | { art: 'spielAbgepfiffen' };

/** Eingaben der Leitung: eine Leiste umklappen oder "Vollbild". */
export type SeitenleistenTipp = { art: 'linksUmklappen' } | { art: 'rechtsUmklappen' } | { art: 'vollbild' };

export type SeitenleistenAktion = SeitenleistenTipp | SeitenleistenEreignis;

/**
 * "Vollbild" (@AB-012): ist mindestens eine Leiste offen, klappen beide ein; sind beide zu, klappen beide auf
 * (Vorschlag im Record: nicht den früheren Einzelzustand wiederherstellen).
 */
export function seitenleistenNach(zustand: SeitenleistenZustand, aktion: SeitenleistenAktion): SeitenleistenZustand {
  switch (aktion.art) {
    case 'linksUmklappen':
      return { ...zustand, links: !zustand.links };
    case 'rechtsUmklappen':
      return { ...zustand, rechts: !zustand.rechts };
    case 'vollbild': {
      const aufklappen = !zustand.links && !zustand.rechts;
      return { links: aufklappen, rechts: aufklappen };
    }
    case 'helferAnfrage':
    case 'bildschirmVerbindungVerloren':
    case 'torAufZweitemGeraet':
    case 'spielAbgepfiffen':
      return zustand;
  }
}
