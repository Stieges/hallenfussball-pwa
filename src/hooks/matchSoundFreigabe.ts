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
 * Freigabe des Hupen-Elements: `gibFrei` in einer Nutzergeste rufen; zusätzlich gibt jedes Antippen auf der Seite frei,
 * auch nach einem Neuladen mitten im Spiel. `isActivated` wird erst wahr, wenn das Gerät eine Geste gelten ließ.
 */
export function useTonFreigabe(tonElement: () => HTMLAudioElement, aktiv: boolean): { isActivated: boolean; gibFrei: () => Promise<boolean> } {
  const [isActivated, setIsActivated] = useState(false);
  const freiRef = useRef(false);

  const gibFrei = useCallback(async () => {
    const frei = freiRef.current || (await gibTonElementFrei(tonElement()));
    if (frei) {
      freiRef.current = true;
      setIsActivated(true);
    }
    return frei;
  }, [tonElement]);

  useEffect(() => {
    if (!aktiv) { return; }
    // Eine abgelehnte Geste (Wischen) meldet nichts, die nächste zählt wieder
    const beiGeste = (): void => {
      if (!freiRef.current) { void gibFrei(); }
    };
    // Einfang-Phase am Dokument: greift auch, wenn ein Element das Ereignis anhält; `touchend`, weil iOS ohne Klickziel keinen `click` schickt
    GESTEN.forEach((art) => { document.addEventListener(art, beiGeste, true); });
    return () => { GESTEN.forEach((art) => { document.removeEventListener(art, beiGeste, true); }); };
  }, [aktiv, gibFrei]);

  return { isActivated, gibFrei };
}
