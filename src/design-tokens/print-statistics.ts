/**
 * Druck-Tokens des Statistik-Reports (Plan PDFKit-Umstieg, Task 16/17; @ET-053, @ET-054): Torschützenliste und Fair-Play-Tabelle
 * auf der Zeichenschicht. Die Maße folgen dem früheren Aufbau (gemessen am Export mit autotable): Seitenrand aus `printPage.margin` (15 mm links und rechts), Titel 18 pt,
 * Turniername 15 pt, Abschnitt 14 pt, Tabelle 11 pt, Zeilenhöhe = Zeilen × 1,15 × Schrift + zweimal 5 pt Innenabstand.
 * Maße in mm, Schriftgrößen in pt; Spaltenbreiten in mm (Summe = Satzspiegel von A4 hoch, 180 mm).
 */
import { printUnit } from './print';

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
  /** Oberkante auf Folgeseiten und Abstand der Tabelle zum unteren Seitenrand. */
  continueTop: 10,
  bottomMargin: 10,
  titlePt: 18,
  subtitlePt: 15,
  sectionPt: 14,
  tablePt: 11,
  /** Zeilenabstand als Vielfaches der Schrift. */
  lineEm: 1.15,
  /** Innenabstand der Zellen (5 pt). */
  cellPadding: pt(5),
  /** Der rechte Rand der Kopfzelle „Gelb-Rot“ ist so viel breiter: dort sitzt die rote Ecke. */
  cornerFactor: 3,
  /** Füllung des Tabellenkopfs und der ersten, dritten … Zeile (Streifen). */
  headFill: [249, 250, 251],
  zebraFill: [245, 245, 245],
  /** Spaltenbreiten: Rang | Spieler | Team | Tore | Vorlagen. */
  scorerColumns: [16, 20, 96, 24, 24],
  /** Spaltenbreiten: Rang | Team | Punkte | Gelb | Gelb-Rot | Zeit | Rot. */
  fairPlayColumns: [12, 70, 20, 18, 30, 16, 14],
} as const;
