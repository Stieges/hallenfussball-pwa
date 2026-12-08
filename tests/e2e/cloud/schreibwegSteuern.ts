/**
 * tests/e2e/cloud/schreibwegSteuern.ts — legt fest, WANN eine Übertragung an den Server abreißt (statt auf einen
 * zufälligen Zeitpunkt zu hoffen). Fängt im Browser-Kontext jede SCHREIBENDE Anfrage der App an, mit der das Turnier
 * gespeichert wird, ab: der eine Aufruf `rpc/save_tournament` (seit Weg 3 PR 4) und, im Rückfall auf den alten Weg, PATCH/POST auf `tournaments`,
 * `teams`, `matches` (mehrere Anfragen nacheinander). Lesen (GET), die Vorabanfrage (OPTIONS), alle übrigen Aufrufe `rpc/…` (Uhr,
 * Feldsteuerung, Hallenton, Ereignisse …) und die Anmeldung laufen ungestört.
 *
 * Drei Betriebsarten:
 * - `alle-halten`: keine Schreibanfrage erreicht den Server, sie bleiben in der Schwebe (die Übertragung hat begonnen, am
 *   Server ist noch nichts angekommen).
 * - `erste-durchlassen`: die ERSTE Schreibanfrage geht ganz durch (der Server hat sie beantwortet), alle weiteren bleiben in
 *   der Schwebe. Das ist „mittendrin“: schreibt die App in mehreren Anfragen (alter Weg), ist dann erst ein Teil geschrieben
 *   (Versionsnummer des Turniers, Spielzeiten noch nicht); schreibt sie alles in einem Aufruf (`rpc/save_tournament`, der Normalfall),
 *   ist dann schon alles am Server. Die Tests setzen deshalb voraus, dass die erste durchgelassene Schreibanfrage das Turnier
 *   ändert, und prüfen das vor dem Ereignis hart.
 * - `antwort-verlieren`: die Schlussstufe des Speicherns (`rpc/save_tournament`; der Rückfall auf den alten Weg wäre hier ein Fehler)
 *   erreicht den Server und wird dort ausgeführt (`route.fetch()`), die Antwort erreicht die Seite nie (`route.abort('failed')`,
 *   die Seite sieht „Failed to fetch“). Alles davor geht normal durch; jede weitere Schreibanfrage danach (der Neuversuch der
 *   Warteschlange) bleibt in der Schwebe, bis der Test sie freigibt. So steht am Server der vollständig übernommene Stand,
 *   während Ollis Gerät nichts davon erfährt.
 *
 * Abgefangen wird auf Ebene des Kontexts (gilt für jede Seite darin, auch für eine nach dem Schließen neu geöffnete).
 */
import type { BrowserContext, Route } from '@playwright/test';

/**
 * Das Speichern des Turniers schreibt in diese Tabellen (alter Weg) oder ruft `rpc/save_tournament` auf (neuer Weg). Alle anderen
 * Aufrufe `rpc/…` (Uhr, Feldsteuerung, Hallenton, Ereignisse, Listen …) laufen immer ungestört.
 */
export const SCHREIBZIEL = /\/rest\/v1\/(tournaments|matches|teams|rpc\/save_tournament(?!\w))/;
/** Schlussstufe des Speicherns: ab hier ist am Server alles übernommen (alter Weg: Spiele zuletzt; neuer Weg: der eine Aufruf). */
export const VERLUSTZIEL = /\/rest\/v1\/(matches|rpc\/save_tournament(?!\w))/;
const NUR_LESEN = new Set(['GET', 'HEAD', 'OPTIONS']);

export type Betriebsart = 'alle-halten' | 'erste-durchlassen' | 'antwort-verlieren';
export type Abbruchgrund = 'failed' | 'connectionreset' | 'internetdisconnected';

export interface Schreibweg {
  /** Schreibanfragen, die den Server erreicht und eine Antwort bekommen haben („METHODE Pfad“). */
  durchgelassen(): string[];
  /** Davon die, deren Antwort verworfen wurde (nur `antwort-verlieren`): der Server hat sie ausgeführt, die Seite sah „Failed to fetch“. */
  verlorene(): string[];
  /** Schreibanfragen, die in der Schwebe gehalten werden („METHODE Pfad“). */
  gehaltene(): string[];
  /** Wartet, bis die erste Schreibanfrage den Server erreicht hat und beantwortet ist. */
  warteAufErsteDurchgelassene(timeoutMs: number): Promise<boolean>;
  /** Wartet, bis mindestens eine Antwort verworfen wurde (`antwort-verlieren`). */
  warteAufVerlorene(timeoutMs: number): Promise<boolean>;
  /** Wartet, bis mindestens eine Schreibanfrage gehalten wird; false, wenn keine mehr kommt. */
  warteAufGehaltene(timeoutMs: number): Promise<boolean>;
  /** Beendet die gehaltenen Anfragen mit einem Netzfehler (so sieht die App einen Verbindungsabbruch). */
  abbrechenGehaltene(grund: Abbruchgrund): Promise<void>;
  /** Lässt die gehaltenen Anfragen doch noch zum Server (die Übertragung stockte nur). */
  weiterleitenGehaltene(): Promise<void>;
  /** Ab jetzt läuft jede Schreibanfrage wieder ungehindert zum Server; gehaltene werden abgebrochen. */
  freigeben(): Promise<void>;
}

