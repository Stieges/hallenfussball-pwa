/**
 * Paarungstabellen der Anforderung „Finalrunde je Gruppenzahl“ (Record Turniermodi, entschieden 2026-12-24), wörtlich
 * abgeschrieben (B1.2). Sie sind die Prüfgrundlage der Setzregel und werden nie an die Rechnung angepasst.
 *
 * Schreibweise: „1A“ = Erster Gruppe A; „Z:…“ = Zuteilplatz mit dem Wortlaut der Tabelle. `from` nennt die Gruppen,
 * aus denen die weiterkommenden besten Zweiten bzw. Dritten kommen; `matches` enthält die Spiele, die die Falltabelle
 * nennt (die übrigen sind feste Spiele der Vorlage). Zeilen wie „A, B oder C“ stehen je Gruppe einzeln da, „der beste
 * Zweite“ als Zweiter dieser Gruppe.
 */

export interface PrintedTemplate {
  groups: number;
  field: 2 | 4 | 8 | 16;
  matches: ReadonlyArray<readonly [name: string, home: string, away: string]>;
}

export interface PrintedCase {
  groups: number;
  field: 2 | 4 | 8 | 16;
  from: string;
  matches: readonly string[];
}

export const PRINTED_TEMPLATES: readonly PrintedTemplate[] = [
  {
    groups: 2, field: 2, matches: [
      ['Finale', '1A', '1B'],
    ],
  },
  {
    groups: 2, field: 4, matches: [
      ['HF1', '1A', '2B'],
      ['HF2', '1B', '2A'],
    ],
  },
  {
    groups: 2, field: 8, matches: [
      ['VF1', '1A', '4B'],
      ['VF2', '2B', '3A'],
      ['VF3', '1B', '4A'],
      ['VF4', '2A', '3B'],
    ],
  },
  {
    groups: 3, field: 4, matches: [
      ['HF1', '1A', 'Z:1C oder bester Zweiter'],
      ['HF2', '1B', 'Z:1C oder bester Zweiter'],
    ],
  },
  {
    groups: 3, field: 8, matches: [
      ['VF1', '1A', 'Z:bester Dritter'],
      ['VF2', '1B', '2C'],
      ['VF3', '1C', 'Z:bester Dritter'],
      ['VF4', '2A', '2B'],
    ],
  },
  {
    groups: 4, field: 4, matches: [
      ['HF1', '1A', '1B'],
      ['HF2', '1C', '1D'],
    ],
  },
  {
    groups: 4, field: 8, matches: [
      ['VF1', '1A', '2B'],
      ['VF2', '1C', '2D'],
      ['VF3', '1B', '2A'],
      ['VF4', '1D', '2C'],
    ],
  },
  {
    groups: 5, field: 8, matches: [
      ['VF1', '1A', 'Z:bester Zweiter'],
      ['VF2', 'Z:1B oder 1E', 'Z:1D, 1E oder bester Zweiter'],
      ['VF3', '1C', 'Z:bester Zweiter'],
      ['VF4', 'Z:1B, 1D oder 1E', 'Z:1D, 1E oder bester Zweiter'],
    ],
  },
  {
    groups: 6, field: 8, matches: [
      ['VF1', '1A', 'Z:bester Zweiter'],
      ['VF2', 'Z:1B oder 1C', 'Z:1C, 1E oder 1F'],
      ['VF3', '1D', 'Z:bester Zweiter'],
      ['VF4', 'Z:1B, 1C oder 1E', 'Z:1E oder 1F'],
    ],
  },
  {
    groups: 6, field: 16, matches: [
      ['AF1', '1A', 'Z:bester Dritter'],
      ['AF2', '1B', '2C'],
      ['AF3', '1D', 'Z:bester Dritter'],
      ['AF4', '2E', '2F'],
      ['AF5', '1C', 'Z:bester Dritter'],
      ['AF6', '1E', '2A'],
      ['AF7', '1F', 'Z:bester Dritter'],
      ['AF8', '2B', '2D'],
    ],
  },
  {
    groups: 7, field: 8, matches: [
      ['VF1', '1A', 'Z:1G oder bester Zweiter'],
      ['VF2', '1B', '1C'],
      ['VF3', '1D', '1E'],
      ['VF4', '1F', 'Z:1G oder bester Zweiter'],
    ],
  },
  {
    groups: 7, field: 16, matches: [
      ['AF1', '1A', 'Z:2G oder bester Dritter'],
      ['AF2', '1B', '2C'],
      ['AF3', '1D', '2E'],
      ['AF4', '1F', 'Z:2G oder bester Dritter'],
      ['AF5', '1C', 'Z:2F oder bester Dritter'],
      ['AF6', '1E', '2A'],
      ['AF7', '1G', '2B'],
      ['AF8', '2D', 'Z:2F oder bester Dritter'],
    ],
  },
  {
    groups: 8, field: 8, matches: [
      ['VF1', '1A', '1B'],
      ['VF2', '1C', '1D'],
      ['VF3', '1E', '1F'],
      ['VF4', '1G', '1H'],
    ],
  },
  {
    groups: 8, field: 16, matches: [
      ['AF1', '1A', '2B'],
      ['AF2', '1C', '2D'],
      ['AF3', '1E', '2F'],
      ['AF4', '1G', '2H'],
      ['AF5', '1B', '2A'],
      ['AF6', '1D', '2C'],
      ['AF7', '1F', '2E'],
      ['AF8', '1H', '2G'],
    ],
  },
];

