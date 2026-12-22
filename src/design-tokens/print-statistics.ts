/**
 * Druck-Tokens des Statistik-Reports (Plan PDFKit-Umstieg, Task 16/17; @ET-053, @ET-054): Torschützenliste und Fair-Play-Tabelle
 * auf der Zeichenschicht. Die Maße folgen dem früheren Aufbau (gemessen am Export mit autotable): Seitenrand aus `printPage.margin` (15 mm links und rechts), Titel 18 pt,
 * Turniername 15 pt, Abschnitt 14 pt, Tabelle 11 pt, Zeilenhöhe = Zeilen × 1,15 × Schrift + zweimal 5 pt Innenabstand.
 * Maße in mm, Schriftgrößen in pt; Spaltenbreiten in mm (Summe = Satzspiegel von A4 hoch, 180 mm).
 */
import { printAccent, printPage, printUnit } from './print';

const pt = (value: number): number => value * printUnit.mmPerPt;

export const printStatistics = {
  /** Grundlinie des Titels auf Seite 1. */
  titleBaseline: 20,
  /** Abstand der Grundlinie des Turniernamens unter dem Titel. */
  subtitleStep: 8,
  /** Abstand zwischen Turniername und Abschnitt sowie zwischen Tabelle und nächstem Abschnitt. */
  sectionGap: 10,
  /** Abstand der Tabellenoberkante unter der Grundlinie der Abschnittsüberschrift. */
  sectionToTable: 6,
  /** Abstand unter der Meldung „Keine Torschützen vorhanden.“ */
  emptyAfter: 10,
  /** Liegt der Abschnitt tiefer, beginnt er auf einer neuen Seite (y der Grundlinie, mm). */
  sectionBreakY: 250,
  /** Oberkante auf Folgeseiten und Abstand der Tabelle zum unteren Seitenrand: der Rand der Seite (@DR-017, mindestens 12 mm). */
  continueTop: printPage.margin.top,
  bottomMargin: printPage.margin.bottom,
  titlePt: 18,
  subtitlePt: 15,
  sectionPt: 14,
  tablePt: 11,
  /** Zeilenabstand als Vielfaches der Schrift. */
  lineEm: 1.15,
  /** Innenabstand der Zellen (5 pt). */
  cellPadding: pt(5),
  /** Füllung des Tabellenkopfs (≈ 22 % Schwarz, Mockup) und der ersten, dritten … Zeile (Streifen im vorhandenen Zebra-Ton, ≥ 12 %, @DR-017). */
  headFill: [200, 200, 200],
  zebraFill: [printAccent.zebraMaxGray, printAccent.zebraMaxGray, printAccent.zebraMaxGray],
  legendPt: 10.5,
  /** Abstand der Legende unter der Tabelle. */
  legendGap: 1.5,
  /** Zuschlag auf die gemessene Spaltenbreite, damit Rundung nicht umbricht. */
  widthSlack: 0.5,
  /** Spaltenbreiten: Rang und Zahlen mindestens; Namen und Texte zwischen Mindest- und Höchstbreite (@DR-071). */
  rankMinWidth: 12,
  numberMinWidth: 14,
  nameMinWidth: 55,
  nameMaxWidth: 110,
  textMaxWidth: 55,
  /** So weit gibt eine Namens- oder Textspalte höchstens nach, wenn die Tabelle sonst zu breit ist. */
  shrinkMinWidth: 30,
  /** Feine senkrechte Linien zwischen den Spalten. */
  columnRule: 0.15,
  /** Spaltenbreiten: Rang | Spieler | Team | Tore | Vorlagen. */
  scorerColumns: [16, 20, 96, 24, 24],
  /** Spaltenbreiten: Rang | Team | Punkte | Gelb | Gelb-Rot | Zeitstrafe | Rot (nur so viel verschoben, dass „Zeitstrafe“ als ein Wort in die Spalte passt; das Layout wird neu entschieden). */
  fairPlayColumns: [12, 70, 17, 18, 26, 23, 14],
} as const;
