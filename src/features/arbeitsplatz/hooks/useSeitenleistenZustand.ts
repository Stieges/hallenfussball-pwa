/**
 * useSeitenleistenZustand – Zustand der Seitenleisten je Gerät (@AB-012, @AB-013).
 * Je Gerät (nicht je Turnier, nicht in der Adresse, @AB-031), im `localStorage`; ohne Gedächtnis gilt der Start nach Fenstergröße.
 * Der Start nach Fenstergröße wird beim Öffnen festgehalten: Ändert Olli die Fenstergröße ohne zu tippen, bleiben die Leisten, wie sie gestartet sind (@AB-013).
 * Ohne `localStorage` (privater Modus, gesperrt) bleibt der Wert für diese Sitzung im Speicher. Muster `useTastenkuerzelAn`.
 */
import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import { seitenleistenNach, type SeitenleistenAktion, type SeitenleistenZustand } from '../model/seitenleisten';

export const SEITENLEISTEN_SCHLUESSEL = 'hallenfussball:arbeitsplatz:seitenleisten';
const EREIGNIS = 'hallenfussball:arbeitsplatz:seitenleisten';

let sitzung: string | null = null;

function lies(): string | null {
  try {
    return window.localStorage.getItem(SEITENLEISTEN_SCHLUESSEL) ?? sitzung;
  } catch {
    return sitzung;
  }
}

function abonniere(onChange: () => void): () => void {
  window.addEventListener(EREIGNIS, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(EREIGNIS, onChange);
    window.removeEventListener('storage', onChange);
  };
}

function parse(roh: string | null): SeitenleistenZustand | null {
  if (roh === null) {
    return null;
  }
  try {
    const wert: unknown = JSON.parse(roh);
    if (typeof wert === 'object' && wert !== null && 'links' in wert && 'rechts' in wert) {
      const { links, rechts } = wert;
      return typeof links === 'boolean' && typeof rechts === 'boolean' ? { links, rechts } : null;
    }
  } catch {
    /* kaputtes Gedächtnis: Start nach Fenstergröße */
  }
  return null;
}

function schreibe(zustand: SeitenleistenZustand): void {
  const roh = JSON.stringify(zustand);
  try {
    window.localStorage.setItem(SEITENLEISTEN_SCHLUESSEL, roh);
    sitzung = null;
  } catch {
    sitzung = roh; // Schreiben scheitert (Speicher voll, privater Modus): der Wert gilt für diese Sitzung
  }
  window.dispatchEvent(new Event(EREIGNIS));
}

export function useSeitenleistenZustand(startBeimOeffnen: SeitenleistenZustand): {
  zustand: SeitenleistenZustand;
  aktion: (aktion: SeitenleistenAktion) => void;
} {
  const [start] = useState(startBeimOeffnen);
  const roh = useSyncExternalStore(abonniere, lies, () => null);
  const gemerkt = useMemo(() => parse(roh), [roh]);
  const zustand = gemerkt ?? start;
  const aktion = useCallback(
    (a: SeitenleistenAktion) => {
      const aktuell = parse(lies()) ?? start;
      const neu = seitenleistenNach(aktuell, a);
      if (neu !== aktuell) {
        schreibe(neu);
      }
    },
    [start],
  );
  return { zustand, aktion };
}
