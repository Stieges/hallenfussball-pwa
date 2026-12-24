/**
 * @TS-014 / @TS-003 / @TS-010 Schnelle Tipps: Der Router übernimmt die Adresse verzögert. Hier steuert der Test selbst,
 * wann eine geschriebene Adresse ankommt – ohne Pausen und Wartezeiten.
 */
import { describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { useLayoutEffect, useState, type ReactNode } from 'react';
import { Router, createPath, type Location, type Navigator, type To } from 'react-router-dom';
import type { SortColumn } from '../../core/standings/tableSort';
import type { SortPreferenceStore } from '../../core/standings/tableSortPreference';
import { TableSortProvider } from '../TableSortProvider';
import { useTableSortState, type TableSortHandle } from '../useTableSortState';

const store: SortPreferenceStore = { read: () => undefined, write: () => undefined };

function adresse(to: To, state: unknown, key: string): Location {
  const url = new URL(typeof to === 'string' ? to : createPath(to), 'http://test.invalid/');
  return { pathname: url.pathname, search: url.search, hash: url.hash, state, key };
}

/** Router, dessen Navigationen erst auf Zuruf wirken. */
function verzoegerterRouter(start = '/') {
  const offen: Location[] = [];
  let anzahl = 0;
  let setzen: (location: Location) => void = () => undefined;
  let aktuell = adresse(start, null, 'start');
  const zeigen = (location: Location) => { aktuell = location; act(() => setzen(location)); };
  const schreiben = (to: To, state?: unknown) => { anzahl += 1; offen.push(adresse(to, state ?? null, `k${anzahl}`)); };
  const navigator: Navigator = { createHref: (to) => (typeof to === 'string' ? to : createPath(to)), go: () => undefined, push: schreiben, replace: schreiben };
  function naechsteZeigen() {
    const naechste = offen.shift();
    if (naechste) {zeigen(naechste);}
  }
  function Huelle({ children }: { children: ReactNode }) {
    const [location, setLocation] = useState(aktuell);
    useLayoutEffect(() => { setzen = setLocation; }, []);
    return <Router location={location} navigator={navigator}>{children}</Router>;
  }
  return {
    Huelle,
    /** Die älteste offene eigene Adresse kommt an. */
    eineAnkommen: naechsteZeigen,
    alleAnkommen: () => { while (offen.length > 0) {naechsteZeigen();} },
    /** Der Router überspringt Zwischenstände: nur die neueste kommt an. */
    nurLetzteAnkommen: () => { const letzte = offen.pop(); offen.length = 0; if (letzte) {zeigen(letzte);} },
    /** Link, Hashwechsel: verdrängt noch offene eigene Adressen. */
    vonAussen: (url: string) => { offen.length = 0; anzahl += 1; zeigen(adresse(url, null, `k${anzahl}`)); },
    /** Zuvor ausgelöste fremde Änderung (z. B. Reiterwechsel) kommt an; offene eigene Adressen folgen noch. */
    fremdDazwischen: (url: string) => { anzahl += 1; zeigen(adresse(url, null, `k${anzahl}`)); },
    /** Zurück/Vor: derselbe Verlaufseintrag (samt state und key) noch einmal. */
    verlauf: (location: Location) => { offen.length = 0; zeigen(location); },
    aktuell: () => aktuell,
    ts: () => new URLSearchParams(aktuell.search).get('ts'),
    parameter: (name: string) => new URLSearchParams(aktuell.search).get(name),
  };
}

const griffe = new Map<string, TableSortHandle>();
function Gruppe({ id, name = id }: { id: string; name?: string }) {
  const griff = useTableSortState('gruppe', id);
  useLayoutEffect(() => {
    if (griff) {griffe.set(name, griff);}
  }, [griff, name]);
  const stand = griff?.state;
  return <span data-testid={`z-${name}`}>{stand ? `${stand.column}${stand.reversed ? '.r' : ''}` : 'platz'}</span>;
}

function aufbau(start?: string) {
  const router = verzoegerterRouter(start);
  render(
    <router.Huelle>
      <TableSortProvider store={store}><Gruppe id="A" /><Gruppe id="B" /></TableSortProvider>
    </router.Huelle>,
  );
  return router;
}

const tipp = (name: string, spalte: SortColumn) => act(() => griffe.get(name)?.tap(spalte));
const stand = (name: string) => screen.getByTestId(`z-${name}`).textContent;

describe('TableSortProvider mit verzögertem Router', () => {
  it('@TS-003 drei Tipps: die Adresse des 1. Tipps kommt erst nach dem 2. an → dritte Stufe, Platzierung', () => {
    const router = aufbau();
    tipp('A', 'pkt');
    tipp('A', 'pkt');
    router.eineAnkommen();
    expect(stand('A')).toBe('pkt.r');
    tipp('A', 'pkt');
    router.alleAnkommen();
    expect(stand('A')).toBe('platz');
    expect(router.ts()).toBe('');
  });

  it('@TS-014 fünf Tipps auf „Tore“ ohne Pause: jede Stufe zählt, Endstand und Adresse stimmen', () => {
    const router = aufbau();
    const gesehen: (string | null)[] = [];
    tipp('A', 'tore');
    for (let i = 0; i < 4; i += 1) {
      tipp('A', 'tore');
      router.eineAnkommen();
      gesehen.push(stand('A'));
    }
    router.alleAnkommen();
    expect(gesehen).toEqual(['tore.r', 'gegentore', 'gegentore.r', 'platz']);
    expect(stand('A')).toBe('platz');
    expect(router.ts()).toBe('');
  });

  it('@TS-010 Tipps auf zwei Gruppen direkt nacheinander: beide bleiben erhalten', () => {
    const router = aufbau();
    tipp('A', 'tore');
    tipp('B', 'pkt');
    router.eineAnkommen();
    expect(stand('B')).toBe('pkt');
    tipp('B', 'pkt');
    router.alleAnkommen();
    expect(stand('A')).toBe('tore');
    expect(stand('B')).toBe('pkt.r');
    expect(router.ts()).toBe('gA.tore,gB.pkt.r');
  });

  it('@TS-010 Änderung von außen direkt nach einem Tipp gilt sofort', () => {
    const router = aufbau();
    tipp('A', 'tore');
    router.vonAussen('/?ts=gB.pkt.r');
    expect(stand('A')).toBe('platz');
    expect(stand('B')).toBe('pkt.r');
  });

  it('@TS-010 Link, der einem noch offenen früheren eigenen Stand gleicht, gilt', () => {
    const router = aufbau();
    tipp('A', 'pkt');
    tipp('A', 'pkt');
    router.vonAussen('/?ts=gA.pkt');
    expect(stand('A')).toBe('pkt');
  });

  it('@TS-010 Zurück und Vor auf Einträge mit eigenem früheren Stand gelten', () => {
    const router = aufbau();
    tipp('A', 'pkt');
    router.alleAnkommen();
    const erster = router.aktuell();
    tipp('A', 'pkt');
    router.alleAnkommen();
    const zweiter = router.aktuell();
    router.verlauf(erster);
    expect(stand('A')).toBe('pkt');
    router.verlauf(zweiter);
    expect(stand('A')).toBe('pkt.r');
  });

  it('@TS-010 übersprungene Zwischenstände, Endstand wie zu Beginn: ein späterer Link auf einen Zwischenstand gilt', () => {
    const router = aufbau('/?ts=');
    tipp('A', 'pkt');
    tipp('A', 'pkt');
    tipp('A', 'pkt');
    router.nurLetzteAnkommen();
    expect(stand('A')).toBe('platz');
    router.vonAussen('/?ts=gA.pkt');
    expect(stand('A')).toBe('pkt');
  });

  it('@TS-010 zweiter Provider auf derselben Seite: jeder übernimmt die Stände des anderen', () => {
    const router = verzoegerterRouter();
    render(
      <router.Huelle>
        <TableSortProvider store={store}><Gruppe id="A" name="eins" /></TableSortProvider>
        <TableSortProvider store={store}><Gruppe id="A" name="zwei" /></TableSortProvider>
      </router.Huelle>,
    );
    tipp('eins', 'pkt');
    router.alleAnkommen();
    expect(stand('zwei')).toBe('pkt');
    tipp('zwei', 'pkt');
    router.alleAnkommen();
    expect(stand('eins')).toBe('pkt.r');
    tipp('eins', 'sp');
    router.alleAnkommen();
    expect(stand('zwei')).toBe('sp');
  });

  it('@TS-014 `ts` steht schon in der Adresse: fremder Eintrag mit gleichem `ts` zwischen zwei Tipps kostet keinen Tipp', () => {
    const router = aufbau('/?ts=gA.tore');
    tipp('A', 'tore');
    router.fremdDazwischen('/?ts=gA.tore&tab=standings');
    expect(stand('A')).toBe('tore.r');
    tipp('A', 'tore');
    expect(stand('A')).toBe('gegentore');
    router.alleAnkommen();
    expect(stand('A')).toBe('gegentore');
    expect(router.ts()).toBe('gA.gegentore');
  });

  it('@TS-014 ohne `ts` in der Adresse: fremder Eintrag zwischen zwei Tipps kostet keinen Tipp', () => {
    const router = aufbau();
    tipp('A', 'tore');
    router.fremdDazwischen('/?tab=standings');
    tipp('A', 'tore');
    router.eineAnkommen(); // die Adresse des 1. Tipps darf den 2. nicht zurücksetzen
    expect(stand('A')).toBe('tore.r');
    tipp('A', 'tore');
    router.alleAnkommen();
    expect(stand('A')).toBe('gegentore');
    expect(router.ts()).toBe('gA.gegentore');
  });

  it('@TS-014 fremder Eintrag verdrängt den eigenen endgültig: der Tipp bleibt, der nächste bringt Anzeige und Adresse zusammen', () => {
    const router = aufbau('/?ts=gA.tore');
    tipp('A', 'tore');
    router.vonAussen('/?ts=gA.tore&tab=standings');
    expect(stand('A')).toBe('tore.r');
    tipp('A', 'tore');
    router.alleAnkommen();
    expect(stand('A')).toBe('gegentore');
    expect(router.ts()).toBe('gA.gegentore');
  });

  it('@TS-010 nach verdrängtem Schreibvorgang gilt ein Link von außen mit anderem `ts` weiter', () => {
    const router = aufbau('/?ts=gA.tore');
    tipp('A', 'tore');
    router.vonAussen('/?ts=gA.tore&tab=standings');
    router.vonAussen('/?ts=gB.pkt');
    expect(stand('A')).toBe('platz');
    expect(stand('B')).toBe('pkt');
  });

  it('@TS-010 andere Parameter neben `ts` bleiben beim schnellen Tippen erhalten', () => {
    const router = aufbau('/?tab=standings');
    tipp('A', 'pkt');
    tipp('A', 'pkt');
    router.alleAnkommen();
    expect(router.ts()).toBe('gA.pkt.r');
    expect(router.parameter('tab')).toBe('standings');
  });
});
