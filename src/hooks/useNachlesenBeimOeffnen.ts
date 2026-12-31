/**
 * @FU-155 (hf-l5lj): Nach dem Öffnen kommt der Stand des Servers auch dann an, wenn der erste Abruf ihn verpasst hat.
 *
 * - `useNachlesenBeiVerbindung`: der erste Abruf kann VOR einer Änderung gelesen haben, der Kanal steht erst DANACH.
 *   Darum wird einmal nachgelesen, sobald Turnier-Kanal UND Änderungssignal beigetreten sind (vorher bliebe die Lücke des
 *   fehlenden Kanals offen). Kommt einer nicht, wird nach einer Frist trotzdem gelesen, und bei seinem Beitritt noch einmal.
 * - `useErneutLesen`: der Abruf scheiterte oder blieb ohne Antwort, obwohl Netz da ist: wenige neue Versuche mit
 *   wachsendem Abstand, nicht im verborgenen Tab und nicht ohne Netz (dafür gibt es die Netz-Rückkehr).
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { ServerAbruf } from '../core/repositories/ITournamentRepository';
import type { Tournament } from '../core/models/types';
import { createPushCoalescer } from './coalescePushes';

export const ZWEITER_KANAL_FRIST_MS = 5000;
export const ERNEUT_LESEN_ABSTAENDE_MS: readonly number[] = [3000, 6000, 12000, 24000];

export type Verbindungsweg = 'turnierKanal' | 'aenderungsSignal';

/** Wie `changedCopy` im Repository: sichtbar gleich, die bestätigte Basis-Version zählt nicht. */
export const gleicherStand = (a: Tournament, b: Tournament): boolean =>
    JSON.stringify({ ...a, serverVersion: undefined }) === JSON.stringify({ ...b, serverVersion: undefined });

/**
 * A-08f3b2-F (I-1): Pushes eines Turniers bündeln (Debounce + Max-Wait), dann EIN frisches Lesen. `anstossen` = der Server hat
 * etwas gemeldet (`mitAnlass`); `nachlesen` = ohne Anlass (`ohneAnlass`). Fällt beides zusammen, zählt der Anlass.
 */
export function useNachleseBuendler(mitAnlass: () => void, ohneAnlass: () => void): { anstossen: () => void; nachlesen: () => void } {
    const anlass = useRef(false);
    const lesenRef = useRef({ mitAnlass, ohneAnlass }); // ein Bündler je Hook, liest immer mit den aktuellen Funktionen
    lesenRef.current = { mitAnlass, ohneAnlass };
    const buendler = useMemo(() => createPushCoalescer(() => {
        const gemeldet = anlass.current;
        anlass.current = false;
        if (gemeldet) { lesenRef.current.mitAnlass(); } else { lesenRef.current.ohneAnlass(); }
    }), []);
    useEffect(() => () => { buendler.cancel(); }, [buendler]);
    const anstossen = useCallback((): void => { anlass.current = true; buendler.trigger(); }, [buendler]);
    return { anstossen, nachlesen: buendler.trigger };
}

/** Liefert `melde`: `true`, wenn es der erste Beitritt dieses Wegs war (dann ist das Lesen hier geregelt). */
export function useNachlesenBeiVerbindung(tournamentId: string, enabled: boolean, lesen: () => void): (weg: Verbindungsweg) => boolean {
    const beigetreten = useRef(new Set<Verbindungsweg>());
    const frist = useRef<ReturnType<typeof setTimeout>>(undefined);
    const lesenRef = useRef(lesen);
    lesenRef.current = lesen;

    useEffect(() => {
        const wege = beigetreten.current;
        return () => {
            clearTimeout(frist.current);
            wege.clear();
        };
    }, [tournamentId, enabled]);

    return useCallback((weg: Verbindungsweg): boolean => {
        const wege = beigetreten.current;
        if (wege.has(weg)) { return false; }
        wege.add(weg);
        clearTimeout(frist.current);
        if (wege.size === 2) {
            lesenRef.current();
        } else {
            frist.current = setTimeout(() => { lesenRef.current(); }, ZWEITER_KANAL_FRIST_MS);
        }
        return true;
    }, []);
}

export function useErneutLesen(tournamentId: string, serverAbruf: ServerAbruf | 'laeuft', lesen: () => Promise<void>): void {
    const ohneAntwort = serverAbruf === 'fehler' || serverAbruf === 'abgelaufen';
    const lesenRef = useRef(lesen);
    lesenRef.current = lesen;

    useEffect(() => {
        if (!ohneAntwort) { return undefined; }
        let versuch = 0;
        let beendet = false;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const plane = (): void => {
            if (beendet || versuch >= ERNEUT_LESEN_ABSTAENDE_MS.length) { return; }
            timer = setTimeout(() => {
                if (document.visibilityState === 'hidden' || !navigator.onLine) { plane(); return; } // kein Versuch verbraucht
                versuch += 1;
                void lesenRef.current().then(plane);
            }, ERNEUT_LESEN_ABSTAENDE_MS[versuch]);
        };
        plane();
        return () => {
            beendet = true;
            clearTimeout(timer);
        };
    }, [ohneAntwort, tournamentId]);
}