export const PRINTED_CASES: readonly PrintedCase[] = [
  { groups: 3, field: 4, from: 'A', matches: ['HF1 1A – 1C', 'HF2 1B – 2A'] },
  { groups: 3, field: 4, from: 'B', matches: ['HF1 1A – 2B', 'HF2 1B – 1C'] },
  { groups: 3, field: 4, from: 'C', matches: ['HF1 1A – 2C', 'HF2 1B – 1C'] },
  { groups: 3, field: 8, from: 'A B', matches: ['VF1 1A – 3B', 'VF3 1C – 3A'] },
  { groups: 3, field: 8, from: 'A C', matches: ['VF1 1A – 3C', 'VF3 1C – 3A'] },
  { groups: 3, field: 8, from: 'B C', matches: ['VF1 1A – 3C', 'VF3 1C – 3B'] },
  { groups: 5, field: 8, from: 'A B C', matches: ['VF1 1A – 2C', 'VF2 1B – 1E', 'VF3 1C – 2A', 'VF4 1D – 2B'] },
  { groups: 5, field: 8, from: 'A B D', matches: ['VF1 1A – 2D', 'VF2 1B – 1E', 'VF3 1C – 2A', 'VF4 1D – 2B'] },
  { groups: 5, field: 8, from: 'A B E', matches: ['VF1 1A – 2E', 'VF2 1B – 1D', 'VF3 1C – 2A', 'VF4 1E – 2B'] },
  { groups: 5, field: 8, from: 'A C D', matches: ['VF1 1A – 2C', 'VF2 1B – 2D', 'VF3 1C – 2A', 'VF4 1D – 1E'] },
  { groups: 5, field: 8, from: 'A C E', matches: ['VF1 1A – 2C', 'VF2 1B – 2E', 'VF3 1C – 2A', 'VF4 1D – 1E'] },
  { groups: 5, field: 8, from: 'A D E', matches: ['VF1 1A – 2D', 'VF2 1B – 2E', 'VF3 1C – 2A', 'VF4 1D – 1E'] },
  { groups: 5, field: 8, from: 'B C D', matches: ['VF1 1A – 2C', 'VF2 1B – 2D', 'VF3 1C – 2B', 'VF4 1D – 1E'] },
  { groups: 5, field: 8, from: 'B C E', matches: ['VF1 1A – 2C', 'VF2 1B – 2E', 'VF3 1C – 2B', 'VF4 1D – 1E'] },
  { groups: 5, field: 8, from: 'B D E', matches: ['VF1 1A – 2D', 'VF2 1B – 2E', 'VF3 1C – 2B', 'VF4 1D – 1E'] },
  { groups: 5, field: 8, from: 'C D E', matches: ['VF1 1A – 2C', 'VF2 1E – 2D', 'VF3 1C – 2E', 'VF4 1B – 1D'] },
  { groups: 6, field: 8, from: 'A B', matches: ['VF1 1A – 2B', 'VF2 1C – 1F', 'VF3 1D – 2A', 'VF4 1B – 1E'] },
  { groups: 6, field: 8, from: 'A C', matches: ['VF1 1A – 2C', 'VF2 1B – 1F', 'VF3 1D – 2A', 'VF4 1C – 1E'] },
  { groups: 6, field: 8, from: 'A D', matches: ['VF1 1A – 2D', 'VF2 1B – 1C', 'VF3 1D – 2A', 'VF4 1E – 1F'] },
  { groups: 6, field: 8, from: 'A E', matches: ['VF1 1A – 2E', 'VF2 1B – 1C', 'VF3 1D – 2A', 'VF4 1E – 1F'] },
  { groups: 6, field: 8, from: 'A F', matches: ['VF1 1A – 2F', 'VF2 1B – 1C', 'VF3 1D – 2A', 'VF4 1E – 1F'] },
  { groups: 6, field: 8, from: 'B C', matches: ['VF1 1A – 2C', 'VF2 1B – 1F', 'VF3 1D – 2B', 'VF4 1C – 1E'] },
  { groups: 6, field: 8, from: 'B D', matches: ['VF1 1A – 2D', 'VF2 1B – 1C', 'VF3 1D – 2B', 'VF4 1E – 1F'] },
  { groups: 6, field: 8, from: 'B E', matches: ['VF1 1A – 2E', 'VF2 1B – 1C', 'VF3 1D – 2B', 'VF4 1E – 1F'] },
  { groups: 6, field: 8, from: 'B F', matches: ['VF1 1A – 2F', 'VF2 1B – 1C', 'VF3 1D – 2B', 'VF4 1E – 1F'] },
  { groups: 6, field: 8, from: 'C D', matches: ['VF1 1A – 2D', 'VF2 1B – 1C', 'VF3 1D – 2C', 'VF4 1E – 1F'] },
  { groups: 6, field: 8, from: 'C E', matches: ['VF1 1A – 2E', 'VF2 1B – 1C', 'VF3 1D – 2C', 'VF4 1E – 1F'] },
  { groups: 6, field: 8, from: 'C F', matches: ['VF1 1A – 2F', 'VF2 1B – 1C', 'VF3 1D – 2C', 'VF4 1E – 1F'] },
  { groups: 6, field: 8, from: 'D E', matches: ['VF1 1A – 2D', 'VF2 1B – 1E', 'VF3 1D – 2E', 'VF4 1C – 1F'] },
  { groups: 6, field: 8, from: 'D F', matches: ['VF1 1A – 2D', 'VF2 1B – 1F', 'VF3 1D – 2F', 'VF4 1C – 1E'] },
  { groups: 6, field: 8, from: 'E F', matches: ['VF1 1A – 2E', 'VF2 1B – 1F', 'VF3 1D – 2F', 'VF4 1C – 1E'] },
  { groups: 6, field: 16, from: 'A B C D', matches: ['AF1 1A – 3D', 'AF3 1D – 3A', 'AF5 1C – 3B', 'AF7 1F – 3C'] },
  { groups: 6, field: 16, from: 'A B C E', matches: ['AF1 1A – 3E', 'AF3 1D – 3A', 'AF5 1C – 3B', 'AF7 1F – 3C'] },
  { groups: 6, field: 16, from: 'A B C F', matches: ['AF1 1A – 3F', 'AF3 1D – 3A', 'AF5 1C – 3B', 'AF7 1F – 3C'] },
  { groups: 6, field: 16, from: 'A B D E', matches: ['AF1 1A – 3D', 'AF3 1D – 3A', 'AF5 1C – 3B', 'AF7 1F – 3E'] },
  { groups: 6, field: 16, from: 'A B D F', matches: ['AF1 1A – 3D', 'AF3 1D – 3B', 'AF5 1C – 3F', 'AF7 1F – 3A'] },
  { groups: 6, field: 16, from: 'A B E F', matches: ['AF1 1A – 3E', 'AF3 1D – 3B', 'AF5 1C – 3F', 'AF7 1F – 3A'] },
  { groups: 6, field: 16, from: 'A C D E', matches: ['AF1 1A – 3E', 'AF3 1D – 3A', 'AF5 1C – 3D', 'AF7 1F – 3C'] },
  { groups: 6, field: 16, from: 'A C D F', matches: ['AF1 1A – 3D', 'AF3 1D – 3A', 'AF5 1C – 3F', 'AF7 1F – 3C'] },
  { groups: 6, field: 16, from: 'A C E F', matches: ['AF1 1A – 3E', 'AF3 1D – 3A', 'AF5 1C – 3F', 'AF7 1F – 3C'] },
  { groups: 6, field: 16, from: 'A D E F', matches: ['AF1 1A – 3D', 'AF3 1D – 3A', 'AF5 1C – 3F', 'AF7 1F – 3E'] },
  { groups: 6, field: 16, from: 'B C D E', matches: ['AF1 1A – 3D', 'AF3 1D – 3C', 'AF5 1C – 3B', 'AF7 1F – 3E'] },
  { groups: 6, field: 16, from: 'B C D F', matches: ['AF1 1A – 3D', 'AF3 1D – 3B', 'AF5 1C – 3F', 'AF7 1F – 3C'] },
  { groups: 6, field: 16, from: 'B C E F', matches: ['AF1 1A – 3E', 'AF3 1D – 3B', 'AF5 1C – 3F', 'AF7 1F – 3C'] },
  { groups: 6, field: 16, from: 'B D E F', matches: ['AF1 1A – 3D', 'AF3 1D – 3B', 'AF5 1C – 3F', 'AF7 1F – 3E'] },
  { groups: 6, field: 16, from: 'C D E F', matches: ['AF1 1A – 3D', 'AF3 1D – 3C', 'AF5 1C – 3F', 'AF7 1F – 3E'] },
  { groups: 7, field: 8, from: 'A', matches: ['VF1 1A – 1G', 'VF4 1F – 2A'] },
  { groups: 7, field: 8, from: 'B', matches: ['VF1 1A – 1G', 'VF4 1F – 2B'] },
  { groups: 7, field: 8, from: 'C', matches: ['VF1 1A – 1G', 'VF4 1F – 2C'] },
  { groups: 7, field: 8, from: 'D', matches: ['VF1 1A – 2D', 'VF4 1F – 1G'] },
  { groups: 7, field: 8, from: 'E', matches: ['VF1 1A – 2E', 'VF4 1F – 1G'] },
  { groups: 7, field: 8, from: 'F', matches: ['VF1 1A – 2F', 'VF4 1F – 1G'] },
  { groups: 7, field: 8, from: 'G', matches: ['VF1 1A – 2G', 'VF4 1F – 1G'] },
  { groups: 7, field: 16, from: 'A B', matches: ['AF1 1A – 2G', 'AF4 1F – 3A', 'AF5 1C – 3B', 'AF8 2D – 2F'] },
  { groups: 7, field: 16, from: 'A C', matches: ['AF1 1A – 2G', 'AF4 1F – 3A', 'AF5 1C – 2F', 'AF8 2D – 3C'] },
  { groups: 7, field: 16, from: 'A D', matches: ['AF1 1A – 2G', 'AF4 1F – 3A', 'AF5 1C – 3D', 'AF8 2D – 2F'] },
  { groups: 7, field: 16, from: 'A E', matches: ['AF1 1A – 3E', 'AF4 1F – 2G', 'AF5 1C – 2F', 'AF8 2D – 3A'] },
  { groups: 7, field: 16, from: 'A F', matches: ['AF1 1A – 2G', 'AF4 1F – 3A', 'AF5 1C – 3F', 'AF8 2D – 2F'] },
  { groups: 7, field: 16, from: 'A G', matches: ['AF1 1A – 2G', 'AF4 1F – 3A', 'AF5 1C – 3G', 'AF8 2D – 2F'] },
  { groups: 7, field: 16, from: 'B C', matches: ['AF1 1A – 2G', 'AF4 1F – 3C', 'AF5 1C – 3B', 'AF8 2D – 2F'] },
  { groups: 7, field: 16, from: 'B D', matches: ['AF1 1A – 3D', 'AF4 1F – 2G', 'AF5 1C – 3B', 'AF8 2D – 2F'] },
  { groups: 7, field: 16, from: 'B E', matches: ['AF1 1A – 3E', 'AF4 1F – 2G', 'AF5 1C – 3B', 'AF8 2D – 2F'] },
  { groups: 7, field: 16, from: 'B F', matches: ['AF1 1A – 3F', 'AF4 1F – 2G', 'AF5 1C – 3B', 'AF8 2D – 2F'] },
  { groups: 7, field: 16, from: 'B G', matches: ['AF1 1A – 3G', 'AF4 1F – 2G', 'AF5 1C – 3B', 'AF8 2D – 2F'] },
  { groups: 7, field: 16, from: 'C D', matches: ['AF1 1A – 2G', 'AF4 1F – 3C', 'AF5 1C – 3D', 'AF8 2D – 2F'] },
  { groups: 7, field: 16, from: 'C E', matches: ['AF1 1A – 3E', 'AF4 1F – 2G', 'AF5 1C – 2F', 'AF8 2D – 3C'] },
  { groups: 7, field: 16, from: 'C F', matches: ['AF1 1A – 2G', 'AF4 1F – 3C', 'AF5 1C – 3F', 'AF8 2D – 2F'] },
  { groups: 7, field: 16, from: 'C G', matches: ['AF1 1A – 2G', 'AF4 1F – 3C', 'AF5 1C – 3G', 'AF8 2D – 2F'] },
  { groups: 7, field: 16, from: 'D E', matches: ['AF1 1A – 3E', 'AF4 1F – 2G', 'AF5 1C – 3D', 'AF8 2D – 2F'] },
  { groups: 7, field: 16, from: 'D F', matches: ['AF1 1A – 3D', 'AF4 1F – 2G', 'AF5 1C – 3F', 'AF8 2D – 2F'] },
  { groups: 7, field: 16, from: 'D G', matches: ['AF1 1A – 3D', 'AF4 1F – 2G', 'AF5 1C – 3G', 'AF8 2D – 2F'] },
  { groups: 7, field: 16, from: 'E F', matches: ['AF1 1A – 3E', 'AF4 1F – 2G', 'AF5 1C – 3F', 'AF8 2D – 2F'] },
  { groups: 7, field: 16, from: 'E G', matches: ['AF1 1A – 3E', 'AF4 1F – 2G', 'AF5 1C – 3G', 'AF8 2D – 2F'] },
  { groups: 7, field: 16, from: 'F G', matches: ['AF1 1A – 3F', 'AF4 1F – 2G', 'AF5 1C – 3G', 'AF8 2D – 2F'] },
];
