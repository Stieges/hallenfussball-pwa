/**
 * Fenster-Regeln des Arbeitsplatzes (Plan PR-09 Task 9.1 und 9.5): rein, ohne Uhr, ohne React.
 * Jede Funktion bekommt „jetzt“ von außen (Fake-Uhr im Test) und liest Zeiten nur aus `ZEIT`.
 *
 * - `rueckgaengigOffen` (@AE-024, @AE-062): je Ereignis ein eigenes 45-Sekunden-Fenster ab Erfassung.
 * - `wiederherstellenOffen` (@AE-027): misst ab dem Rückgängig, nicht ab der Erfassung.
 * - `vorigesSpielOffen` (@AE-059): Frist für Änderungen ohne Grund am vorigen Spiel.
 * - `abpfiffRueckgaengigAngebot` (@AP-015): ob das Cockpit nach dem Abpfiff „Rückgängig“ anbietet.
 * - `zuletztErfasst` (@AE-064): „neuestes“ heißt zuletzt erfasst, nicht größte Minute.
 */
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

/** @AE-027: bis einschließlich 45 Sekunden nach dem Rückgängig, nicht nach der Erfassung; Anpfiff des Folgespiels oder Abpfiff beenden es. */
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

export interface FeldSpiel {
  nummer: number;
  feld: number;
  abgepfiffen: boolean;
}

/**
 * @AE-059: die Frist für Änderungen ohne Grund am vorigen Spiel endet mit dem Abpfiff des nächsten Spiels
 * auf demselben Feld (nächste höhere Nummer, gleiches Feld); andere Felder zählen nicht. Gibt es kein
 * nächstes Spiel auf dem Feld, gilt die Frist bis zum Abschluss des Turniers.
 */
export function vorigesSpielOffen(spiel: FeldSpiel, spiele: readonly FeldSpiel[], turnierAbgeschlossen: boolean): boolean {
  if (turnierAbgeschlossen) {
    return false;
  }
  const naechstes = spiele
    .filter((anderes) => anderes.feld === spiel.feld && anderes.nummer > spiel.nummer)
    .sort((a, b) => a.nummer - b.nummer)[0];
  return !naechstes?.abgepfiffen;
}

export type AbpfiffEnde = 'vonHand' | 'zeitablauf';
export type AbpfiffFolgespiel = 'nichtAngepfiffen' | 'selbesFeldAngepfiffen' | 'feld2Angepfiffen';
/** `steuerndesGeraet`: das Gerät, das das Feld steuert (auch von einem Helfer bedient, @SL-045). */
export type AbpfiffRolle = 'leitung' | 'steuerndesGeraet' | 'helferOhneSteuerrecht';

export interface AbpfiffLage {
  /** Zeitpunkt des Abpfiffs (Wanduhr, ms). */
  abpfiffAt: number;
  jetzt: number;
  ende: AbpfiffEnde;
  folgespiel: AbpfiffFolgespiel;
  /** „Weiter“ ist schon getippt (beendet das Fenster nicht, @SL-162). */
  weiterGetippt: boolean;
  /** Die Turnierleitung hat das Ergebnis korrigiert (beendet das Fenster, @EK-061). */
  ergebnisKorrigiert: boolean;
  rolle: AbpfiffRolle;
}

export type AbpfiffAngebot =
  | { angeboten: true; /** Bei Ende durch Zeitablauf stellt der Nutzer die Restzeit ein. */ restzeitEinstellen: boolean }
  | { angeboten: false; /** `turnierleitung`: statt „Rückgängig“ den Weg über die Turnierleitung nennen. */ weg: 'turnierleitung' | null };

/** @AP-015: bietet das Cockpit nach dem Abpfiff „Rückgängig“ an (bis einschließlich 30 Sekunden, längstens bis zum Anpfiff auf demselben Feld)? */
export function abpfiffRueckgaengigAngebot(lage: AbpfiffLage): AbpfiffAngebot {
  const imFenster = lage.jetzt - lage.abpfiffAt <= ZEIT.rueckgaengigAbpfiff;
  if (!imFenster || lage.folgespiel === 'selbesFeldAngepfiffen' || lage.ergebnisKorrigiert) {
    return { angeboten: false, weg: null };
  }
  if (lage.rolle === 'helferOhneSteuerrecht') {
    return { angeboten: false, weg: 'turnierleitung' };
  }
  return { angeboten: true, restzeitEinstellen: lage.ende === 'zeitablauf' };
}
