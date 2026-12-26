/**
 * Gestellte Uhr für den Hallen-Monitor. Der Monitor rechnet mit der Serverzeit (`server_now` jeder Antwort von
 * `display_tournament`, @ZM-176); eine gestellte Geräteuhr (`page.clock`) wirkt darum nicht. Die Route ersetzt `server_now`
 * durch die gewünschte Uhrzeit, die ab dem Aufruf weiterläuft. Alles andere kommt unverändert vom Server.
 */
import type { Page } from '@playwright/test';

/** `datum` (JJJJ-MM-TT) und `uhrzeit` (hh:mm) als Wanduhr in Europe/Berlin, in Millisekunden seit 1970. */
export function berlinZeit(datum: string, uhrzeit: string): number {
  const alsUtc = Date.parse(`${datum.slice(0, 10)}T${uhrzeit.slice(0, 5)}:00Z`);
  const teile = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Berlin', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(alsUtc));
  const teil = (art: Intl.DateTimeFormatPartTypes): number => Number(teile.find((t) => t.type === art)?.value);
  const wandUhr = Date.UTC(teil('year'), teil('month') - 1, teil('day'), teil('hour'), teil('minute'));
  return alsUtc - (wandUhr - alsUtc);
}

export async function stelleMonitorUhr(page: Page, startMs: number): Promise<void> {
  const gestellt = Date.now();
  await page.route('**/rest/v1/rpc/display_tournament*', async (route) => {
    try {
      const antwort = await route.fetch();
      const inhalt = (await antwort.json()) as Record<string, unknown>;
      await route.fulfill({ response: antwort, json: 'server_now' in inhalt ? { ...inhalt, server_now: startMs + (Date.now() - gestellt) } : inhalt });
    } catch (fehler) {
      // Der Monitor fragt dauernd ab: schließen Seite oder Kontext währenddessen, gibt es niemanden mehr zu beantworten
      // (C-TEST-MONITORUHR-ROUTE-NACH-SCHLUSS). Beides prüfen: je nach Zeitpunkt meldet nur eines schon „geschlossen“.
      if (!page.isClosed() && !page.context().isClosed()) { throw fehler; }
    }
  });
}

/** Serverzeit der Turnierleitung (`server_time`, Uhr-Abstand der App): dieselbe gestellte, weiterlaufende Uhr. */
export async function stelleServerZeit(page: Page, startMs: number): Promise<void> {
  const gestellt = Date.now();
  await page.route('**/rest/v1/rpc/server_time*', (route) => route.fulfill({ json: { serverTime: startMs + (Date.now() - gestellt) } }));
}
