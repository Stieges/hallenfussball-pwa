/**
 * Spielminute (Plan „Laufendes Spiel und Ereignisse“, PR-01; @AE-021, @AE-022, @AE-023).
 *
 * Eine abgeleitete Anzeige aus der gespeicherten genauen Zeit (`clockMs`, kumulativ über das ganze
 * Spiel, Zt2): angefangene Minuten (2:00 bis 2:59 ist die 3. Minute, Zt1). Eingabe ist überall
 * `clockMs` in Millisekunden plus der Abschnitt, nie gerundete Sekunden. Rein, ohne React.
 *
 * Grenzen:
 * - Ende eines Abschnitts (genau 10:00 bei 2 mal 10 Minuten, auch die Halbzeitpause, auch ein bis zu einer
 *   Minute zu später Abpfiff) gehört zur letzten Minute dieses Abschnitts („10'“); die erste Sekunde des nächsten Abschnitts ist die
 *   „11'“. Das braucht die Abschnittslänge (`abschnitte` und `regulaerEndeMs`); ohne sie zählt nur
 *   „angefangene Minute“ (2:00 bis 2:59 ist die 3. Minute).
 * - Verlängerung: „<letzte reguläre Minute>(+n)“, n zählt ab dem Anpfiff der Verlängerung
 *   (`verlaengerungAbMs`), Bezugspunkt der Zahl vor dem Plus ist die eingestellte reguläre Spielzeit
 *   (`regulaerEndeMs`, Zt4), nicht ein verspäteter regulärer Abpfiff.
 * - Strafstoßschießen: keine Minute (`null`).
 */

const MS_JE_MINUTE = 60_000;
/** Ein Abpfiff, der bis zu einer Minute nach dem eingestellten Ende des Abschnitts kommt (Gherkin: 40 s zu spät), bleibt in dessen letzter Minute. */
const SPAETER_ABPFIFF_MS = 60_000;

export type SpielminutePhase = 'regular' | 'overtime' | 'shootout';

export interface SpielminuteEingabe {
  /** Gespeicherte genaue Spielzeit des ganzen Spiels in ms (kumulativ); ohne Zeit keine Minute. */
  clockMs: number | null | undefined;
  /** Abschnitt des Ereignisses (1-basiert, Verlängerung = Abschnitte + 1); `null`, wenn unbekannt. */
  abschnitt: number | null | undefined;
  phase: SpielminutePhase;
  /** Eingestellte reguläre Spielzeit in ms (Abschnitte mal Abschnittsdauer); `null`, wenn unbekannt. */
  regulaerEndeMs: number | null;
  /** Rechenzeit (ms) des Anpfiffs der Verlängerung; `null` vor der Verlängerung bzw. unbekannt. */
  verlaengerungAbMs: number | null;
  /** Zahl der regulären Abschnitte; mit `regulaerEndeMs` ergibt sich die Länge eines Abschnitts. */
  abschnitte?: number | null;
}

export interface Spielminute {
  /** Anzeigetext: „13'“ regulär, „20(+2)“ in der Verlängerung (ohne Apostroph, ohne Punkt). */
  text: string;
  /** Zahl der Minute (Verlängerung: letzte reguläre Minute plus n). */
  zahl: number;
}

function angefangeneMinute(ms: number): number {
  return Math.floor(ms / MS_JE_MINUTE) + 1;
}

function regulaereZahl(eingabe: SpielminuteEingabe, clockMs: number): number {
  if (clockMs <= 0) {
    return 1;
  }
  const { abschnitte, regulaerEndeMs, abschnitt } = eingabe;
  const abschnittBekannt = abschnitt !== null && abschnitt !== undefined;
  if (abschnittBekannt && abschnitte !== null && abschnitte !== undefined && abschnitte > 0 && regulaerEndeMs !== null && regulaerEndeMs > 0) {
    const laenge = regulaerEndeMs / abschnitte;
    const nummer = Math.min(Math.max(abschnitt, 1), abschnitte);
    const abschnittEnde = nummer * laenge;
    // Ein Ereignis am Ende seines Abschnitts (Abpfiff, Halbzeitpause, höchstens eine Minute zu später Abpfiff) bleibt in dessen letzter Minute.
    if (clockMs >= abschnittEnde && clockMs - abschnittEnde <= SPAETER_ABPFIFF_MS) {
      return Math.ceil(abschnittEnde / MS_JE_MINUTE);
    }
  }
  return angefangeneMinute(clockMs);
}

