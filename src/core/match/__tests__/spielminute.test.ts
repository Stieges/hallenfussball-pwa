/**
 * Spielminute (PR-01, Task 1.2): @AE-021 alle fünf Beispielzeilen, @AE-022 die sieben Rechen-Zeilen
 * (die zwei Eingabe-Zeilen „Minute ändern“ gehören zu PR-26, F-08), jeweils ein eigener Testfall.
 * Die Werte stammen aus dem Gherkin (Spiel von 2 mal 10 Minuten, `clockMs` kumulativ über das ganze Spiel).
 * Jede Zeile von @AE-021 und die Grenzzeilen von @AE-022 laufen mit und ohne bekannte Abschnittslänge.
 */
import { describe, expect, it } from 'vitest';
import { inVerlaengerung, minutenRegeln, regulaereSpielminute, regulaereSpielminuteKurz, spielminute, type SpielminuteEingabe } from '../spielminute';

const MIN = 60_000;
const ms = (minuten: number, sekunden = 0) => minuten * MIN + sekunden * 1000;
/** 2 mal 10 Minuten. */
const REGELN = { abschnitte: 2, regulaerEndeMs: ms(20) } as const;

function regulaer(clockMs: number, abschnitt: number, mitRegeln: boolean): ReturnType<typeof spielminute> {
  const eingabe: SpielminuteEingabe = {
    clockMs, abschnitt, phase: 'regular', regulaerEndeMs: mitRegeln ? REGELN.regulaerEndeMs : null, verlaengerungAbMs: null,
    abschnitte: mitRegeln ? REGELN.abschnitte : null,
  };
  return spielminute(eingabe);
}

const BEIDE = [false, true] as const;

describe('@AE-021 Spielminute durchlaufend über das ganze Spiel (angefangene Minuten)', () => {
  describe.each(BEIDE)('Abschnittslänge bekannt: %s', (mitRegeln) => {
    it('@AE-021 vorwärts, 1. Halbzeit, gespielt 0:30 → 1\'', () => {
      expect(regulaer(ms(0, 30), 1, mitRegeln)).toEqual({ text: "1'", kurz: '1', zahl: 1 });
    });
    it('@AE-021 vorwärts, 1. Halbzeit, gespielt 9:59 → 10\'', () => {
      expect(regulaer(ms(9, 59), 1, mitRegeln)).toEqual({ text: "10'", kurz: '10', zahl: 10 });
    });
    it('@AE-021 vorwärts, 2. Halbzeit, gespielt 2:05 (kumulativ 12:05) → 13\'', () => {
      expect(regulaer(ms(10) + ms(2, 5), 2, mitRegeln)).toEqual({ text: "13'", kurz: '13', zahl: 13 });
    });
    it('@AE-021 rückwärts, 2. Halbzeit, Restzeit 6:10, also gespielt 3:50 (kumulativ 13:50) → 14\'', () => {
      expect(regulaer(ms(10) + ms(3, 50), 2, mitRegeln)).toEqual({ text: "14'", kurz: '14', zahl: 14 });
    });
    it('@AE-021 vorwärts, 1. Halbzeit, gespielt 2:30 (2:00 bis 2:59 ist die 3. Minute) → 3\'', () => {
      expect(regulaer(ms(2, 30), 1, mitRegeln)).toEqual({ text: "3'", kurz: '3', zahl: 3 });
    });
  });

  it('@AE-021 Gegenbeispiel: ganze Minute mitten im Abschnitt (2:00) beginnt die 3. Minute, nicht die 2.', () => {
    expect(regulaer(ms(2), 1, true)?.zahl).toBe(3);
    expect(regulaer(ms(2), 1, false)?.zahl).toBe(3);
  });

  it('@AE-021 Gegenbeispiel: Sekunden allein genügen nicht – 0:59,999 ist noch die 1. Minute, 1:00,000 die 2.', () => {
    expect(regulaer(59_999, 1, true)?.zahl).toBe(1);
    expect(regulaer(60_000, 1, true)?.zahl).toBe(2);
  });

  it('@AE-021 Zt2: ohne gespeicherte Zeit gibt es keine Minute', () => {
    expect(spielminute({ clockMs: null, abschnitt: 1, phase: 'regular', regulaerEndeMs: null, verlaengerungAbMs: null })).toBeNull();
    expect(spielminute({ clockMs: undefined, abschnitt: 1, phase: 'regular', regulaerEndeMs: null, verlaengerungAbMs: null })).toBeNull();
  });

  it('@AE-021 Gegenbeispiel: ist der Abschnitt unbekannt, wird nichts auf einen Abschnitt gekappt – 12:20 bleibt 13\'', () => {
    const minute = spielminute({ clockMs: ms(12, 20), abschnitt: null, phase: 'regular', regulaerEndeMs: REGELN.regulaerEndeMs, verlaengerungAbMs: null, abschnitte: 2 });
    expect(minute?.text).toBe("13'");
  });

  it('@AE-021 Anfang des Spiels (0:00) ist die 1. Minute, nie die 0.', () => {
    expect(regulaer(0, 1, true)?.zahl).toBe(1);
  });
});

