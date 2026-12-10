/**
 * useFeldBeimOeffnen – das Feld beim Öffnen des Arbeitsplatzes (@AB-036). Die lokale Kopie geht vor (@AB-046 Zeile 1: der Stand vom Gerät steht sofort da).
 *
 * Nennt die Adresse ein gültiges Feld, gilt es. Fehlt es, gilt SOFORT das vorläufige Feld aus der lokalen Kopie (laufendes Spiel, sonst Feld 1);
 * es wird noch nicht in die Adresse geschrieben. Erst wenn der Engine-Stand des Geräts da ist, wird das Feld festgelegt (`replace`, kein Verlaufseintrag):
 * das Spiel eines anderen Geräts kennt die lokale Kopie vielleicht noch nicht, der Engine-Stand berichtigt das vorläufige Feld (@AB-036 Zeile 2).
 * Hat Olli selbst ein Feld gewählt, steht `f` schon in der Adresse und der Engine-Stand überstimmt ihn nicht.
 */
import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { feldBeimOeffnen } from '../model/feldBeimOeffnen';

const FELD = 'f';

export interface FeldBeimOeffnenEingabe {
  anzahlFelder: number;
  /** Felder (1-basiert), auf denen ein Spiel läuft oder ruht (lokale Kopie, mit Engine-Stand, sobald er da ist). */
  felderMitLaufendemSpiel: readonly number[];
  zuletztGesehen: number | null;
  /** Der Engine-Stand des Geräts ist da. */
  engineBereit: boolean;
}

export function useFeldBeimOeffnen({ anzahlFelder, felderMitLaufendemSpiel, zuletztGesehen, engineBereit }: FeldBeimOeffnenEingabe): { gewaehlt: number; festgelegt: boolean } {
  const [params, setParams] = useSearchParams();
  const adresse = params.get(FELD);
  const gewaehlt = feldBeimOeffnen({ anzahlFelder, adresseFeld: adresse, felderMitLaufendemSpiel, zuletztGesehen });
  const adresseGilt = adresse !== null && Number(adresse) === gewaehlt;
  const festgelegt = anzahlFelder <= 1 || adresseGilt;
  useEffect(() => {
    if (festgelegt || !engineBereit) { return; }
    setParams((alt) => { const neu = new URLSearchParams(alt); neu.set(FELD, String(gewaehlt)); return neu; }, { replace: true });
  }, [festgelegt, engineBereit, gewaehlt, setParams]);
  return { gewaehlt, festgelegt };
}
