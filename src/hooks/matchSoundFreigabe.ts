/**
 * Ton für das Spielende freigeben (`useMatchSound`, @HT-063). iPhone-Safari erlaubt Ton ohne Antippen nur auf dem Audio-Element,
 * das selbst einmal in einer Nutzergeste mit `play()` angestoßen wurde. Deshalb bekommt das Element der Hupe die Geste.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * In der Nutzergeste aufrufen: `play()` und sofort `pause()`, dabei stumm geschaltet (iOS beachtet `volume` nicht), hörbar ist nichts.
 * Geht auch, solange das Element noch keine Quelle hat. Eine klingende Hupe bleibt unberührt.
 * `false` = das Gerät hat die Geste nicht gelten lassen.
 */
function gibTonElementFrei(audio: HTMLAudioElement): Promise<boolean> {
  if (!audio.paused) { return Promise.resolve(true); }
  const vorher = audio.muted;
  audio.muted = true;
  const gespielt = Promise.resolve(audio.play());
  audio.pause();
  audio.muted = vorher;
  // Das sofortige `pause()` bricht das Abspielen ab (AbortError): erlaubt war es trotzdem
  return gespielt.then(() => true, (fehler: unknown) => (fehler as { name?: string }).name !== 'NotAllowedError');
}

const GESTEN = ['click', 'touchend', 'keydown'] as const;

/**
 * Freigabe des Hupen-Elements: `gibFrei` in einer Nutzergeste rufen (setzt `isActivated`). Zusätzlich gibt jedes Antippen auf
 * der Seite das Element still frei, auch nach einem Neuladen mitten im Spiel; das Abzeichen „Ton aus“ bleibt dabei stehen,
 * damit sich an der Oberfläche nichts ändert (@SL-183).
 */
export function useTonFreigabe(tonElement: () => HTMLAudioElement, aktiv: boolean): { isActivated: boolean; gibFrei: () => Promise<boolean> } {
  const [isActivated, setIsActivated] = useState(false);
  const freiRef = useRef(false);

  const entsperre = useCallback(async () => {
    if (!freiRef.current && (await gibTonElementFrei(tonElement()))) {
      freiRef.current = true;
    }
    return freiRef.current;
  }, [tonElement]);

  const gibFrei = useCallback(async () => {
    const frei = await entsperre();
    if (frei) {
      setIsActivated(true);
    }
    return frei;
  }, [entsperre]);

  useEffect(() => {
    if (!aktiv) { return; }
    // Eine abgelehnte Geste (Wischen) meldet nichts, die nächste zählt wieder
    const beiGeste = (): void => {
      if (!freiRef.current) { void entsperre(); }
    };
    // Einfang-Phase am Dokument: greift auch, wenn ein Element das Ereignis anhält; `touchend`, weil iOS ohne Klickziel keinen `click` schickt
    GESTEN.forEach((art) => { document.addEventListener(art, beiGeste, true); });
    return () => { GESTEN.forEach((art) => { document.removeEventListener(art, beiGeste, true); }); };
  }, [aktiv, entsperre]);

  return { isActivated, gibFrei };
}
