/**
 * tests/e2e/cloud/schreibwegSteuern.ts — legt fest, WANN eine Übertragung an den Server abreißt (statt auf einen
 * zufälligen Zeitpunkt zu hoffen). Fängt im Browser-Kontext jede SCHREIBENDE Anfrage der App an die Datenbank ab
 * (Turnier, Teams, Spiele, Aufrufe `rpc/…`); Lesen (GET) fremde Aufrufe (`rpc/server_time`, `field_control_state`, `report_device_outbox`)
 * und Anmeldung laufen ungestört.
 *
 * Zwei Betriebsarten:
 * - `alle-halten`: keine Schreibanfrage erreicht den Server, sie bleiben in der Schwebe (die Übertragung hat begonnen, am
 *   Server ist noch nichts angekommen).
 * - `erste-durchlassen`: die ERSTE Schreibanfrage geht ganz durch (der Server hat sie beantwortet), alle weiteren bleiben in
 *   der Schwebe. Das ist „mittendrin“: je nach App-Bauart ist dann erst ein Teil geschrieben (heute: Versionsnummer des
 *   Turniers, Spielzeiten noch nicht) oder – bei einem einzigen Schreibaufruf – schon alles.
 *
 * Abgefangen wird auf Ebene des Kontexts (gilt für jede Seite darin, auch für eine nach dem Schließen neu geöffnete).
 */
import type { BrowserContext, Route } from '@playwright/test';

const SCHREIBZIEL = /\/rest\/v1\/(tournaments|matches|teams|rpc\/)/;
const NUR_LESEN = new Set(['GET', 'HEAD', 'OPTIONS']);
/** Aufrufe `rpc/…`, die nur etwas erfragen (z. B. Berechtigungsprüfung `has_tournament_permission`) und nichts schreiben. */
const LESENDER_AUFRUF = /\/rest\/v1\/rpc\/(has_|is_|can_|get_|check_)/;
/** Schreibende Aufrufe der App, die nichts mit dem Speichern des Turniers zu tun haben (Uhr, Feldsteuerung, Ausgangsmeldung). */
const FREMDER_AUFRUF = /\/rest\/v1\/rpc\/(server_time|field_control_state|report_device_outbox)/;

export type Betriebsart = 'alle-halten' | 'erste-durchlassen';
export type Abbruchgrund = 'failed' | 'connectionreset' | 'internetdisconnected';

export interface Schreibweg {
  /** Schreibanfragen, die den Server erreicht und eine Antwort bekommen haben („METHODE Pfad“). */
  durchgelassen(): string[];
  /** Schreibanfragen, die in der Schwebe gehalten werden („METHODE Pfad“). */
  gehaltene(): string[];
  /** Wartet, bis die erste Schreibanfrage den Server erreicht hat und beantwortet ist. */
  warteAufErsteDurchgelassene(timeoutMs: number): Promise<boolean>;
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
  const gehalten: Array<{ route: Route; name: string }> = [];
  let ersteVergeben = false;
  let frei = false;

  const abbrechen = async (grund: Abbruchgrund): Promise<void> => {
    const liste = gehalten.splice(0);
    await Promise.all(liste.map(async ({ route }) => { try { await route.abort(grund); } catch { /* Seite ist schon weg */ } }));
  };

  await context.route(SCHREIBZIEL, async (route) => {
    const anfrage = route.request();
    if (frei || NUR_LESEN.has(anfrage.method()) || LESENDER_AUFRUF.test(anfrage.url()) || FREMDER_AUFRUF.test(anfrage.url())) {
      await route.continue().catch(() => undefined);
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
    gehaltene: () => gehalten.map((g) => g.name),
    warteAufErsteDurchgelassene: (ms) => warten(() => durch.length > 0, ms),
    warteAufGehaltene: (ms) => warten(() => gehalten.length > 0, ms),
    abbrechenGehaltene: abbrechen,
    weiterleitenGehaltene: async () => {
      const liste = gehalten.splice(0);
      await Promise.all(liste.map(async ({ route }) => { try { await route.continue(); } catch { /* Seite ist schon weg */ } }));
    },
    freigeben: async () => { frei = true; await abbrechen('failed'); },
  };
}