function bezeichnung(route: Route): string {
  const anfrage = route.request();
  const url = new URL(anfrage.url());
  return `${anfrage.method()} ${url.pathname}${url.search.slice(0, 80)}`;
}

async function warten(bedingung: () => boolean, timeoutMs: number): Promise<boolean> {
  const ende = Date.now() + timeoutMs;
  while (Date.now() < ende) {
    if (bedingung()) { return true; }
    await new Promise<void>((resolve) => { setTimeout(resolve, 50); });
  }
  return bedingung();
}

export async function schreibwegArmieren(context: BrowserContext, art: Betriebsart): Promise<Schreibweg> {
  const durch: string[] = [];
  const verloren: string[] = [];
  let verlustGesehen = false;
  /** Ab hier gilt jede Schreibanfrage als Neuversuch und wird gehalten (nach dem einen Aufruf bzw. sobald nach den Spielen etwas Neues kommt). */
  let neuversuch = false;
  const gehalten: Array<{ route: Route; name: string }> = [];
  let ersteVergeben = false;
  let frei = false;

  const abbrechen = async (grund: Abbruchgrund): Promise<void> => {
    const liste = gehalten.splice(0);
    await Promise.all(liste.map(async ({ route }) => { try { await route.abort(grund); } catch { /* Seite ist schon weg */ } }));
  };

  await context.route(SCHREIBZIEL, async (route) => {
    const anfrage = route.request();
    if (frei || NUR_LESEN.has(anfrage.method())) {
      await route.continue().catch(() => undefined);
      return;
    }
    if (art === 'antwort-verlieren') {
      const name = bezeichnung(route);
      if (VERLUSTZIEL.test(anfrage.url()) && !neuversuch) {
        verlustGesehen = true;
        if (anfrage.url().includes('rpc/save_tournament')) { neuversuch = true; } // der eine Aufruf: schon der nächste ist der Neuversuch
        try {
          await route.fetch(); // der Server führt die Anfrage aus und antwortet …
        } catch { return; /* Seite während der Anfrage verschwunden: nichts zu belegen */ }
        durch.push(name);
        verloren.push(name);
        await route.abort('failed').catch(() => undefined); // … die Seite erfährt es nie
        return;
      }
      // Grenze für PR 4: Ein Neuversuch, der mit einer Anfrage auf `matches` begänne, würde hier als Schlussstufe ausgeführt statt
      // gehalten (heute beginnt der Neuversuch mit dem PATCH auf `tournaments`, wird also gehalten; der neue Weg ist ein einziger Aufruf).
      if (verlustGesehen) { neuversuch = true; gehalten.push({ route, name }); return; } // Neuversuch: wartet auf den Test
      try {
        const antwort = await route.fetch();
        await route.fulfill({ response: antwort });
        durch.push(name);
      } catch { /* Seite verschwunden */ }
      return;
    }
    if (art === 'erste-durchlassen' && !ersteVergeben) {
      ersteVergeben = true;
      const name = bezeichnung(route);
      try {
        const antwort = await route.fetch();
        await route.fulfill({ response: antwort });
        durch.push(name);
      } catch { /* Seite während der Anfrage verschwunden: die Anfrage zählt trotzdem als beim Server angekommen, wenn fetch gelang */ }
      return;
    }
    gehalten.push({ route, name: bezeichnung(route) });
  });

  return {
    durchgelassen: () => [...durch],
    verlorene: () => [...verloren],
    gehaltene: () => gehalten.map((g) => g.name),
    warteAufErsteDurchgelassene: (ms) => warten(() => durch.length > 0, ms),
    warteAufVerlorene: (ms) => warten(() => verloren.length > 0, ms),
    warteAufGehaltene: (ms) => warten(() => gehalten.length > 0, ms),
    abbrechenGehaltene: abbrechen,
    weiterleitenGehaltene: async () => {
      const liste = gehalten.splice(0);
      await Promise.all(liste.map(async ({ route }) => { try { await route.continue(); } catch { /* Seite ist schon weg */ } }));
    },
    freigeben: async () => { frei = true; await abbrechen('failed'); },
  };
}
