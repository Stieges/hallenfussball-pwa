/**
 * useFeldBeimOeffnen – das Feld beim Öffnen des Arbeitsplatzes (@AB-036), erst festgelegt, wenn der Engine-Stand des Geräts da ist.
 *
 * Nennt die Adresse ein gültiges Feld, gilt es sofort. Fehlt es, wird es erst gewählt (und per `replace` in die Adresse geschrieben),
 * sobald der Engine-Stand da ist, spätestens nach `FRIST_MS`: vorher kennt das Gerät das laufende Spiel eines anderen Geräts noch nicht
 * (lokale Kopie „angesetzt“) und würde Feld 1 festschreiben (@AB-036 Zeile 2). Bis dahin gilt „lädt“.
 */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { feldBeimOeffnen } from '../model/feldBeimOeffnen';

/** Wartet das Gerät offline oder bei langsamer Antwort auf den Engine-Stand, gilt nach dieser Zeit der Stand der lokalen Kopie. */
export const FRIST_MS = 3000;
const FELD = 'f';

export interface FeldBeimOeffnenEingabe {
  anzahlFelder: number;
  /** Felder (1-basiert), auf denen ein Spiel läuft oder ruht. */
  felderMitLaufendemSpiel: readonly number[];
  zuletztGesehen: number | null;
  /** Der Engine-Stand des Geräts ist da. */
  engineBereit: boolean;
}

export function useFeldBeimOeffnen({ anzahlFelder, felderMitLaufendemSpiel, zuletztGesehen, engineBereit }: FeldBeimOeffnenEingabe): { gewaehlt: number; festgelegt: boolean } {
  const [params, setParams] = useSearchParams();
  const [fristAbgelaufen, setFristAbgelaufen] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => { setFristAbgelaufen(true); }, FRIST_MS);
    return () => { clearTimeout(id); };
  }, []);

  const adresse = params.get(FELD);
  const gewaehlt = feldBeimOeffnen({ anzahlFelder, adresseFeld: adresse, felderMitLaufendemSpiel, zuletztGesehen });
  const adresseGilt = adresse !== null && Number(adresse) === gewaehlt;
  const bereit = engineBereit || fristAbgelaufen;
  const festgelegt = anzahlFelder <= 1 || adresseGilt;
  useEffect(() => {
    if (festgelegt || !bereit) { return; }
    setParams((alt) => { const neu = new URLSearchParams(alt); neu.set(FELD, String(gewaehlt)); return neu; }, { replace: true });
  }, [festgelegt, bereit, gewaehlt, setParams]);
  return { gewaehlt, festgelegt };
}
