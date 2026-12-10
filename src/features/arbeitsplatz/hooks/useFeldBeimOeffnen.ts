/**
 * useFeldBeimOeffnen – das Feld beim Öffnen des Arbeitsplatzes (@AB-036), erst festgelegt, wenn der Engine-Stand des Geräts da ist.
 *
 * Nennt die Adresse ein gültiges Feld, gilt es sofort. Fehlt es, wird es erst gewählt (und per `replace` in die Adresse geschrieben),
 * sobald der Engine-Stand da ist: vorher kennt das Gerät das laufende Spiel eines anderen Geräts noch nicht (lokale Kopie „angesetzt“)
 * und würde Feld 1 festschreiben (@AB-036 Zeile 2). Bis dahin gilt „lädt“. Dauert es länger als `FRIST_MS` (schwaches Netz), zeigt die
 * Seite Feld 1 nur vorläufig (`anzeigen`), OHNE es in die Adresse zu schreiben; kommt der Engine-Stand danach, springt die Anzeige auf das
 * Feld mit dem laufenden Spiel, solange Olli nicht selbst ein Feld gewählt hat (dann steht `f` schon in der Adresse).
 */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { feldBeimOeffnen } from '../model/feldBeimOeffnen';

/** Dauert der Engine-Stand länger, zeigt die Seite nach dieser Zeit vorläufig Feld 1 (ohne es festzuschreiben). */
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

export function useFeldBeimOeffnen({ anzahlFelder, felderMitLaufendemSpiel, zuletztGesehen, engineBereit }: FeldBeimOeffnenEingabe): { gewaehlt: number; festgelegt: boolean; anzeigen: boolean } {
  const [params, setParams] = useSearchParams();
  const [fristAbgelaufen, setFristAbgelaufen] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => { setFristAbgelaufen(true); }, FRIST_MS);
    return () => { clearTimeout(id); };
  }, []);

  const adresse = params.get(FELD);
  const gewaehlt = feldBeimOeffnen({ anzahlFelder, adresseFeld: adresse, felderMitLaufendemSpiel, zuletztGesehen });
  const adresseGilt = adresse !== null && Number(adresse) === gewaehlt;
  const festgelegt = anzahlFelder <= 1 || adresseGilt;
  // Geschrieben wird nur mit dem Engine-Stand (nie wegen der Frist): sonst bliebe ein vorläufiges Feld 1 für immer stehen
  useEffect(() => {
    if (festgelegt || !engineBereit) { return; }
    setParams((alt) => { const neu = new URLSearchParams(alt); neu.set(FELD, String(gewaehlt)); return neu; }, { replace: true });
  }, [festgelegt, engineBereit, gewaehlt, setParams]);
  return { gewaehlt, festgelegt, anzeigen: festgelegt || fristAbgelaufen };
}
