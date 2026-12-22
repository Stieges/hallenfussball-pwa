/**
 * Druck-Tokens des Statistik-Berichts (@DR-065 bis @DR-072): Seitenrand aus `printPage.margin`, Maße in mm,
 * Schriftgrößen in pt. Zeilenhöhe der Tabellen 8 mm (1,15 × 11 pt + zweimal 5 pt), Kapitelüberschrift 16 pt,
 * Zahl in der Kachel 26 pt (@DR-071, Maße wie im Mockup).
 */
import { printAccent, printPage, printUnit } from './print';

const pt = (value: number): number => value * printUnit.mmPerPt;

export const printStatistics = {
  /** Grundlinie des Titels auf Seite 1. */
  titleBaseline: 20,
  /** Abstand der Grundlinie des Turniernamens unter dem Titel. */
  subtitleStep: 8,
  /** Abstand unter dem Turniernamen bis zur ersten Kapitelüberschrift. */
  subtitleGap: 6,
  /** Abstand zwischen zwei Kapiteln. */
  sectionGap: 8,
  /** Abstand der Tabellenoberkante unter der Grundlinie der Kapitelüberschrift. */
  sectionToTable: 4,
  /** Abstand unter dem Satz über einer Tabelle. */
  introGap: 3,
  /** Oberkante auf Folgeseiten (@DR-017, mindestens 12 mm Rand). */
  continueTop: printPage.margin.top,
  titlePt: 18,
  subtitlePt: 15,
  sectionPt: 16,
  tablePt: 11,
  legendPt: 10.5,
  /** Abstand der Legende unter der Tabelle. */
  legendGap: 1.5,
  /** Zeilenabstand als Vielfaches der Schrift. */
  lineEm: 1.15,
  /** Innenabstand der Zellen (5 pt). */
  cellPadding: pt(5),
  /** Zuschlag auf die gemessene Spaltenbreite, damit Rundung nicht umbricht. */
  widthSlack: 0.5,
  /** Spaltenbreiten: Rang und Zahlen mindestens; Namen und Texte zwischen Mindest- und Höchstbreite. */
  rankMinWidth: 12,
  numberMinWidth: 14,
  nameMinWidth: 55,
  nameMaxWidth: 110,
  textMaxWidth: 55,
  /** So weit gibt eine Namens- oder Textspalte höchstens nach, wenn die Tabelle sonst zu breit ist. */
  shrinkMinWidth: 30,
  /** Feine senkrechte Linien zwischen den Spalten. */
  columnRule: 0.15,
  /** Füllung des Tabellenkopfs (≈ 22 % Schwarz) und der ersten, dritten … Zeile (≥ 12 %, @DR-017). */
  headFill: [200, 200, 200],
  zebraFill: [printAccent.zebraMaxGray, printAccent.zebraMaxGray, printAccent.zebraMaxGray],
  /** Kacheln „Turnier in Zahlen“: vier nebeneinander. */
  tileCount: 4,
  tileHeight: 24,
  tileGap: 4,
  tileRule: 0.3,
  tileNumberPt: 26,
  tileLabelPt: 11,
  /** Grundlinien von Zahl und Wort unter der Oberkante der Kachel. */
  tileNumberBaseline: 13,
  tileLabelBaseline: 20,
  /** Hinweis in der Fußzeile (@BM-058): grau, Kontrast gegen Weiß 7 : 1; Schriftgröße wie die Fußzeile. */
  noticeInk: [89, 89, 89],
  /** Abstand zwischen Inhalt und Fußzeile. */
  footerGap: 4,
} as const;
