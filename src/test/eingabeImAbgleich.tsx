/**
 * Testhilfe für @FU-134: eine Eingabe genau dann, wenn ein neuer Stand gezeichnet ist, ein nachgelagerter Abgleich
 * (`useEffect`) aber noch nicht lief. Bewusst ohne `act()`: `act` spült alle Effekte sofort und schlösse das Fenster.
 *
 * So entsteht das Fenster: Das Zeichnen dauert länger als eine Zeitscheibe des React-Schedulers (5 ms), dadurch gibt
 * dieser vor den nachgelagerten Effekten ab. Die Eingabe steht als nächster Task schon vorher in der Reihe.
 */
import { useLayoutEffect, useState, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { Tournament } from '../types/tournament';

/** Länger als die Zeitscheibe des Schedulers. Rechenzeit, keine Wartezeit auf ein Ergebnis. */
const LANGSAMES_ZEICHNEN_MS = 12;

/** Lässt die eingereihten Tasks samt React-Effekten durchlaufen. */
export async function ruhe(): Promise<void> {
  for (let i = 0; i < 3; i += 1) { await new Promise<void>((fertig) => { setImmediate(fertig); }); }
}

/** Schreibt wie ein Mensch: nativer Wert plus `input`-Ereignis (ohne `act`). */
export function tippe(feld: HTMLInputElement | HTMLTextAreaElement, wert: string): void {
  const prototyp = feld instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototyp, 'value')?.set?.call(feld, wert);
  feld.dispatchEvent(new Event('input', { bubbles: true }));
}

export interface Buehne {
  host: HTMLElement;
  /** Neuer Stand; ist er gezeichnet, ist der Abgleich (falls nachgelagert) fertig. */
  neuerStand: (t: Tournament) => Promise<void>;
  /** Neuer Stand, und `eingabe` läuft im Fenster zwischen Zeichnen und nachgelagertem Abgleich. */
  neuerStandMitEingabe: (t: Tournament, eingabe: () => void) => Promise<void>;
  abbauen: () => Promise<void>;
}

export async function buehne(start: Tournament, zeige: (t: Tournament) => ReactNode): Promise<Buehne> {
  const umgebung = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const vorher = umgebung.IS_REACT_ACT_ENVIRONMENT;
  umgebung.IS_REACT_ACT_ENVIRONMENT = false;

  let setzeStand: ((t: Tournament) => void) | undefined;
  let beimZeichnen: (() => void) | undefined;
  function Huelle() {
    const [stand, setStand] = useState(start);
    setzeStand = setStand;
    useLayoutEffect(() => {
      const einmal = beimZeichnen;
      beimZeichnen = undefined;
      einmal?.();
    }, [stand]);
    return <>{zeige(stand)}</>;
  }

  const host = document.createElement('div');
  document.body.appendChild(host);
  const root: Root = createRoot(host);
  root.render(<Huelle />);
  await ruhe();

  return {
    host,
    neuerStand: async (t) => { setzeStand?.(t); await ruhe(); },
    neuerStandMitEingabe: async (t, eingabe) => {
      await new Promise<void>((fertig, fehler) => {
        beimZeichnen = () => {
          const bis = performance.now() + LANGSAMES_ZEICHNEN_MS;
          while (performance.now() < bis) { /* langsames Zeichnen */ }
          setImmediate(() => {
            try { eingabe(); fertig(); } catch (grund) { fehler(grund instanceof Error ? grund : new Error(String(grund))); }
          });
        };
        setzeStand?.(t);
      });
      await ruhe();
    },
    abbauen: async () => {
      root.unmount();
      host.remove();
      await ruhe();
      umgebung.IS_REACT_ACT_ENVIRONMENT = vorher;
    },
  };
}
