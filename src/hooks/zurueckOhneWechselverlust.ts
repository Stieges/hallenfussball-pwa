/**
 * @OB-095: `history.back()` wirkt erst später. Wechselt die Seite in der Zwischenzeit, verlässt das `back()` die neue Seite.
 * Deshalb merkt sich dieses Modul, was die App nach dem Aufruf in den Verlauf schreibt, und trägt es auf dem Eintrag nach,
 * auf dem das `back()` landet.
 *
 * Der popstate-Lauscher hängt dauerhaft und seit dem Laden des Moduls (Import in `main.tsx`): Er muss vor dem des Routers
 * angemeldet sein, damit der Router gleich die neue Seite liest. Am `window` gilt die Reihenfolge der Anmeldung – auch die
 * Erfassungsphase zieht einen später angemeldeten Lauscher nicht verlässlich vor (in Chromium beobachtet).
 */

interface Eintrag {
  state: unknown;
  url: string;
}

interface Warten {
  ausstehend: number;
  /** Adresse beim ersten `back()`. */
  start: string;
  /** Was danach neu im Verlauf steht, ältestes zuerst (Seitenwechsel, dann ggf. Dialoge darauf). */
  nachher: Eintrag[];
  merke: (ersetzt: boolean) => void;
  nachtragen: () => void;
  aushaengen: () => void;
  ablauf?: ReturnType<typeof setTimeout>;
}

let warten: Warten | null = null;

const seite = (url: string): string => url.split('?')[0];

/** Hängt sich in `pushState`/`replaceState` ein, bis alle eigenen `back()` angekommen sind. */
function einhaengen(): Warten {
  const start = window.location.href;
  const { pushState, replaceState } = window.history;
  const nachher: Eintrag[] = [];
  let aktiv = true;

  const merke = (ersetzt: boolean) => {
    if (!aktiv || (nachher.length === 0 && window.location.href === start)) {
      return; // noch kein Seitenwechsel (z. B. ein Nachfolger-Dialog auf derselben Seite)
    }
    const eintrag: Eintrag = { state: window.history.state as unknown, url: window.location.href };
    nachher.splice(ersetzt && nachher.length > 0 ? nachher.length - 1 : nachher.length, 1, eintrag);
  };
  const merkePush: History['pushState'] = (...args) => {
    pushState.apply(window.history, args);
    merke(false);
  };
  const merkeReplace: History['replaceState'] = (...args) => {
    replaceState.apply(window.history, args);
    merke(true);
  };
  window.history.pushState = merkePush;
  window.history.replaceState = merkeReplace;

  return {
    ausstehend: 0,
    start,
    nachher,
    merke,
    nachtragen: () => {
      nachher.forEach(({ state, url }, index) => {
        (index === 0 ? replaceState : pushState).call(window.history, state, '', url);
      });
    },
    aushaengen: () => {
      aktiv = false; // bleibt wirkungslos, falls inzwischen jemand anderes darüber eingehängt hat
      if (window.history.pushState === merkePush) {
        window.history.pushState = pushState;
      }
      if (window.history.replaceState === merkeReplace) {
        window.history.replaceState = replaceState;
      }
    },
  };
}

function beenden(): void {
  if (warten) {
    clearTimeout(warten.ablauf);
    warten.aushaengen();
    warten = null;
  }
}

function angekommen(event: PopStateEvent): void {
  if (!warten) {
    return;
  }
  // Wechsel nur des Fragments (Adresszeile, Lesezeichen): meldet sich selbst per popstate, ohne Zustand.
  // (jsdom liefert hier `undefined`, Browser `null`.)
  if (((event.state as unknown) ?? null) === null && seite(window.location.href) !== seite(warten.start)) {
    warten.merke(false);
    return;
  }
  warten.nachtragen();
  warten.ausstehend -= 1;
  if (warten.ausstehend === 0) {
    beenden();
  }
}

window.addEventListener('popstate', angekommen);

/** Wie `history.back()` für den eigenen Dialog-Eintrag; ein Seitenwechsel danach bleibt bestehen. */
export function zurueckOhneWechselverlust(timeoutMs: number): void {
  warten ??= einhaengen();
  // Schließt ein Dialog, der erst nach dem Seitenwechsel aufging, wird sein Eintrag nicht nachgetragen.
  if (warten.nachher.length > 1) {
    warten.nachher.pop();
  }
  warten.ausstehend += 1;
  clearTimeout(warten.ablauf);
  warten.ablauf = setTimeout(beenden, timeoutMs); // falls das popstate nie kommt
  window.history.back();
}
