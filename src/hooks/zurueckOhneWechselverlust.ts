/**
 * @OB-095: `history.back()` wirkt erst später. Wechselt die Seite in der Zwischenzeit, verlässt das `back()` die neue Seite.
 * Deshalb merkt sich dieses Modul, was die App nach dem Aufruf in den Verlauf schreibt, und trägt es nach, sobald das letzte
 * eigene `back()` angekommen ist. Wo es landet, hängt vom Gerät ab (in Chromium und WebKit beobachtet): Kommt der Wechsel
 * sofort, steht das Ziel schon fest, und es landet auf der Seite hinter dem Dialog. Kommt er später, landet es auf dem
 * Eintrag des Dialogs.
 *
 * Der popstate-Lauscher hängt dauerhaft und seit dem Laden des Moduls (Import in `main.tsx`): Er muss vor dem des Routers
 * angemeldet sein, damit der Router gleich die neue Seite liest. Am `window` gilt die Reihenfolge der Anmeldung – auch die
 * Erfassungsphase zieht einen später angemeldeten Lauscher nicht verlässlich vor (in Chromium beobachtet).
 */

interface Eintrag {
  state: unknown;
  url: string;
  /** Mit `replace` entstanden: ersetzt auch beim Nachtragen die Seite, auf der man landet. */
  ersetzt: boolean;
}

interface Warten {
  ausstehend: number;
  /** Mindestens ein `back()` ist angekommen. */
  gelandet: boolean;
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
let fristMs = 0;

/** Liest ein Feld aus `history.state`: `dialogId` (useFocusTrap) bzw. `key` (Router, je Eintrag neu). */
function feld(state: unknown, name: 'dialogId' | 'key'): unknown {
  return typeof state === 'object' && state !== null ? (state as Partial<Record<typeof name, unknown>>)[name] : undefined;
}

const seite = (url: string): string => url.split('?')[0];

/**
 * Hängt sich in `pushState`/`replaceState` ein, bis alle eigenen `back()` angekommen sind. Die Notfrist läuft ohne Ereignis ab,
 * auch wenn es `window` schon nicht mehr gibt (Ende einer Testumgebung): Alles hier arbeitet deshalb mit dem gemerkten Verlauf.
 */
function einhaengen(): Warten {
  const start = window.location.href;
  const verlauf = window.history;
  const { pushState, replaceState } = verlauf;
  const nachher: Eintrag[] = [];
  let aktiv = true;

  const merke = (ersetzt: boolean) => {
    if (!aktiv || (nachher.length === 0 && window.location.href === start)) {
      return; // noch kein Seitenwechsel (z. B. ein Nachfolger-Dialog auf derselben Seite)
    }
    const stelle = ersetzt && nachher.length > 0 ? nachher.length - 1 : nachher.length;
    // Ein `replace` auf einem gemerkten Eintrag ändert nicht, wie dieser entstanden ist.
    const bisher = nachher.at(stelle);
    nachher.splice(stelle, 1, { state: verlauf.state as unknown, url: window.location.href, ersetzt: bisher ? bisher.ersetzt : ersetzt });
  };
  const merkePush: History['pushState'] = (...args) => {
    pushState.apply(verlauf, args);
    merke(false);
  };
  const merkeReplace: History['replaceState'] = (...args) => {
    replaceState.apply(verlauf, args);
    merke(true);
  };
  verlauf.pushState = merkePush;
  verlauf.replaceState = merkeReplace;

  return {
    ausstehend: 0,
    gelandet: false,
    start,
    nachher,
    merke,
    nachtragen: () => {
      // Ersetzt wird der liegengebliebene Dialog-Eintrag bzw. die Seite, die die App selbst ersetzen wollte. Auf der Seite
      // hinter dem Dialog wird angehängt, sonst verschwände sie aus dem Verlauf.
      const aufDialog = feld(verlauf.state, 'dialogId') !== undefined;
      nachher.forEach(({ state, url, ersetzt }, index) => {
        const ersetzen = index === 0 && (ersetzt || aufDialog);
        (ersetzen ? replaceState : pushState).call(verlauf, state, '', url);
      });
    },
    aushaengen: () => {
      aktiv = false; // bleibt wirkungslos, falls inzwischen jemand anderes darüber eingehängt hat
      if (verlauf.pushState === merkePush) {
        verlauf.pushState = pushState;
      }
      if (verlauf.replaceState === merkeReplace) {
        verlauf.replaceState = replaceState;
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

/** Das `back()` steht auf einem Eintrag, den die App erst danach angelegt hat: Der Dialog-Eintrag darunter liegt noch da. */
function aufEigenemEintrag({ nachher }: Warten): boolean {
  const state: unknown = window.history.state;
  const key = feld(state, 'key');
  return key !== undefined && feld(state, 'dialogId') === undefined && nachher.some((eintrag) => feld(eintrag.state, 'key') === key);
}

function fristSetzen(offen: Warten): void {
  clearTimeout(offen.ablauf);
  offen.ablauf = setTimeout(() => {
    // Falls ein popstate nie kommt: Ist wenigstens eines angekommen, wird nachgetragen, sonst bleibt alles wie es ist.
    if (offen.gelandet && offen.nachher.length > 0) {
      offen.nachtragen();
    }
    beenden();
  }, fristMs);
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
  warten.gelandet = true;
  warten.ausstehend -= 1;
  if (warten.nachher.length > 0) {
    // Zwischenlandungen sieht weder der Router noch ein Dialog: Er soll die alte Seite nicht noch einmal aufbauen.
    if (warten.ausstehend > 0) {
      event.stopImmediatePropagation();
      return;
    }
    if (aufEigenemEintrag(warten)) {
      event.stopImmediatePropagation();
      warten.ausstehend = 1;
      fristSetzen(warten);
      window.history.back();
      return;
    }
    warten.nachtragen();
  }
  if (warten.ausstehend === 0) {
    beenden();
  }
}

window.addEventListener('popstate', angekommen);

/** Wie `history.back()` für den eigenen Dialog-Eintrag; ein Seitenwechsel danach bleibt bestehen. */
export function zurueckOhneWechselverlust(timeoutMs: number): void {
  warten ??= einhaengen();
  fristMs = timeoutMs;
  // Schließt ein Dialog, der erst nach dem Seitenwechsel aufging, wird sein Eintrag nicht nachgetragen.
  if (warten.nachher.length > 1 && feld(warten.nachher.at(-1)?.state, 'dialogId') !== undefined) {
    warten.nachher.pop();
  }
  warten.ausstehend += 1;
  fristSetzen(warten);
  window.history.back();
}
