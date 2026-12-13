import type { ChecklistenEingabe, ChecklistenZeile, Messwerte, TurnierSicht } from '../zeile';

/** Mittwoch, 10.12.2026, 11:00 Ortszeit (Europe/Berlin). */
export const JETZT = new Date('2026-12-10T10:00:00Z');
export const GEMESSEN = new Date('2026-12-10T09:58:00Z');

/** Turniertag je Lage, bezogen auf JETZT. */
export const DATUM = {
  in5Tagen: '2026-12-15',
  morgen: '2026-12-11',
  heute: '2026-12-10',
} as const;

export function turnier(ueberschreibe: Partial<TurnierSicht> = {}): TurnierSicht {
  return {
    name: 'Hallencup Süd',
    datum: DATUM.in5Tagen,
    startzeit: '09:00',
    anzahlTeams: 6,
    teams: ['Adler', 'Bären', 'Condore', 'Delfine', 'Eulen', 'Falken'].map((name, i) => ({ id: `t${i + 1}`, name })),
    spielplanErzeugt: true,
    trikotfarben: { spieleGesamt: 15, spieleMitProblem: 0 },
    fertiggestellt: true,
    beendet: false,
    gast: false,
    ...ueberschreibe,
  };
}

/** Alles gemessen und in Ordnung. */
export function messwerte(ueberschreibe: Partial<Messwerte> = {}): Messwerte {
  return {
    onlineGeteilt: { wert: true, gemessenUm: GEMESSEN },
    felderOhneHelfer: { wert: [], gemessenUm: GEMESSEN },
    wartendeAnfragen: { wert: 0, gemessenUm: GEMESSEN },
    unversendeteAenderungen: { wert: 0, gemessenUm: GEMESSEN },
    ...ueberschreibe,
  };
}

export function eingabe(
  t: Partial<TurnierSicht> = {},
  m: Partial<Messwerte> = {},
  rest: Partial<Omit<ChecklistenEingabe, 'turnier' | 'messwerte'>> = {},
): ChecklistenEingabe {
  return {
    turnier: turnier(t),
    jetzt: JETZT,
    zeitzone: 'Europe/Berlin',
    netz: 'da',
    rolle: 'turnierleitung',
    messwerte: messwerte(m),
    ...rest,
  };
}

export function zeile(ueberschreibe: Partial<ChecklistenZeile> = {}): ChecklistenZeile {
  return {
    schluessel: 'x',
    art: 'teamname',
    herkunft: 'V1',
    stand: 'offen',
    sichtbarFuer: 'berechtigte',
    ziel: { punkt: 'teams' },
    parameter: {},
    abhakbar: false,
    ...ueberschreibe,
  };
}

export function finde(zeilen: readonly ChecklistenZeile[], art: ChecklistenZeile['art']): ChecklistenZeile[] {
  return zeilen.filter((z) => z.art === art);
}