/** Spielminute eines Ereignisses; `null` ohne Zeit und im Strafstoßschießen. */
export function spielminute(eingabe: SpielminuteEingabe): Spielminute | null {
  const { clockMs, phase } = eingabe;
  if (clockMs === null || clockMs === undefined || phase === 'shootout') {
    return null;
  }
  if (phase === 'overtime') {
    const { regulaerEndeMs } = eingabe;
    if (regulaerEndeMs === null) {
      return null;
    }
    const letzte = Math.ceil(regulaerEndeMs / MS_JE_MINUTE);
    const ab = eingabe.verlaengerungAbMs ?? regulaerEndeMs;
    const n = angefangeneMinute(Math.max(0, clockMs - ab));
    return { text: `${letzte}(+${n})`, zahl: letzte + n };
  }
  const zahl = regulaereZahl(eingabe, clockMs);
  return { text: `${zahl}'`, zahl };
}

/** Das, was ein Ereignis an jeder Anzeige mitbringt: genaue Zeit, wenn vorhanden, sonst nur Sekunden (Altbestand). */
export interface MinutenEreignis {
  clockMs?: number | null;
  timestampSeconds?: number | null;
  section?: number | null;
}

/** Abschnitte und reguläre Spielzeit des Spiels (aus `rules.sections` und `rules.sectionSeconds`), wo die Anzeige sie kennt. */
export interface MinutenRegeln {
  abschnitte: number;
  /** Eingestellte reguläre Spielzeit in ms (Abschnitte mal Abschnittsdauer). */
  regulaerEndeMs: number;
}

/** `MinutenRegeln` aus Abschnittszahl und Abschnittsdauer in Sekunden; `null` bei unbrauchbaren Werten. */
export function minutenRegeln(abschnitte: number, abschnittSekunden: number): MinutenRegeln | null {
  return abschnitte > 0 && abschnittSekunden > 0 ? { abschnitte, regulaerEndeMs: abschnitte * abschnittSekunden * 1000 } : null;
}

/** Liegt das Ereignis in der Verlängerung (Abschnitt größer als die Zahl der regulären Abschnitte)? */
export function inVerlaengerung(section: number | null | undefined, regeln: MinutenRegeln | null | undefined): boolean {
  return section !== null && section !== undefined && regeln !== null && regeln !== undefined && section > regeln.abschnitte;
}

/**
 * Reguläre Spielminute eines Ereignisses für Zuschauer-Seite, Export und die Texte der Klärungsliste
 * (überall dieselbe Zahl wie im Cockpit). Ohne `clockMs` fällt sie auf die ganzen Sekunden zurück.
 * Die Verlängerung zeigt bis PR-25 weiter die durchlaufende Zahl; „20(+n)“ kommt dort mit allen Ansichten zugleich.
 */
export function regulaereSpielminute(ereignis: MinutenEreignis, regeln?: MinutenRegeln | null): number {
  const clockMs = ereignis.clockMs ?? (ereignis.timestampSeconds === null || ereignis.timestampSeconds === undefined
    ? null
    : ereignis.timestampSeconds * 1000);
  if (clockMs !== null && inVerlaengerung(ereignis.section, regeln)) {
    return angefangeneMinute(Math.max(0, clockMs));
  }
  const minute = spielminute({
    clockMs,
    abschnitt: ereignis.section,
    phase: 'regular',
    regulaerEndeMs: regeln?.regulaerEndeMs ?? null,
    verlaengerungAbMs: null,
    abschnitte: regeln?.abschnitte ?? null,
  });
  return minute === null ? 1 : minute.zahl;
}
