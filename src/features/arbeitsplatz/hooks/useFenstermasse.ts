/**
 * useFenstermasse – Breite, Höhe und Drehung des Fensters für die Weiche `aufbauFuer` (@AB-002, @AB-069).
 * Liest `window.innerWidth`/`innerHeight` (die Breite des Fensters, nicht der Mitte) und hört auf Größenänderung und Drehung.
 */
import { useEffect, useState } from 'react';
import type { FensterMasse } from '../model/aufbauFuer';

function lies(): FensterMasse {
  const breite = typeof window === 'undefined' ? 1440 : window.innerWidth;
  const hoehe = typeof window === 'undefined' ? 900 : window.innerHeight;
  return { breite, hoehe, quer: breite > hoehe };
}

export function useFenstermasse(): FensterMasse {
  const [masse, setMasse] = useState<FensterMasse>(lies);
  useEffect(() => {
    const aktualisiere = (): void => {
      setMasse((alt) => {
        const neu = lies();
        return alt.breite === neu.breite && alt.hoehe === neu.hoehe ? alt : neu;
      });
    };
    window.addEventListener('resize', aktualisiere);
    window.addEventListener('orientationchange', aktualisiere);
    aktualisiere();
    return () => {
      window.removeEventListener('resize', aktualisiere);
      window.removeEventListener('orientationchange', aktualisiere);
    };
  }, []);
  return masse;
}
