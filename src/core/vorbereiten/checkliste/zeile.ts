/**
 * Typen der Checkliste „Was fehlt noch“ (Scheibe V1, @VS-022, @VS-029).
 * Rein, ohne React und ohne Datenzugriff: Turnierdaten, Messwerte, Zeit und Netz werden eingereicht.
 */

/** Stand einer Zeile. `nichtPruefbar` = ohne Netz nicht messbar, nie „erledigt“ (@VS-025). */
export type ZeilenStand = 'offen' | 'warnung' | 'hinweis' | 'erledigt' | 'nichtPruefbar';

/** Stand eines Punktes der Übersicht (@VS-011). „Bereit“ gibt es nicht. */
export type PunktStand = 'erledigt' | 'offen' | 'warnung' | 'nichtsZuTun';

/** Die Punkte der Übersicht (Kopf der Funktionalität „Übersicht“). */
export type PunktId =
  | 'grunddaten'
  | 'teams'
  | 'spielplan'
  | 'regelnUndZeiten'
  | 'sichtbarkeit'
  | 'erscheinungUndSponsoren'
  | 'personen'
  | 'gefahrenbereich';

/** Ziel einer Zeile: ein Punkt, ein Bereich unter „Turniertag“ oder nur dieses Gerät. */
export type ZielPunkt = PunktId | 'turniertagBildschirme' | 'turniertagTon' | 'turniertagHelfer' | 'geraet';

export interface ZielRef {
  punkt: ZielPunkt;
  /** z. B. die Kennung des Teams, dessen Zeile angesprungen wird. */
  detail?: string;
}

/** Art einer Zeile; Zählbeginn und Sichtbarkeit hängen an der Art (lage.ts). */
export type ZeilenArt =
  | 'pflichtangabe'
  | 'teamname'
  | 'trikotfarben'
  | 'onlineGeteilt'
  | 'feldOhneHelfer'
  | 'anfrageWartet'
  | 'unversendet'
  | 'bildschirm'
  | 'lautsprecher'
  | 'helferHandy'
  | 'testton';

/** Zustand des Turniers (@VS-035: die Zuteilung der Helfer zählt ab dem Fertigstellen). */
export type TurnierStatus = 'entwurf' | 'fertig' | 'beendet';

/** Abstand zum Turniertag in Turnier-Ortszeit (@VS-029, @VS-038). Ohne Datum: `vorher`. */
export type TurnierTag = 'vorher' | 'vortag' | 'turniertag' | 'danach';

/** Zwei getrennte Achsen: ein Entwurf kann am Vortag oder am Turniertag stehen. */
export interface Lage {
  status: TurnierStatus;
  tag: TurnierTag;
}

export type SichtbarFuer = 'berechtigte' | 'diesesGeraet';

/** Ein gemessener Wert mit Zeitpunkt. Fehlt die Messung, ist die Quelle nicht messbar. */
export interface Messung<T> {
  wert: T;
  gemessenUm: Date;
}

/** Messung an einer Zeile: Zahl oder Wort (die Oberfläche übersetzt) oder nur der Zeitpunkt („geprüft um …“). */
export type ZeilenMessung = Messung<string | number | undefined>;

export interface ChecklistenZeile {
  /** Stabile Kennung der Zeile, z. B. `teamname:t3`. */
  schluessel: string;
  art: ZeilenArt;
  /** Scheibe, die die Zeile besitzt (Spalte „Herkunft“ in @VS-022). */
  herkunft: `V${number}`;
  stand: ZeilenStand;
  sichtbarFuer: SichtbarFuer;
  ziel: ZielRef;
  /** Werte für den Zeilentext (Teamname, Feldnummer, Anzahl …); Texte übersetzt die Oberfläche. */
  parameter: Readonly<Record<string, string | number>>;
  /** Was die App gemessen hat und wann zuletzt (@VS-024). */
  messung?: ZeilenMessung;
  /** Nur Unmessbares lässt sich abhaken (@VS-024). */
  abhakbar: boolean;
}

/** Wer die Liste ansieht (@VS-031). Der Gast auf seinem eigenen Gerät ist `turnierleitung`. */
export type Rolle = 'turnierleitung' | 'coAdmin' | 'helfer' | 'keine';

export interface Messwerte {
  /** Braucht Netz (@VS-025). */
  onlineGeteilt?: Messung<boolean>;
  /** Feldnummern ohne zugelassenen Helfer. Braucht Netz. */
  felderOhneHelfer?: Messung<readonly number[]>;
  /** Wartende Beitrittsanfragen. Braucht Netz. */
  wartendeAnfragen?: Messung<number>;
  /** Unversendete Änderungen dieses Turniers auf diesem Gerät (je Turnier, N2). Misst das Gerät selbst. */
  unversendeteAenderungen?: Messung<number>;
}

export interface TeamSicht {
  id: string;
  name: string;
}

/** Schmale Sicht auf das Turnier; die Oberfläche bildet sie aus dem echten Turnier. */
export interface TurnierSicht {
  name: string;
  /** Turnierdatum `JJJJ-MM-TT` in Turnier-Ortszeit; null = nicht eingetragen. */
  datum: string | null;
  /** `HH:MM`; null = nicht eingetragen. */
  startzeit: string | null;
  anzahlTeams: number | null;
  teams: readonly TeamSicht[];
  spielplanErzeugt: boolean;
  /** Spiele mit gleicher oder unbekannter Trikotfarbe, von insgesamt n Spielen. */
  trikotfarben: { spieleGesamt: number; spieleMitProblem: number };
  fertiggestellt: boolean;
  beendet: boolean;
  /** Gast = ohne Konto, nur auf diesem Gerät. */
  gast: boolean;
}

export interface ChecklistenEingabe {
  turnier: TurnierSicht;
  /** Zeit wird eingereicht, der Kern liest keine Uhr. */
  jetzt: Date;
  /** IANA-Zeitzone der Turnier-Ortszeit, z. B. `Europe/Berlin`. */
  zeitzone: string;
  netz: 'da' | 'keins';
  rolle: Rolle;
  messwerte: Messwerte;
}