describe('@AE-022 Grenzen der Spielminute', () => {
  it('@AE-022 genau am Ende der 1. Halbzeit (gespielt 10:00) → 10\' (nicht 11\')', () => {
    expect(regulaer(ms(10), 1, true)).toEqual({ text: "10'", kurz: '10', zahl: 10 });
  });

  it('@AE-022 in der Halbzeitpause → 10\' (die Uhr steht dort auf dem Ende des Abschnitts, Abschnitt 1: dieselbe Eingabe wie „genau 10:00“)', () => {
    expect(regulaer(ms(10), 1, true)?.text).toBe("10'");
  });

  it('@AE-022 Gegenbeispiel: eine Sekunde vor dem Ende der 1. Halbzeit (9:59) ist ebenfalls 10\', 10:00,001 aber schon Nachspiel 10(+1)', () => {
    expect(regulaer(ms(9, 59), 1, true)?.text).toBe("10'");
    expect(regulaer(ms(10) + 1, 1, true)?.text).toBe('10(+1)');
  });

  // F-2 (PO 05.12.2026 „F1-3 passt“): steht die Uhr in der Pause nach verspätetem Pfiff bei 10:30, bleibt es „10(+1)“
  it('@AE-022 F-2 Halbzeitpause mit Uhr bei 10:30 (verspäteter Pfiff) → 10(+1)', () => {
    expect(regulaer(ms(10, 30), 1, true)?.text).toBe('10(+1)');
  });

  // F-3 (PO 05.12.2026): das Nachspiel zählt ab dem eingestellten Ende, in der 2. Halbzeit ab gespielt 20:00
  it('@AE-022 F-3 Nachspiel zählt ab dem eingestellten Ende: 20:00 → 20\', 20:00,001 → 20(+1), 21:00 → 20(+1), 21:00,001 → 20(+2)', () => {
    expect(regulaer(ms(20), 2, true)?.text).toBe("20'");
    expect(regulaer(ms(20) + 1, 2, true)?.text).toBe('20(+1)');
    expect(regulaer(ms(21), 2, true)?.text).toBe('20(+1)');
    expect(regulaer(ms(21) + 1, 2, true)?.text).toBe('20(+2)');
  });

  // Entschieden (Daniel 04.12.2026, Frage M1 „Tor bei 10:30 nach verspätetem Pfiff“: „10(+1)“; Rechenregel bestätigt „Ja Vorschlag passt“)
  it('@AE-022 1. Halbzeit, Tor bei 10:30 nach verspätetem Pfiff → 10(+1)', () => {
    expect(regulaer(ms(10, 30), 1, true)).toEqual({ text: '10(+1)', kurz: '10(+1)', zahl: 11 });
  });

  it('@AE-022 Gegenbeispiel zu 10:30: weder 10\' (gedeckelt) noch 11\' (angefangene Minute) – ohne Regeln bleibt es mangels Abschnittslänge bei 11', () => {
    expect(regulaer(ms(10, 30), 1, true)?.text).not.toBe("10'");
    expect(regulaer(ms(10, 30), 1, true)?.text).not.toBe("11'");
    expect(regulaer(ms(10, 30), 1, false)?.text).toBe("11'");
  });

  // Bestätigt (Daniel 04.12.2026, „Ja Vorschlag passt“): letzte Minute des Abschnitts plus jede angefangene Minute darüber
  it('@AE-022 1. Halbzeit, Tor bei genau 11:00 → 10(+1)', () => {
    expect(regulaer(ms(11), 1, true)?.text).toBe('10(+1)');
  });

  it('@AE-022 1. Halbzeit, Tor eine Tausendstelsekunde nach 11:00 → 10(+2) (keine Lücke: nach 10(+1) kommt 10(+2), nicht 12\')', () => {
    expect(regulaer(ms(11) + 1, 1, true)?.text).toBe('10(+2)');
  });

  it('@AE-022 2. Halbzeit, Tor bei gespielt 20:30 nach verspätetem Pfiff → 20(+1); genau 20:00 bleibt 20\'', () => {
    expect(regulaer(ms(20, 30), 2, true)?.text).toBe('20(+1)');
    expect(regulaer(ms(20), 2, true)?.text).toBe("20'");
  });

  // F-3, Beispielzeile des Records: 2. Halbzeit beginnt 30 s später und endet erst bei 20:30, das Nachspiel zählt ab dem eingestellten Ende 20:00
  it('@AE-022 F-3 2. Halbzeit endet erst bei 20:30, Tor bei gespielt 20:10 → 20(+1)', () => {
    expect(regulaer(ms(20, 10), 2, true)?.text).toBe('20(+1)');
  });

  it('@AE-022 Gegenbeispiel erste Sekunde der 2. Halbzeit (10:00,5 und genau 10:00 im Abschnitt 2) ist die 11. Minute', () => {
    expect(regulaer(ms(10) + 500, 2, true)?.text).toBe("11'");
    expect(regulaer(ms(10), 2, true)?.text).toBe("11'");
  });

  it('@AE-022 Gegenbeispiel: ohne Abschnittslänge zählt nur die angefangene Minute (10:00 im Abschnitt 1 wäre dort 11) – deshalb reichen alle Aufrufer die Regeln durch (@AE-023)', () => {
    expect(regulaer(ms(10), 1, false)?.zahl).toBe(11);
  });

  it('@AE-022 Ende der 2. Halbzeit (gespielt 20:00, Abschnitt 2) bleibt 20\'', () => {
    expect(regulaer(ms(20), 2, true)?.text).toBe("20'");
  });

  it('@AE-022 in der 2. Minute der Verlängerung (Spiel von 2 mal 10 Minuten) → 20(+2)', () => {
    const minute = spielminute({ clockMs: ms(20) + ms(1, 30), abschnitt: 3, phase: 'overtime', regulaerEndeMs: ms(20), verlaengerungAbMs: ms(20) });
    expect(minute?.text).toBe('20(+2)');
  });

  it('@AE-022 30 Sekunden nach dem Anpfiff der Verlängerung, obwohl der reguläre Abpfiff 40 Sekunden zu spät kam → 20(+1)', () => {
    const minute = spielminute({
      clockMs: ms(20, 40) + ms(0, 30), abschnitt: 3, phase: 'overtime', regulaerEndeMs: ms(20), verlaengerungAbMs: ms(20, 40),
    });
    expect(minute?.text).toBe('20(+1)');
  });

  it('@AE-022 Gegenbeispiel zur Zeile davor: zählte n ab dem eingestellten Ende statt ab dem Anpfiff, käme 20(+2) heraus', () => {
    const vomAnpfiff = spielminute({ clockMs: ms(21, 10), abschnitt: 3, phase: 'overtime', regulaerEndeMs: ms(20), verlaengerungAbMs: ms(20, 40) });
    expect(vomAnpfiff?.text).toBe('20(+1)');
    expect(vomAnpfiff?.text).not.toBe('20(+2)');
  });

  it('@AE-022 in der 1. Minute der Verlängerung eines Spiels von 7 Minuten → 7(+1)', () => {
    const minute = spielminute({ clockMs: ms(7, 30), abschnitt: 2, phase: 'overtime', regulaerEndeMs: ms(7), verlaengerungAbMs: ms(7) });
    expect(minute?.text).toBe('7(+1)');
  });

  // F-24: Deutung „n läuft über beide Hälften der Verlängerung durch“, Record AE Z11, noch nicht vom Product Owner bestätigt
  it.todo('@AE-022 in der 2. Hälfte der Verlängerung, gespielt 3:10 seit Beginn der Verlängerung → 20(+4) (Deutung F-24 offen)');

  it('@AE-022 nach der Verlängerung, im Strafstoßschießen → ohne Minute', () => {
    expect(spielminute({ clockMs: ms(25), abschnitt: 3, phase: 'shootout', regulaerEndeMs: ms(20), verlaengerungAbMs: ms(20) })).toBeNull();
  });

  it('@AE-022 Gegenbeispiel: Verlängerung ohne bekannte reguläre Spielzeit ergibt keine erfundene Minute', () => {
    expect(spielminute({ clockMs: ms(21), abschnitt: 3, phase: 'overtime', regulaerEndeMs: null, verlaengerungAbMs: null })).toBeNull();
  });
});

