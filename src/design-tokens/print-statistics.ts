/**
 * Druck-Tokens des Statistik-Berichts (@DR-065 bis @DR-072): Seitenrand aus `printPage.margin`, Farben aus Akzent und vorhandenen Tönen, Maße in mm,
 * Schriftgrößen in pt. Zeilenhöhe der Tabellen 8 mm (1,15 × 11 pt + zweimal 5 pt), Kapitelüberschrift 16 pt,
 * Zahl in der Kachel 26 pt (@DR-071, Maße wie im Mockup).
 */
import { printUnit } from './print';

const pt = (value: number): number => value * printUnit.mmPerPt;

export const printStatistics = {
  /** Kopfband auf Seite 1 (@DR-069): Innenabstand, Akzentbalken unten, Abstand zum ersten Kapitel. */
  bandPadTop: 4,
  bandPadX: 5,
  bandPadBottom: 3.5,
  bandBar: 2,
  bandGap: 6,
  titlePt: 18,
  titleLineEm: 1.2,
  subtitlePt: 15,
  subtitleLineEm: 1.3,
  /** Kleiner Kopf der Folgeseiten, mittig: Turniername, darunter der Berichtsname, Linie, Abstand. */
  runNamePt: 16,
  runNameLineEm: 1.2,
  runSubPt: 10.5,
  runPadBottom: 2,
  runGap: 5,
  /** Abstand zwischen zwei Kapiteln. */
  sectionGap: 7,
  sectionPt: 16,
  /** Kurzer Akzentbalken unter der Kapitelüberschrift: Breite, Höhe, Abstand zur Schrift und zum Inhalt. */
  headingBarWidth: 14,
  headingBarHeight: 1.4,
  headingBarGap: 1,
  sectionToTable: 3,
  /** Abstand unter dem Satz über einer Tabelle. */
  introGap: 3,
  tablePt: 11,
  legendPt: 10.5,
  /** Abstand der Legende unter der Tabelle. */
  legendGap: 1.5,
  /** Zeilenabstand als Vielfaches der Schrift. */
  lineEm: 1.15,
  /** Innenabstand der Zellen (5 pt). */
  cellPadding: pt(5),
  /** Innenabstand mittiger Zahlenspalten. */
  figurePadding: 0.5,
  /** Zuschlag auf die gemessene Wortbreite, damit Rundung nicht umbricht. */
  widthSlack: 0.5,
  /** Feste Spaltenbreiten in mm (@DR-071, Mockup B); Spalten ohne Breite teilen sich den Rest. */
  rankWidth: 12,
  /** Torschützenliste in halber Breite: Zahlenspalten schmal (Spieler mittig), damit der Teamname Platz hat. */
  scorerRankWidth: 10,
  placeWidth: 14,
  playerWidth: 15,
  teamWidth: 58,
  goalsWidth: 13,
  recordWidth: 48,
  /** So schmal darf eine geteilte Zahlenspalte höchstens werden, wenn ein langer Name Platz braucht. */
  numberMinWidth: 14,
  /** Abstand zwischen den beiden Hälften einer zweispaltigen Liste. */
  columnGap: 5,
  /** Feine senkrechte Linien zwischen den Spalten. */
  columnRule: 0.15,
  /** Kacheln „Turnier in Zahlen“: vier nebeneinander, getönt, mit Akzentkante unten. */
  tileCount: 4,
  tileHeight: 24,
  tileGap: 4,
  tileBar: 1.4,
  tileNumberPt: 26,
  tileLabelPt: 11,
  /** Grundlinien von Zahl und Wort unter der Oberkante der Kachel. */
  tileNumberBaseline: 12.5,
  tileLabelBaseline: 18.5,
  /** Hinweis in der Fußzeile (@BM-058): grau, Kontrast gegen Weiß 7 : 1; Schriftgröße wie die Fußzeile. */
  noticeInk: [89, 89, 89],
  /** Abstand zwischen Inhalt und Fußzeile. */
  footerGap: 4,
} as const;
