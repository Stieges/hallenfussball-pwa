/**
 * Fenster-Regeln des Arbeitsplatzes (Plan PR-09 Task 9.1 und 9.5): rein, ohne Uhr, ohne React.
 * Jede Funktion bekommt „jetzt“ von außen (Fake-Uhr im Test) und liest Zeiten nur aus `ZEIT`.
 *
 * - `rueckgaengigOffen` (@AE-024, @AE-062): je Ereignis ein eigenes 45-Sekunden-Fenster ab Erfassung.
 * - `wiederherstellenOffen` (@AE-027): misst ab dem Rückgängig, nicht ab der Erfassung.
 * - `vorigesSpielOffen` (@AE-059): Frist für Änderungen ohne Grund am vorigen Spiel.
 * - `abpfiffFortsetzenAngebot` (@AP-015): ob das Cockpit nach dem Abpfiff „Spiel fortsetzen“ anbietet (früher: Rückgängig).
 * - `zuletztErfasst` (@AE-064): „neuestes“ heißt zuletzt erfasst, nicht größte Minute.
 */
import { playOrderCompare, type NextCandidate } from '../models/nextMatch';
import { ZEIT } from './zeitfenster';

/** @AE-024, @AE-062: Rückgängig bis einschließlich 45 Sekunden nach der Erfassung dieses Ereignisses. */
export function rueckgaengigOffen(erfasstAt: number, jetzt: number): boolean {
  return jetzt - erfasstAt <= ZEIT.rueckgaengigEreignis;
}

export interface WiederherstellenLage {
  /** Das Folgespiel desselben Felds ist angepfiffen. */
  folgespielAngepfiffen: boolean;
  /** Das Spiel ist seit dem Rückgängig abgepfiffen (danach nimmt die Engine kein Tor/Foul mehr an). */
  abgepfiffen: boolean;
}

/**
 * @AE-027: bis einschließlich 45 Sekunden nach dem Rückgängig, nicht nach der Erfassung; Anpfiff des Folgespiels oder Abpfiff beenden es.
 * `abgepfiffen` heißt: das Spiel ist seit dem Rückgängig abgepfiffen. Ein erst nach dem Abpfiff gemachtes Rückgängig
 * (Turnierleitung, Foul, @AE-030) bekäme sonst ein offenes Fenster, obwohl die Engine das neue Ereignis in `finished`
 * ablehnt: die Oberfläche verknüpft `wiederherstellenOffen && anbieten(...).ok`.
 */
export function wiederherstellenOffen(rueckgaengigAt: number, jetzt: number, lage: WiederherstellenLage): boolean {
  return jetzt - rueckgaengigAt <= ZEIT.rueckgaengigEreignis && !lage.folgespielAngepfiffen && !lage.abgepfiffen;
}

/** Ein Ereignis mit seiner Erfassungszeit (Wanduhr) und seiner Reihenfolge im Log. */
export interface ErfasstesEreignis {
  id: string;
  erfasstAt: number;
  /** Position im Log; bei gleicher Erfassungszeit entscheidet sie. */
  reihenfolge: number;
}

/** @AE-064: das zuletzt erfasste Ereignis (nicht das mit der größten Minute); `null` ohne Ereignisse. */
export function zuletztErfasst(ereignisse: readonly ErfasstesEreignis[]): ErfasstesEreignis | null {
  let neuestes: ErfasstesEreignis | null = null;
  for (const ereignis of ereignisse) {
    if (
      neuestes === null ||
      ereignis.erfasstAt > neuestes.erfasstAt ||
      (ereignis.erfasstAt === neuestes.erfasstAt && ereignis.reihenfolge > neuestes.reihenfolge)
    ) {
      neuestes = ereignis;
    }
  }
  return neuestes;
}

/**
 * @AE-059: die Frist für Änderungen ohne Grund am vorigen Spiel endet mit dem Abpfiff des nächsten Spiels
 * auf demselben Feld. „Nächstes“ gilt in der Spielreihenfolge des Projekts (`playOrderCompare`: Uhrzeit, Runde,
 * Slot, Spielnummer; Nummern bleiben beim Verschieben stehen, @SL-049), nicht über die Spielnummer. Ein ausgefallenes
 * Spiel wird nie abgepfiffen und zählt nicht als nächstes (@SL-117; offene Frage an den Product Owner, ob das für
 * diese Frist so gewollt ist). Andere Felder zählen nicht. Gibt es kein nächstes Spiel auf dem Feld, gilt die Frist
 * bis zum Abschluss des Turniers. `spiele` normalisiert `nextCandidateOf`; „abgepfiffen“ heißt `matchStatus: 'finished'`.
 */
export function vorigesSpielOffen(spiel: NextCandidate, spiele: readonly NextCandidate[], turnierAbgeschlossen: boolean): boolean {
  if (turnierAbgeschlossen) {
    return false;
  }
  const naechstes = spiele
    .filter((anderes) => anderes.id !== spiel.id && anderes.field === spiel.field && anderes.matchStatus !== 'skipped' && playOrderCompare(anderes, spiel) > 0)
    .sort(playOrderCompare)[0];
  return naechstes?.matchStatus !== 'finished';
}

export type AbpfiffEnde = 'vonHand' | 'zeitablauf';
export type AbpfiffFolgespiel = 'nichtAngepfiffen' | 'selbesFeldAngepfiffen' | 'feld2Angepfiffen';
/** `steuerndesGeraet`: das Gerät, das das Feld steuert (auch von einem Helfer bedient, @SL-045). */
export type AbpfiffRolle = 'leitung' | 'steuerndesGeraet' | 'helferOhneSteuerrecht';

export interface AbpfiffLage {
  /** Zeitpunkt des Abpfiffs (Wanduhr, ms). */
  abpfiffAt: number;
  jetzt: number;
  /** Wie das Spiel endete (nur Auskunft: seit Fortsetzen PR-6 bietet das Gerät „Spiel fortsetzen“ nach beiden Enden an; beim Ablauf mit Regler, von Hand ohne). */
  ende?: AbpfiffEnde;
  folgespiel: AbpfiffFolgespiel;
  /** „Weiter“ ist schon getippt (beendet das Fenster nicht, @SL-162). */
  weiterGetippt: boolean;
  /** Die Turnierleitung hat das Ergebnis korrigiert (beendet das Fenster, @EK-061). */
  ergebnisKorrigiert: boolean;
  rolle: AbpfiffRolle;
}

export type AbpfiffAngebot =
  | { angeboten: true; /** Bei Ende durch Zeitablauf stellt der Nutzer die Restzeit ein. */ restzeitEinstellen: boolean }
  | { angeboten: false; /** `turnierleitung`: statt „Spiel fortsetzen“ den Weg über die Turnierleitung nennen. */ weg: 'turnierleitung' | null };

/** @AP-015: bietet das Cockpit nach dem Abpfiff „Spiel fortsetzen“ an (bis einschließlich 30 Sekunden, längstens bis zum Anpfiff auf demselben Feld)? */
export function abpfiffFortsetzenAngebot(lage: AbpfiffLage): AbpfiffAngebot {
  const imFenster = lage.jetzt - lage.abpfiffAt <= ZEIT.rueckgaengigAbpfiff;
  if (!imFenster || lage.folgespiel === 'selbesFeldAngepfiffen' || lage.ergebnisKorrigiert) {
    return { angeboten: false, weg: null };
  }
  if (lage.rolle === 'helferOhneSteuerrecht') {
    return { angeboten: false, weg: 'turnierleitung' };
  }
  return { angeboten: true, restzeitEinstellen: lage.ende === 'zeitablauf' };
}