describe('Hilfen für die Anzeigen (@AE-023: dieselbe Zahl überall)', () => {
  it('@AE-023 Tor bei 12:20 → 13 (aus clockMs), auch wenn nur ganze Sekunden vorliegen (Altbestand)', () => {
    expect(regulaereSpielminute({ clockMs: ms(12, 20), section: 2 }, REGELN)).toBe(13);
    expect(regulaereSpielminute({ timestampSeconds: 12 * 60 + 20, section: 2 })).toBe(13);
  });

  it('@AE-023 Grenzfall 10:00 im Abschnitt 1: mit Regeln 10, in der Verlängerung die durchlaufende Zahl (bis PR-25 unverändert)', () => {
    expect(regulaereSpielminute({ clockMs: ms(10), section: 1 }, REGELN)).toBe(10);
    expect(regulaereSpielminute({ clockMs: ms(21, 30), section: 3 }, REGELN)).toBe(22);
  });

  it('@AE-023 Kurzform für Zuschauer, Export und Texte: „13“, bei 10:30 „10(+1)“, in der Verlängerung die durchlaufende Zahl', () => {
    expect(regulaereSpielminuteKurz({ clockMs: ms(12, 20), section: 2 }, REGELN).kurz).toBe('13');
    expect(regulaereSpielminuteKurz({ clockMs: ms(10, 30), section: 1 }, REGELN).kurz).toBe('10(+1)');
    expect(regulaereSpielminuteKurz({ clockMs: ms(21, 30), section: 3 }, REGELN).kurz).toBe('22');
  });

  it('@AE-023 inVerlaengerung: Abschnitt größer als die regulären Abschnitte, nur mit bekannten Regeln', () => {
    expect(inVerlaengerung(3, REGELN)).toBe(true);
    expect(inVerlaengerung(2, REGELN)).toBe(false);
    expect(inVerlaengerung(3, null)).toBe(false);
    expect(inVerlaengerung(undefined, REGELN)).toBe(false);
  });

  it('@AE-023 minutenRegeln: Abschnitte mal Dauer in ms, unbrauchbare Werte ergeben null', () => {
    expect(minutenRegeln(2, 600)).toEqual({ abschnitte: 2, regulaerEndeMs: ms(20) });
    expect(minutenRegeln(0, 600)).toBeNull();
    expect(minutenRegeln(2, 0)).toBeNull();
  });
});
