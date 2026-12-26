/**
 * tests/e2e/cloud/zeiten-abbruch-mittendrin.cloud.spec.ts — Szenario @FU-140 (`plattform/2026-09-24_fundament-gemeinsamer-stand.md`),
 * Befund C-SPEICHERN-ABBRUCH-MITTENDRIN-FALSCHER-KONFLIKT, Gegenprobe @FU-126; gehört zu @ZP-004 und @FU-007.
 * Zusätzlich Szenario @FU-142 (verlorene Antwort nach vollständig übernommenem Stand, Befund C-SPEICHERN-ERFOLG-NICHT-GEMERKT-FALSCHER-KONFLIKT)
 * mit eigenen Dann-Zeilen (`dannPruefen142`) und @FU-141 (nach verlorener Antwort weiterarbeiten, `dannPruefen141`).
 *
 * Gegeben Olli hat die Zeiten um 10 Minuten nach hinten verschoben und bestätigt, die Übertragung zum Server hat begonnen,
 * ist aber noch nicht fertig. Wenn sie mittendrin abreißt (je ein Testfall je Beispielzeile des Szenarios), und Ollis Gerät
 * danach mit Netz wieder bereit ist, dann
 *   1. zeigt die Zuschauer-Seite (offen, ohne Neuladen) das verschobene Spiel nach höchstens 12 Sekunden groß mit der neuen
 *      Uhrzeit und klein „(war hh:mm)“,
 *   2. zeigt der Hallenmonitor es nach höchstens 3 Sekunden ebenso,
 *   3. zeigt Ollis Gerät weder „auf einem anderen Gerät geändert“ noch „nicht übernommen“,
 *   4. zeigt der Server zu keinem Zeitpunkt eine neue Turnierversion mit den alten Uhrzeiten.
 * Aber hat Maria das Turnier inzwischen wirklich auf einem anderen Gerät geändert, gilt @FU-126: die Meldung bleibt.
 *
 * Wie „mittendrin“ erzwungen wird (`schreibwegSteuern.ts`): Seit Weg 3 PR 4 schreibt die App alles in EINEM Aufruf (`rpc/save_tournament`, ganz oder gar nicht).
 * Olli bestätigt; der Aufruf erreicht den Server und wird dort ganz ausgeführt, die Antwort geht verloren (`antwort-verlieren`), jede weitere
 * Schreibanfrage (der Neuversuch der Warteschlange) bleibt in der Schwebe. Erst dann reißt das Ereignis die Übertragung ab. Der Test
 * setzt voraus, dass diese erste Schreibanfrage das Turnier ändert und der Server auf n+1 mit allen neuen Uhrzeiten steht, und prüft es
 * vor dem Ereignis hart („Vorbedingung“: sonst ist der Lauf ungültig und rot, nie grün). Alle dann folgenden Prüfungen sind harte Prüfungen.
 *
 * Weitere Läufe mit derselben Steuerung: Kontrollen je Ereignisart, bei denen der Abbruch die Übertragung trifft, bevor irgendetwas am
 * Server angekommen ist (`alle-halten`), die Gegenprobe @FU-126 nach verlorener Antwort, @FU-141 (Weiterarbeiten nach verlorener Antwort)
 * und Läufe, die die Vorbedingung absichtlich verfehlen.
 *
 * Fristen: „bereit“ = Ollis Gerät hat Netz und die App ist wieder offen. Bis dahin Neuversuche der Warteschlange: das
 * Szenario nennt dafür keine Frist, der Test gibt 30 s bis zum Eintreffen am Server. 12 s (Zuschauer, @FU-140, `ZUSCHAUER_FRIST_MS`) und 3 s (Monitor,
 * @ZP-003) laufen ab dem Moment, in dem die Spielzeiten am Server stehen.
 *
 * Alle Prüfungen eines Falls laufen weiter, auch wenn eine fehlschlägt (`expect.soft`), damit das Bild vollständig ist.
 * Eigene Kopie des Turniertag-Cups wie `zeiten-verschieben.cloud.spec.ts`; nur cloud-desktop (eigene Kopie je Fall).
 */
import type { Browser, BrowserContext, Page, TestInfo } from '@playwright/test';
import { test, expect } from './fixtures';
import { appendAsRole, fetchUserIdByEmail, newRoleContext } from './engineHelpers';
import { deleteCup, svc } from './coadminEinsatz';
import { fetchFailedMutationTypes, fetchQueuedMutationTypes, queueKeys, safeCleanup, ZUSCHAUER_FRIST_MS } from './helpers';
import { E2E_USERS } from './testData';
import { kopie, plus, zeilen, zuschauerZeile, type Zeile } from './zeitenKopie';
import { schreibwegArmieren, SCHREIBZIEL, type Betriebsart, type Schreibweg } from './schreibwegSteuern';
import { neuLaden } from '../helpers/neuLaden';
import { getLocalSupabaseStatus } from '../../../scripts/lib/localSupabaseStatus';
import { randomUUID } from 'node:crypto';

const KONFLIKT_TEXT = 'Turnier wurde inzwischen auf einem anderen Gerät geändert';
const SERVER_FRIST_MS = 30_000;
const MONITOR_FRIST_MS = 3_000;
const AUSFALL_MS = 5_000;

interface Fall {
  id: string;
  code: string;
  monitorId: string;
  vorher: Zeile[];
  alt: Map<string, string | null>;
  /** Spiel, an dem Zuschauer-Seite und Monitor geprüft werden: bekommt die Verschiebung sicher (Feld 1, nach Spiel 1). */
  referenz: Zeile;
  olli: { context: BrowserContext; page: Page };
  petra: Page;
  monitor: Page;
  schreibweg: Schreibweg;
  /** Version des Turniers am Server vor der Bestätigung (n). */
  ausgangsversion: number;
}

interface Ablage { type?: string; conflict?: boolean; lastError?: string }

/** Fehlerliste der Warteschlange auf Ollis Gerät (Typ, Konfliktkennzeichen, letzter Fehler), wie sie im Speicher liegt. */
async function abgelegteEintraege(page: Page, userId: string): Promise<Ablage[]> {
  const roh = await page.evaluate((schluessel) => window.localStorage.getItem(schluessel), queueKeys(userId).failed);
  return roh === null ? [] : (JSON.parse(roh) as Ablage[]);
}

/** Spielplan-Seite der Turnierleitung ist offen und bedienbar. */
async function spielplanOffen(page: Page, id: string): Promise<void> {
  await page.goto(`/#/tournament/${id}/schedule`);
  await expect(page.getByTestId('schedule-shift-button')).toBeVisible({ timeout: 20_000 });
}

/** Der Monitor des Cups zeigt den Spielplan von Feld 1 (mit Uhrzeit und „(war …)“) statt der Live-Folie. */
async function monitorMitSpielplan(id: string): Promise<string> {
  const [zeile] = await svc('GET', `/rest/v1/tournaments?id=eq.${id}&select=config`);
  const config = zeile.config as { monitors: Array<{ id: string; slides: unknown[] }> };
  const monitor = config.monitors[0];
  monitor.slides = [{ id: randomUUID(), type: 'schedule-field', config: { fieldId: 'field-1' }, duration: null, order: 0 }];
  await svc('PATCH', `/rest/v1/tournaments?id=eq.${id}`, { config });
  return monitor.id;
}

/** Gegeben: Spiel 1 läuft, Zuschauer-Seite und Monitor sind offen, Olli ist im Spielplan und hat „Zeiten verschieben“ bis zur Bestätigung vorbereitet. */
async function aufbauen(browser: Browser, betrieb: Betriebsart, fixture: { petraKontext: BrowserContext; monitorKontext: BrowserContext }, vorbereiten?: (id: string) => Promise<void>): Promise<Fall> {
  const { id, code } = await kopie('abbruch');
  await vorbereiten?.(id); // „Gegeben“ der Beispielzeile, bevor der Ausgangsstand gelesen wird
  const monitorId = await monitorMitSpielplan(id);
  const vorher = await zeilen(id);
  const alt = new Map(vorher.map((z) => [z.id, z.scheduled_start]));
  const start = await appendAsRole('owner', vorher[0].id, [{
    id: randomUUID(), type: 'MATCH_START', at: Date.now(), section: 1, clockMs: 0, teamId: null, targetId: null, payload: {},
  }], { feldFreigeben: true });
  expect(start.results.map((r) => r.status)).toEqual(['accepted']);
  const referenz = vorher.find((z) => z.id !== vorher[0].id && z.field === vorher[0].field);
  if (!referenz) { throw new Error('kein weiteres Spiel auf dem Feld von Spiel 1'); }

  const petra = await fixture.petraKontext.newPage();
  await petra.goto(`/#/live/${code}`);
  await expect(await zuschauerZeile(petra, referenz.match_number!), 'Zuschauer-Seite vorher: alte Uhrzeit').toContainText(referenz.scheduled_start!.slice(0, 5));
  const monitor = await fixture.monitorKontext.newPage();
  await monitor.goto(`/#/display/${id}/${monitorId}`);
  await expect(monitor.locator('body'), 'Monitor vorher: alte Uhrzeit').toContainText(referenz.scheduled_start!.slice(0, 5), { timeout: 20_000 });

  const olli = await newRoleContext(browser, 'owner');
  await spielplanOffen(olli.page, id);
  await olli.page.getByTestId('schedule-shift-button').click();
  const weiter = olli.page.getByTestId('time-shift-proceed');
  await expect(weiter).toHaveText(/Vorschau/, { timeout: 15_000 });
  await weiter.click();
  await expect(olli.page.getByTestId('time-shift-preview')).toContainText('Noch nichts geändert');
  const [turnier] = await svc('GET', `/rest/v1/tournaments?id=eq.${id}&select=version`);
  const schreibweg = await schreibwegArmieren(olli.context, betrieb);
  return { id, code, monitorId, vorher, alt, referenz, olli, petra, monitor, schreibweg, ausgangsversion: Number(turnier.version) };
}

/** Beobachtet den Server alle 250 ms: eine neue Turnierversion, aber keine neue Uhrzeit, ist ein Verstoß gegen @FU-140. */
async function serverWaechter(fall: Fall): Promise<{ stoppen: () => Promise<string[]> }> {
  const verstoesse: string[] = [];
  const [start] = await svc('GET', `/rest/v1/tournaments?id=eq.${fall.id}&select=version`);
  const ausgangsversion = Number(start.version);
  let laeuft = true;
  const lauf = (async () => {
    while (laeuft) {
      try {
        // Reihenfolge: erst die Version, dann die Spiele. Steht die neue Version schon da, sind bei einem Schreiben in einem
        // Schritt auch die Zeiten da; ein Verstoß ist nur: neue Version, aber später gelesene Zeiten unverändert.
        const [turnier] = await svc('GET', `/rest/v1/tournaments?id=eq.${fall.id}&select=version`);
        const spiele = await zeilen(fall.id);
        const neueVersion = Number(turnier.version) > ausgangsversion;
        const zeitenUnveraendert = spiele.every((z) => z.scheduled_start === fall.alt.get(z.id) && z.original_start === null);
        if (neueVersion && zeitenUnveraendert) {
          verstoesse.push(`${new Date().toISOString()}: Turnierversion ${String(turnier.version)} mit den alten Uhrzeiten`);
        }
      } catch { /* Stack kurz nicht erreichbar */ }
      await new Promise<void>((resolve) => { setTimeout(resolve, 250); });
    }
  })();
  return { stoppen: async () => { laeuft = false; await lauf; return verstoesse; } };
}

/** Lage, die der Test vor dem Ereignis hart verlangt („Gegeben“); sonst ist der Lauf ungültig (rot). */
type Vorbedingung = 'mittendrin' | 'nichts-am-server' | 'antwort-verloren';
const STANDARD_VORBEDINGUNG: Record<Betriebsart, Vorbedingung> = { 'erste-durchlassen': 'mittendrin', 'alle-halten': 'nichts-am-server', 'antwort-verlieren': 'antwort-verloren' };
/**
 * Die erste Schreibanfrage, die den Server erreicht, ist der eine Aufruf `save_tournament` (Weg 3): ein stiller Rückfall auf den alten Weg
 * (Anfragen auf `tournaments` und `matches`) macht den Fall rot, mit dieser Ursache statt eines Folgefehlers.
 */
const ERSTE_SCHREIBANFRAGE = /^POST \/rest\/v1\/rpc\/save_tournament/;
const SCHLUSSSTUFE = ERSTE_SCHREIBANFRAGE;

/** Vollständig übernommen: jedes Spiel außer dem laufenden Spiel 1 steht auf `[alt+10, alt]`, Spiel 1 ist unverändert. */
function alleVerschoben(fall: Fall, aktuell: Zeile[]): boolean {
  return aktuell.every((z) => {
    const alt = fall.alt.get(z.id) ?? null;
    if (z.id === fall.vorher[0].id) { return z.scheduled_start === alt && z.original_start === null; }
    return alt !== null && z.scheduled_start === plus(alt, 10) && z.original_start === alt;
  });
}

interface Lage { mittendrin: boolean; durchgelassen: string[]; gehalten: string[]; verloren: string[] }

/** Olli bestätigt und die Übertragung gerät in die verlangte Lage; jede Vorbedingung wird hart geprüft (Meldung beginnt mit „Vorbedingung“). */
async function bestaetigen(fall: Fall, vorbedingung: Vorbedingung): Promise<Lage> {
  await fall.olli.page.getByTestId('time-shift-confirm').click();
  await expect(fall.olli.page.getByTestId('time-shift-strip')).toContainText('Zeiten um 10 Minuten verschoben');
  let mittendrin = false;
  if (vorbedingung === 'mittendrin') {
    expect(await fall.schreibweg.warteAufErsteDurchgelassene(15_000), 'Vorbedingung: die erste Schreibanfrage hat den Server erreicht').toBe(true);
    mittendrin = await fall.schreibweg.warteAufGehaltene(4_000);
    expect(fall.schreibweg.durchgelassen()[0], 'Vorbedingung: die erste durchgelassene Schreibanfrage ist der eine Aufruf rpc/save_tournament (kein Rückfall auf den alten Weg)').toMatch(ERSTE_SCHREIBANFRAGE);
  } else if (vorbedingung === 'nichts-am-server') {
    expect(await fall.schreibweg.warteAufGehaltene(15_000), 'Vorbedingung: die Übertragung hat begonnen, eine Schreibanfrage steht in der Schwebe').toBe(true);
    expect(fall.schreibweg.durchgelassen(), 'Vorbedingung: noch keine Schreibanfrage hat den Server erreicht').toEqual([]);
  } else {
    expect(await fall.schreibweg.warteAufVerlorene(15_000), 'Vorbedingung: der Server hat geantwortet und die Antwort ist verworfen').toBe(true);
    expect(fall.schreibweg.durchgelassen()[0], 'Vorbedingung: die erste durchgelassene Schreibanfrage ist der eine Aufruf rpc/save_tournament (kein Rückfall auf den alten Weg)').toMatch(ERSTE_SCHREIBANFRAGE);
    expect(fall.schreibweg.verlorene()[0], 'Vorbedingung: die verlorene Antwort gehört zum Aufruf rpc/save_tournament').toMatch(SCHLUSSSTUFE);
    await expect.poll(async () => {
      const [turnier] = await svc('GET', `/rest/v1/tournaments?id=eq.${fall.id}&select=version`);
      return Number(turnier.version) === fall.ausgangsversion + 1 && alleVerschoben(fall, await zeilen(fall.id));
    }, { message: 'Vorbedingung: der Server steht auf n+1 und alle zu verschiebenden Spiele stehen auf alt+10', timeout: 10_000, intervals: [250] }).toBe(true);
  }
  return { mittendrin, durchgelassen: fall.schreibweg.durchgelassen(), gehalten: fall.schreibweg.gehaltene(), verloren: fall.schreibweg.verlorene() };
}

/** Wartet bis `frist` auf `pruefung`; scheitert sie, misst es noch bis 25 s, wie spät die Anzeige wirklich kam (nur für den Beleg), und wirft den ersten Fehler. */
async function mitMessung(pruefung: (frist: number) => Promise<void>, frist: number, gemessen: Record<string, number | null>, name: string, nachmessen: boolean): Promise<void> {
  const start = Date.now();
  try {
    await pruefung(frist);
    gemessen[name] = Date.now() - start;
  } catch (fehler) {
    // Nachmessen nur, wenn die Zeiten am Server angekommen sind; sonst kommt nie etwas an und das Warten kostet nur Laufzeit (Grenze 180 s)
    if (nachmessen) {
      try { await pruefung(25_000); gemessen[name] = Date.now() - start; } catch { gemessen[name] = null; }
    } else {
      gemessen[name] = null;
    }
    throw fehler;
  }
}

/** Alle Dann-Zeilen von @FU-140 nach dem Ereignis; `ollisSeite` ist die Seite, auf der Ollis App danach läuft. */
async function dannPruefen(fall: Fall, ollisSeite: Page, waechter: { stoppen: () => Promise<string[]> }, testInfo: TestInfo, mitteilung: object, versionspruefung: boolean): Promise<void> {
  const bereit = Date.now();
  const erwartet = plus(fall.alt.get(fall.referenz.id)!, 10).slice(0, 5);
  const ursprung = fall.alt.get(fall.referenz.id)!.slice(0, 5);

  // Die Verschiebung kommt am Server an (Frist für die Neuversuche der Warteschlange steht im Dateikopf)
  await expect.soft.poll(async () => (await zeilen(fall.id)).some((z) => z.original_start !== null), {
    message: `die Verschiebung steht nach höchstens ${SERVER_FRIST_MS / 1000} s in der Datenbank (matches.original_start)`, timeout: SERVER_FRIST_MS, intervals: [250],
  }).toBe(true);
  const serverNach = Date.now() - bereit;
  const amServer = (await zeilen(fall.id)).some((z) => z.original_start !== null);

  // Zuschauer-Seite (kein Neuladen) und Monitor laufen gleichzeitig ab dem Moment, in dem der Server die Zeiten hat
  const zuschauerZeileLoc = await zuschauerZeile(fall.petra, fall.referenz.match_number!);
  const anzeigeNachMs: Record<string, number | null> = {};
  const [zuschauer, monitor] = await Promise.allSettled([
    mitMessung(async (timeout) => {
      await expect(zuschauerZeileLoc, `Zuschauer-Seite: Spiel ${fall.referenz.match_number} groß ${erwartet}`).toContainText(erwartet, { timeout });
      await expect(zuschauerZeileLoc.getByTestId(`match-original-${fall.referenz.id}`), 'Zuschauer-Seite: klein „(war …)“').toHaveText(`(war ${ursprung})`, { timeout });
    }, ZUSCHAUER_FRIST_MS, anzeigeNachMs, 'zuschauer', amServer),
    mitMessung(async (timeout) => {
      // Der Monitor zeigt den Spielplan seitenweise („Seite 2 / 3“) und blättert von selbst weiter: Spiel 3 steht nur auf einer der Seiten.
      // Geprüft wird deshalb jede verschobene Zeile von Feld 1 (neue Uhrzeit groß, „(war alt)“ klein), die gerade zu sehen ist.
      const verschoben = fall.vorher.filter((z) => z.field === fall.vorher[0].field && z.id !== fall.vorher[0].id);
      const paare = verschoben.map((z) => `${plus(fall.alt.get(z.id)!, 10).slice(0, 5)}\\s*\\(war ${fall.alt.get(z.id)!.slice(0, 5)}\\)`);
      const block = fall.monitor.getByTestId('monitor-match-block').filter({ hasText: new RegExp(paare.join('|')) });
      await expect(block.first(), `Monitor: eine verschobene Zeile von Feld 1 mit neuer Uhrzeit und „(war …)“ (zum Beispiel Spiel ${fall.referenz.match_number} um ${erwartet} mit „(war ${ursprung})“)`).toBeVisible({ timeout });
    }, MONITOR_FRIST_MS, anzeigeNachMs, 'monitor', amServer),
  ]);
  expect.soft(zuschauer.status, `Zuschauer-Seite zeigt es nach höchstens ${ZUSCHAUER_FRIST_MS / 1000} s ohne Neuladen: ${zuschauer.status === 'rejected' ? String(zuschauer.reason).slice(0, 160) : ''}`).toBe('fulfilled');
  expect.soft(monitor.status, `Hallenmonitor zeigt es nach höchstens ${MONITOR_FRIST_MS / 1000} s: ${monitor.status === 'rejected' ? String(monitor.reason).slice(0, 160) : ''}`).toBe('fulfilled');

  // Ollis Gerät: keine Ablehnung, kein Konflikt
  const abgelegtVoll = await ollisGeraetPruefen(fall, ollisSeite);
  const abgelegt = abgelegtVoll.map((e) => e.type);

  // Der Server zeigt zu keinem Zeitpunkt eine neue Turnierversion mit den alten Uhrzeiten
  const verstoesse = await waechter.stoppen();
  if (versionspruefung) {
    expect.soft(verstoesse, 'am Server nie eine neue Turnierversion mit den alten Uhrzeiten').toEqual([]);
  }

  const [turnier] = await svc('GET', `/rest/v1/tournaments?id=eq.${fall.id}&select=version`);
  const beleg = { ...mitteilung, serverVersionAmEnde: turnier.version, mitOriginalStart: (await zeilen(fall.id)).filter((z) => z.original_start !== null).length, amServerNachMs: serverNach, anzeigeNachMs, abgelegteEintraege: abgelegt, ablagegrund: abgelegtVoll.map((e) => ({ konflikt: e.conflict === true, letzterFehler: String(e.lastError ?? '').slice(0, 160) })), verstoesse: verstoesse.slice(0, 3), anzahlVerstoesse: verstoesse.length };
  await testInfo.attach('beleg', { body: JSON.stringify(beleg, null, 2), contentType: 'application/json' });
  process.stdout.write(`[FU-140-Beleg] ${JSON.stringify(beleg)}\n`);
}

interface AblaufOptionen { betrieb?: Betriebsart; vorbedingung?: Vorbedingung; versionspruefung?: boolean; nachEreignis?: () => void }

/** Ollis Gerät zeigt weder „nicht übernommen“ noch „auf einem anderen Gerät geändert“ (Fehlerliste leer, Anzeige ohne Fehler); liefert die Fehlerliste. */
async function ollisGeraetPruefen(fall: Fall, ollisSeite: Page): Promise<Ablage[]> {
  const ollisId = await fetchUserIdByEmail(E2E_USERS.owner.email);
  const abgelegtVoll = await abgelegteEintraege(ollisSeite, ollisId);
  expect.soft(abgelegtVoll.map((e) => e.type), 'Ollis Gerät hat nichts als „nicht übernommen“ abgelegt (Fehlerliste der Warteschlange leer)').toEqual([]);
  await ollisSeite.goto(`/#/tournament/${fall.id}/admin/visibility`);
  await expect.soft(ollisSeite.locator('[data-testid="sync-status"]'), 'Ollis Gerät: Übertragungsanzeige ohne Fehler').not.toHaveAttribute('data-state', 'error', { timeout: 15_000 });
  await expect.soft(ollisSeite.getByTestId('sync-status-rejected'), 'Ollis Gerät: keine „nicht übernommen“-Anzeige').toHaveCount(0);
  await expect.soft(ollisSeite.locator('body'), 'Ollis Gerät: kein „auf einem anderen Gerät geändert“').not.toContainText(KONFLIKT_TEXT);
  return abgelegtVoll;
}

/** Dann-Zeilen von @FU-142: Ollis Gerät erkennt den Stand als seinen eigenen, die Version steht bei n+1, kein Spiel ist doppelt verschoben. */
async function dannPruefen142(fall: Fall, ollisSeite: Page, testInfo: TestInfo): Promise<void> {
  const ollisId = await fetchUserIdByEmail(E2E_USERS.owner.email);
  // Der Neuversuch von Ollis Gerät ist entschieden (Warteschlange leer: übernommen oder als Fehler abgelegt)
  await expect.poll(() => fetchQueuedMutationTypes(ollisSeite, ollisId), {
    message: 'Ollis Gerät hat über den Neuversuch entschieden (Warteschlange leer)', timeout: SERVER_FRIST_MS, intervals: [250],
  }).toEqual([]);
  const abgelegtVoll = await ollisGeraetPruefen(fall, ollisSeite);
  const [turnier] = await svc('GET', `/rest/v1/tournaments?id=eq.${fall.id}&select=version`);
  expect.soft(Number(turnier.version), 'die Version steht am Server weiter bei n+1').toBe(fall.ausgangsversion + 1);
  const spiele = await zeilen(fall.id);
  for (const z of spiele.filter((r) => r.id !== fall.vorher[0].id)) {
    const alt = fall.alt.get(z.id)!;
    expect.soft([z.scheduled_start, z.original_start], `Spiel ${z.match_number}: genau einmal um 10 Minuten verschoben (kein Spiel doppelt)`).toEqual([plus(alt, 10), alt]);
  }
  const beleg = { serverVersionAmEnde: turnier.version, ablagegrund: abgelegtVoll.map((e) => ({ konflikt: e.conflict === true, letzterFehler: String(e.lastError ?? '').slice(0, 160) })), verloren: fall.schreibweg.verlorene().length };
  await testInfo.attach('beleg', { body: JSON.stringify(beleg, null, 2), contentType: 'application/json' });
  process.stdout.write(`[FU-142-Beleg] ${JSON.stringify(beleg)}\n`);
}

/** Dann-Zeilen von @FU-141: beide Änderungen stehen am Server (Version n+2), keine Meldung auf Ollis Gerät. */
async function dannPruefen141(fall: Fall, ollisSeite: Page, testInfo: TestInfo, gesamtMinuten: number, feld?: { id: string; nummer: number }): Promise<void> {
  const ollisId = await fetchUserIdByEmail(E2E_USERS.owner.email);
  await expect.poll(() => fetchQueuedMutationTypes(ollisSeite, ollisId), {
    message: 'Ollis Gerät hat beide Einträge übertragen (Warteschlange leer)', timeout: SERVER_FRIST_MS, intervals: [250],
  }).toEqual([]);
  const abgelegtVoll = await ollisGeraetPruefen(fall, ollisSeite);
  const [turnier] = await svc('GET', `/rest/v1/tournaments?id=eq.${fall.id}&select=version`);
  expect.soft(Number(turnier.version), 'beide Änderungen am Server: Version n+2').toBe(fall.ausgangsversion + 2);
  const spiele = await zeilen(fall.id);
  for (const z of spiele.filter((r) => r.id !== fall.vorher[0].id)) {
    const alt = fall.alt.get(z.id)!;
    expect.soft([z.scheduled_start, z.original_start], `Spiel ${z.match_number}: um ${gesamtMinuten} Minuten verschoben (10 und danach weitere 5), die ursprüngliche Uhrzeit bleibt`).toEqual([plus(alt, gesamtMinuten), alt]);
  }
  if (feld) {
    expect.soft(spiele.find((r) => r.id === feld.id)?.field, `das umgelegte Spiel liegt am Server auf Feld ${feld.nummer}`).toBe(feld.nummer);
  }
  const beleg = { serverVersionAmEnde: turnier.version, ablagegrund: abgelegtVoll.map((e) => ({ konflikt: e.conflict === true, letzterFehler: String(e.lastError ?? '').slice(0, 160) })), verloren: fall.schreibweg.verlorene().length };
  await testInfo.attach('beleg', { body: JSON.stringify(beleg, null, 2), contentType: 'application/json' });
  process.stdout.write(`[FU-141-Beleg] ${JSON.stringify(beleg)}\n`);
}

type ZweiteAenderung = (fall: Fall, seite: Page) => Promise<{ id: string; nummer: number } | undefined>;

/**
 * Zweite Änderung A: alle Spiele nach Spiel 1 zusätzlich um 5 Minuten nach hinten (Schnelltaste). Das ist eine Obermenge der Beispielzeile
 * „Spiel 17 auf Feld 2 zusätzlich um 5 Minuten“: im Testturnier gibt es keinen gezielten Eintrag für ein einzelnes Spiel; die Prüfung
 * (n+2, alle Spiele außer Spiel 1 auf alt+15) schließt die Zeile ein.
 */
const zeitNochmalVerschieben: ZweiteAenderung = async (_fall, seite) => {
  await seite.getByTestId('schedule-shift-button').click();
  await seite.getByTestId('time-shift-quick-5').click();
  const weiter = seite.getByTestId('time-shift-proceed');
  await expect(weiter, 'zweite Verschiebung mit Vorschau (ein Spiel läuft)').toHaveText(/Vorschau/, { timeout: 15_000 });
  await weiter.click();
  await seite.getByTestId('time-shift-confirm').click();
  await expect(seite.getByTestId('time-shift-strip')).toContainText('Zeiten um 5 Minuten verschoben');
  return undefined;
};

/**
 * Gegeben (@FU-141 Zeile 2): ein Spiel liegt auf Feld 1, und Feld 2 ist zu dieser Zeit frei. Im Turniertag-Cup spielen beide Felder
 * gleichzeitig; die App lehnt das Umlegen dann ab („Feld nicht geändert: Feld 2 hat zwei überlappende Spiele“,
 * `useScheduleEditActions.ts` handleFieldChange). Das ist die Konfliktsperre ohne Szenario, Befund
 * C-ZEITPLAN-FELDWECHSEL-KONFLIKTSPERRE-OHNE-SZENARIO. Deshalb steht das letzte Spiel auf Feld 1 in der Kopie am Ende des Tages allein
 * (23:00 Uhr). Das ist die Ausgangslage der Zeile, keine Änderung am Verhalten der App. Umgelegt wird dieses Spiel (das letzte auf Feld 1),
 * nicht das Spiel mit der Nummer 18: Das Beispiel nennt eine Nummer, der Testcup hat eine andere Spielfolge; Gegenstand der Zeile ist
 * „eine Änderung am Spielplan nach verlorener Antwort“, nicht die Nummer.
 */
async function spielAllein(id: string): Promise<void> {
  const spiele = await zeilen(id);
  const letztes = [...spiele].filter((z) => z.field === 1 && z.id !== spiele[0].id).sort((a, b) => (a.match_number ?? 0) - (b.match_number ?? 0)).at(-1);
  if (!letztes) { throw new Error('kein weiteres Spiel auf Feld 1 im Testturnier'); }
  await svc('PATCH', `/rest/v1/matches?id=eq.${letztes.id}`, { scheduled_start: '23:00:00' });
}

/** Zweite Änderung B (@FU-141 Zeile 2): das letzte Spiel von Feld 1 auf Feld 2 legen (Aktionsmenü am Spiel, @SL-193, `changeField`). */
const spielAufFeld2Legen: ZweiteAenderung = async (fall, seite) => {
  const kandidat = [...fall.vorher].filter((z) => z.field === 1 && z.id !== fall.vorher[0].id).sort((a, b) => (a.scheduled_start ?? '').localeCompare(b.scheduled_start ?? '')).at(-1);
  if (!kandidat) { throw new Error('kein weiteres Spiel auf Feld 1 im Testturnier'); }
  await seite.locator(`[data-testid="match-actions-open-${kandidat.id}"]:visible`).first().click();
  await seite.getByTestId('match-action-changeField').click();
  await seite.getByTestId('match-choice-field-select').selectOption('2');
  await seite.getByTestId('match-choice-field-apply').click();
  await expect(seite.getByTestId('match-choice-field')).toHaveCount(0);
  // Anker: die Änderung ist angenommen, wenn neben dem unterwegs befindlichen Eintrag ein zweiter in der Warteschlange liegt
  const ollisId = await fetchUserIdByEmail(E2E_USERS.owner.email);
  await expect.poll(async () => (await fetchQueuedMutationTypes(seite, ollisId)).length, { message: 'Umlegen angenommen: zweiter Eintrag in der Warteschlange', timeout: 10_000, intervals: [250] }).toBeGreaterThanOrEqual(2);
  await expect(seite.getByText(/Feld nicht geändert/), 'die App hat das Umlegen angenommen (kein Feldkonflikt)').toHaveCount(0);
  return { id: kandidat.id, nummer: 2 };
};

/** Ablauf für @FU-141: der Server übernimmt die erste Verschiebung, die Antwort geht verloren, Olli verschiebt noch einmal um 5 Minuten, dann ist wieder Netz. */
async function ablauf141(browser: Browser, testInfo: TestInfo, zweiteAenderung: ZweiteAenderung = zeitNochmalVerschieben, vorbereiten?: (id: string) => Promise<void>): Promise<void> {
  const petraKontext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const monitorKontext = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  let fall: Fall | undefined;
  try {
    fall = await aufbauen(browser, 'antwort-verlieren', { petraKontext, monitorKontext }, vorbereiten);
    await bestaetigen(fall, 'antwort-verloren');
    // Olli arbeitet weiter, obwohl er keine Antwort bekam
    const seite = fall.olli.page;
    const feld = await zweiteAenderung(fall, seite);
    // Ollis Gerät hat wieder Antwort-Weg: die gehaltenen Neuversuche gehen durch
    await fall.schreibweg.freigeben();
    await dannPruefen141(fall, seite, testInfo, feld ? 10 : 15, feld);
  } finally {
    await safeCleanup('Browser schließen', async () => { await fall?.olli.context.close(); await petraKontext.close(); await monitorKontext.close(); });
    await safeCleanup('Kopie löschen', async () => { if (fall) { await deleteCup(fall.id); } });
  }
}

/** Ablauf für @FU-142: Server übernimmt alles, die Antwort geht verloren, dann das Ereignis der Beispielzeile. */
async function ablauf142(browser: Browser, testInfo: TestInfo, ereignis: (fall: Fall) => Promise<Page>, optionen: { vorbedingung?: Vorbedingung; betrieb?: Betriebsart; nachEreignis?: () => void } = {}): Promise<void> {
  const petraKontext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const monitorKontext = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  let fall: Fall | undefined;
  try {
    fall = await aufbauen(browser, optionen.betrieb ?? 'antwort-verlieren', { petraKontext, monitorKontext });
    await bestaetigen(fall, optionen.vorbedingung ?? 'antwort-verloren');
    const ollisSeite = await ereignis(fall);
    optionen.nachEreignis?.();
    await dannPruefen142(fall, ollisSeite, testInfo);
  } finally {
    await safeCleanup('Browser schließen', async () => { await fall?.olli.context.close(); await petraKontext.close(); await monitorKontext.close(); });
    await safeCleanup('Kopie löschen', async () => { if (fall) { await deleteCup(fall.id); } });
  }
}

/** Gemeinsamer Ablauf: aufbauen, bestätigen bis zur verlangten Lage, Ereignis, alle Dann-Zeilen. `ereignis` liefert die Seite, auf der Ollis App danach läuft. */
async function ablauf(browser: Browser, testInfo: TestInfo, ereignis: (fall: Fall) => Promise<Page>, optionen: AblaufOptionen = {}): Promise<void> {
  const betrieb = optionen.betrieb ?? 'antwort-verlieren';
  const petraKontext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const monitorKontext = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  let fall: Fall | undefined;
  let waechter: { stoppen: () => Promise<string[]> } | undefined;
  try {
    fall = await aufbauen(browser, betrieb, { petraKontext, monitorKontext });
    waechter = await serverWaechter(fall);
    const lage = await bestaetigen(fall, optionen.vorbedingung ?? STANDARD_VORBEDINGUNG[betrieb]);
    const ollisSeite = await ereignis(fall);
    // Aufbau, Vorbedingung und Ereignis sind hart geprüft und geklappt: erst ab hier darf der bekannte Fehler „erwartet rot“ gelten
    optionen.nachEreignis?.();
    await dannPruefen(fall, ollisSeite, waechter, testInfo, { ereignis: testInfo.title.slice(0, 60), ...lage }, optionen.versionspruefung ?? true);
  } finally {
    await safeCleanup('Wächter beenden', async () => { await waechter?.stoppen(); });
    await safeCleanup('Browser schließen', async () => { await fall?.olli.context.close(); await petraKontext.close(); await monitorKontext.close(); });
    await safeCleanup('Kopie löschen', async () => { if (fall) { await deleteCup(fall.id); } });
  }
}

/** Ereignis „Ollis Seite neu geladen wird“. */
async function ereignisNeuladen(fall: Fall): Promise<Page> {
  const page = fall.olli.page;
  await page.evaluate(() => { (window as unknown as { __vorNeuladen: boolean }).__vorNeuladen = true; });
  const neuesDokument = page.waitForRequest((a) => a.isNavigationRequest() && a.frame() === page.mainFrame());
  const neu = neuLaden(page);
  await neuesDokument;
  await fall.schreibweg.freigeben();
  await neu;
  await expect(page.getByTestId('schedule-shift-button')).toBeVisible({ timeout: 20_000 });
  expect(await page.evaluate(() => (window as unknown as { __vorNeuladen?: boolean }).__vorNeuladen), 'die Seite wurde wirklich neu geladen').toBeUndefined();
  return page;
}

/** Ereignis „Ollis Tab geschlossen und die App neu geöffnet wird“. */
async function ereignisTabZu(fall: Fall): Promise<Page> {
  const alt = fall.olli.page;
  // Die gehaltenen Anfragen werden vorher abgebrochen: schließt man die Seite mit noch gehaltenen Anfragen, gibt der Browser sie
  // zuweilen noch an den Server frei (gemessen: in 4 von 8 Läufen mit `alle-halten` stand der Server danach schon auf n+1).
  await fall.schreibweg.abbrechenGehaltene('failed');
  await alt.close();
  expect(alt.isClosed(), 'der Tab ist geschlossen').toBe(true);
  await fall.schreibweg.freigeben();
  const neu = await fall.olli.context.newPage();
  await spielplanOffen(neu, fall.id);
  expect(neu === alt, 'die App läuft in einem neuen Tab').toBe(false);
  return neu;
}

/** Ereignis „Ollis Netz für 5 Sekunden ausfällt“. */
async function ereignisNetzAusfall(fall: Fall): Promise<Page> {
  const page = fall.olli.page;
  await fall.olli.context.setOffline(true);
  await fall.schreibweg.abbrechenGehaltene('internetdisconnected');
  expect(await page.evaluate(() => navigator.onLine), 'Ollis Gerät ist ohne Netz').toBe(false);
  await page.waitForTimeout(AUSFALL_MS);
  await fall.schreibweg.freigeben();
  await fall.olli.context.setOffline(false);
  await expect.poll(() => page.evaluate(() => navigator.onLine), { message: 'Ollis Gerät hat wieder Netz', timeout: 5_000 }).toBe(true);
  return page;
}

/** Ereignis „Ollis Gerät gesperrt und wieder entsperrt wird“. */
async function ereignisGesperrt(fall: Fall): Promise<Page> {
  const page = fall.olli.page;
  const cdp = await fall.olli.context.newCDPSession(page);
  await page.evaluate(() => {
    const fenster = window as unknown as { __sichtbarkeit: string[] };
    fenster.__sichtbarkeit = [];
    document.addEventListener('visibilitychange', () => { fenster.__sichtbarkeit.push(document.visibilityState); });
  });
  const sichtbarkeit = (zustand: 'hidden' | 'visible'): Promise<void> => page.evaluate((z) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => z });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => z === 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  }, zustand);
  await sichtbarkeit('hidden');
  await cdp.send('Page.setWebLifecycleState', { state: 'frozen' });
  await fall.schreibweg.abbrechenGehaltene('connectionreset');
  await new Promise<void>((resolve) => { setTimeout(resolve, AUSFALL_MS); });
  await cdp.send('Page.setWebLifecycleState', { state: 'active' });
  await fall.schreibweg.freigeben();
  await sichtbarkeit('visible');
  expect(await page.evaluate(() => (window as unknown as { __sichtbarkeit: string[] }).__sichtbarkeit), 'die App hat Sperren und Entsperren bemerkt').toEqual(['hidden', 'visible']);
  return page;
}

/** Ablauf einer Gegenprobe @FU-126: Maria ändert das Turnier wirklich, Ollis Gerät meldet es – auch nach verlorener Antwort. */
async function gegenprobe(browser: Browser, testInfo: TestInfo, betrieb: Betriebsart): Promise<void> {
  const petraKontext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const monitorKontext = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  let fall: Fall | undefined;
  try {
    // Olli bestätigt, die Übertragung ist in der Lage der Betriebsart (Vorbedingung hart geprüft)
    fall = await aufbauen(browser, betrieb, { petraKontext, monitorKontext });
    await bestaetigen(fall, STANDARD_VORBEDINGUNG[betrieb]);
    // Maria ändert das Turnier inzwischen wirklich auf einem anderen Gerät (neuer Titel, neue Version am Server)
    const [turnier] = await svc('GET', `/rest/v1/tournaments?id=eq.${fall.id}&select=version,title`);
    const mariasVersion = Number(turnier.version) + 1;
    await svc('PATCH', `/rest/v1/tournaments?id=eq.${fall.id}`, { title: `${String(turnier.title)} (Maria)`, version: mariasVersion });
    // Ollis Seite wird neu geladen, die Übertragung beginnt von vorn
    const neuesDokument = fall.olli.page.waitForRequest((a) => a.isNavigationRequest() && a.frame() === fall!.olli.page.mainFrame());
    const neu = neuLaden(fall.olli.page);
    await neuesDokument;
    await fall.schreibweg.freigeben();
    await neu;
    const ollisId = await fetchUserIdByEmail(E2E_USERS.owner.email);
    await expect.poll(() => fetchFailedMutationTypes(fall!.olli.page, ollisId), {
      message: '@FU-126: Ollis Eintrag wird als nicht übernommen abgelegt (echte fremde Änderung)', timeout: SERVER_FRIST_MS, intervals: [500],
    }).toContain('SAVE_TOURNAMENT');
    await fall.olli.page.goto(`/#/tournament/${fall.id}/admin/visibility`);
    const status = fall.olli.page.locator('[data-testid="sync-status"]');
    await expect(status, 'Übertragungsanzeige zeigt den Fehler').toHaveAttribute('data-state', 'error', { timeout: 15_000 });
    await status.click();
    await expect(fall.olli.page.locator('body'), 'Meldung „Turnier wurde inzwischen auf einem anderen Gerät geändert“').toContainText(KONFLIKT_TEXT);
    const [danach] = await svc('GET', `/rest/v1/tournaments?id=eq.${fall.id}&select=version,title`);
    expect(String(danach.title), 'Marias Titel steht noch am Server').toContain('(Maria)');
    expect(Number(danach.version), 'Ollis Neuversuch hat Marias Version nicht verändert').toBe(mariasVersion);
    if (betrieb === 'alle-halten') {
      expect((await zeilen(fall.id)).filter((z) => z.original_start !== null), 'Ollis Verschiebung hat Marias Stand nicht überschrieben').toHaveLength(0);
    }
    await testInfo.attach('beleg', { body: JSON.stringify({ betrieb, gehalten: fall.schreibweg.gehaltene(), verloren: fall.schreibweg.verlorene() }), contentType: 'application/json' });
  } finally {
    await safeCleanup('Browser schließen', async () => { await fall?.olli.context.close(); await petraKontext.close(); await monitorKontext.close(); });
    await safeCleanup('Kopie löschen', async () => { if (fall) { await deleteCup(fall.id); } });
  }
}

test.describe('@FU-140 Reißt die Übertragung einer bestätigten Zeitverschiebung mittendrin ab, kommt sie danach vollständig an', () => {
  // eslint-disable-next-line no-empty-pattern
  test.beforeEach(async ({}, testInfo) => {
    test.skip(!testInfo.project.name.includes('desktop'), 'Eigene Turnierkopie, Zuschauer-Seite und Monitor je Fall: nur auf cloud-desktop.');
  });

  // Weg 3 PR 4: Die App speichert in EINEM Aufruf (`rpc/save_tournament`). „Mittendrin“ heißt deshalb: der Aufruf erreicht den Server und wird
  // dort ganz ausgeführt, die Antwort geht verloren (`antwort-verlieren`); danach das Ereignis. Alle Dann-Zeilen sind harte Prüfungen, kein `test.fail`
  // (die Befunde C-SPEICHERN-ABBRUCH-MITTENDRIN-FALSCHER-KONFLIKT und C-SPEICHERN-ERFOLG-NICHT-GEMERKT-FALSCHER-KONFLIKT sind damit behoben).
  // Scheitert Aufbau, Vorbedingung oder Ereignis, ist der Lauf rot (ungültig).

  test('@FU-140 Beispiel „Ollis Seite neu geladen wird“', async ({ browser }, testInfo) => {
    test.setTimeout(180_000);
    await ablauf(browser, testInfo, ereignisNeuladen, { betrieb: 'antwort-verlieren' });
  });

  test('@FU-140 Beispiel „Ollis Tab geschlossen und die App neu geöffnet wird“', async ({ browser }, testInfo) => {
    test.setTimeout(180_000);
    await ablauf(browser, testInfo, ereignisTabZu, { betrieb: 'antwort-verlieren' });
  });

  test('@FU-140 Beispiel „Ollis Netz für 5 Sekunden ausfällt“', async ({ browser }, testInfo) => {
    test.setTimeout(180_000);
    await ablauf(browser, testInfo, ereignisNetzAusfall, { betrieb: 'antwort-verlieren' });
  });

  test('@FU-140 Beispiel „Ollis Gerät gesperrt und wieder entsperrt wird“', async ({ browser }, testInfo) => {
    test.setTimeout(180_000);
    await ablauf(browser, testInfo, ereignisGesperrt, { betrieb: 'antwort-verlieren' });
  });

  // @FU-142: der Server hat den Stand vollständig übernommen (`antwort-verlieren`, Vorbedingung hart: n+1, alle Spiele auf alt+10), die
  // Antwort geht verloren; je Beispielzeile von @FU-142 ein Test. Eigene Dann-Zeilen (`dannPruefen142`); die Zeile „nie neue Version mit
  // alten Uhrzeiten“ gehört nicht zu @FU-142 und entfällt.
  test('@FU-142 Beispiel „Ollis Seite neu geladen wird“, bevor Ollis Gerät die Antwort bekommen hat', async ({ browser }, testInfo) => {
    test.setTimeout(180_000);
    await ablauf142(browser, testInfo, ereignisNeuladen);
  });

  test('@FU-142 Beispiel „Ollis Netz für 5 Sekunden ausfällt“, bevor Ollis Gerät die Antwort bekommen hat', async ({ browser }, testInfo) => {
    test.setTimeout(180_000);
    await ablauf142(browser, testInfo, ereignisNetzAusfall);
  });

  // @FU-141: Der Server hat die erste Verschiebung übernommen, die Antwort geht verloren, Olli ändert danach weiter. Beide Änderungen kommen an,
  // keine Meldung. Je Beispielzeile ein Test; die Warteschlangen-Ebene steht in `MutationQueue.versuchteEintraege.fu140.node.test.ts`.
  test('@FU-141 Beispiel „Spiel 17 auf Feld 2 zusätzlich um 5 Minuten nach hinten“: nach verlorener Antwort kommen beide Änderungen an', async ({ browser }, testInfo) => {
    test.setTimeout(180_000);
    await ablauf141(browser, testInfo);
  });

  test('@FU-141 Z. 2 [Cloud-E2E] Beispiel „Spiel 18 von Feld 1 auf Feld 2 gelegt“: nach verlorener Antwort kommen beide Änderungen an', async ({ browser }, testInfo) => {
    test.setTimeout(180_000);
    await ablauf141(browser, testInfo, spielAufFeld2Legen, spielAllein);
  });

  // Kontrolle: dieselbe Messung ohne Abbruch (die Übertragung stockt nur 3 s, bevor der eine Aufruf den Server erreicht). Sie belegt, dass die
  // Dann-Zeilen (außer der Versionsprüfung, siehe unten) am Server, auf Zuschauer-Seite, Monitor und Ollis Gerät messbar sind: ein rotes Ergebnis kommt dann vom
  // Abbruch, nicht von der Messung.
  test('@FU-140 Kontrolle ohne Abbruch: stockt die Übertragung nur kurz, gelten alle Dann-Zeilen', async ({ browser }, testInfo) => {
    test.setTimeout(180_000);
    await ablauf(browser, testInfo, async (fall) => {
      await fall.olli.page.waitForTimeout(3_000);
      await fall.schreibweg.weiterleitenGehaltene();
      await fall.schreibweg.freigeben();
      return fall.olli.page;
    }, { betrieb: 'alle-halten', versionspruefung: false }); // der eine Aufruf steht 3 s in der Schwebe und geht dann durch
  });

  // Kontrollen je Ereignisart (S4): dasselbe Ereignis, aber der Abbruch trifft die Übertragung, bevor irgendetwas am Server
  // angekommen ist (`alle-halten`). Dann ist der Neuversuch ein ganz normaler erster Versuch, und alle Dann-Zeilen müssen gelten.
  // Das beweist je Ereignisart, dass das Ereignis selbst den Neuversuch nicht verhindert: ein rotes Ergebnis oben käme vom Neuversuch nach verlorener Antwort.
  // Die Versionsprüfung entfällt wie bei der Kontrolle: die Übertragung wird absichtlich angehalten und später freigegeben.
  // Neuladen deckt `zeiten-verschieben.cloud.spec.ts` (@ZP-004/@FU-007) schon so ab.
  test('@FU-140 Kontrolle ohne verlorene Antwort „Ollis Tab geschlossen und die App neu geöffnet wird“', async ({ browser }, testInfo) => {
    test.setTimeout(180_000);
    await ablauf(browser, testInfo, ereignisTabZu, { betrieb: 'alle-halten', versionspruefung: false });
  });

  test('@FU-140 Kontrolle ohne verlorene Antwort „Ollis Netz für 5 Sekunden ausfällt“', async ({ browser }, testInfo) => {
    test.setTimeout(180_000);
    await ablauf(browser, testInfo, ereignisNetzAusfall, { betrieb: 'alle-halten', versionspruefung: false });
  });

  test('@FU-140 Kontrolle ohne verlorene Antwort „Ollis Gerät gesperrt und wieder entsperrt wird“', async ({ browser }, testInfo) => {
    test.setTimeout(180_000);
    await ablauf(browser, testInfo, ereignisGesperrt, { betrieb: 'alle-halten', versionspruefung: false });
  });

  test('@FU-140 @FU-126 Gegenprobe: hat Maria das Turnier inzwischen wirklich auf einem anderen Gerät geändert, meldet Ollis Gerät es', async ({ browser }, testInfo) => {
    test.setTimeout(180_000);
    await gegenprobe(browser, testInfo, 'alle-halten');
  });

  test('@FU-140 @FU-142 @FU-126 Gegenprobe nach verlorener Antwort: Marias echte Änderung zwischen den Versuchen wird gemeldet, nicht geschluckt', async ({ browser }, testInfo) => {
    test.setTimeout(180_000);
    await gegenprobe(browser, testInfo, 'antwort-verlieren');
  });

  // Vorbedingungen müssen wirken: wird die verlangte Lage absichtlich verfehlt (die Anfragen werden alle gehalten, nichts
  // erreicht den Server), ist der Lauf rot (ungültig), und `test.fail` wird nie erreicht. Ohne diese Tests könnte ein Lauf, in
  // dem die verlangte Lage gar nicht eintrat, still als „erwartet rot“ oder als grün gelten.
  test('@FU-140 Vorbedingung „mittendrin“ verfehlt: der Lauf ist rot (ungültig), nie „erwartet rot“', async ({ browser }, testInfo) => {
    test.setTimeout(180_000);
    let erreicht = false;
    await expect(ablauf(browser, testInfo, ereignisNetzAusfall, { betrieb: 'alle-halten', vorbedingung: 'mittendrin', nachEreignis: () => { erreicht = true; } }))
      .rejects.toThrow(/Vorbedingung: die erste Schreibanfrage hat den Server erreicht/);
    expect(erreicht, 'das Ereignis und `test.fail` wurden nie erreicht').toBe(false);
  });

  test('@FU-142 Vorbedingung „Antwort verloren“ verfehlt: der Lauf ist rot (ungültig), nie „erwartet rot“', async ({ browser }, testInfo) => {
    test.setTimeout(180_000);
    let erreicht = false;
    await expect(ablauf142(browser, testInfo, ereignisNeuladen, { betrieb: 'alle-halten', vorbedingung: 'antwort-verloren', nachEreignis: () => { erreicht = true; } }))
      .rejects.toThrow(/Vorbedingung: der Server hat geantwortet und die Antwort ist verworfen/);
    expect(erreicht, 'das Ereignis und `test.fail` wurden nie erreicht').toBe(false);
  });

  // Steuerung selbst: `rpc/save_tournament` wird mitgefangen, jeder andere Aufruf `rpc/…` bleibt ungestört; `antwort-verlieren`
  // führt die Anfrage am Server aus und lässt die Seite „Failed to fetch“ sehen. Die Aufrufe gehen von einer leeren Seite direkt an die
  // Datenbank-Schnittstelle (ohne Anmeldung): eine Antwort des Servers, gleich welche, zeigt „nicht gehalten“.
  test('@FU-140 Schreibweg-Steuerung: `rpc/save_tournament` wird gehalten, andere `rpc/…` laufen ungestört, die Antwort geht verloren', async ({ browser }) => {
    test.setTimeout(60_000);
    const status = getLocalSupabaseStatus();
    const kopf = { apikey: status.anonKey, 'content-type': 'application/json' };
    const aufruf = async (page: Page, art: string, methode: 'POST' | 'PATCH', pfad: string): Promise<string> => page.evaluate(async ([url, m, k]) => {
      try {
        const antwort = await fetch(url, { method: m, headers: JSON.parse(k) as Record<string, string>, body: '{}' });
        return `antwort ${antwort.status}`;
      } catch { return 'Failed to fetch'; }
    }, [`${status.url}${pfad}`, methode, JSON.stringify(kopf)] as const).then((r) => `${art}: ${r}`);

    for (const betrieb of ['alle-halten', 'antwort-verlieren'] as const) {
      const context = await browser.newContext();
      try {
        const page = await context.newPage();
        await page.goto('/');
        const schreibweg = await schreibwegArmieren(context, betrieb);
        // andere rpc-Aufrufe: ungestört (der Server antwortet, egal wie)
        for (const name of ['append_match_events', 'hall_sound_status']) {
          expect(await aufruf(page, name, 'POST', `/rest/v1/rpc/${name}`), `${betrieb}: ${name} läuft ungestört`).toMatch(/: antwort \d+$/);
        }
        expect(schreibweg.gehaltene(), `${betrieb}: nichts davon wurde gehalten`).toEqual([]);
        // rpc/save_tournament: wird abgefangen
        const ziel = aufruf(page, 'save_tournament', 'POST', '/rest/v1/rpc/save_tournament');
        if (betrieb === 'alle-halten') {
          expect(await schreibweg.warteAufGehaltene(5_000), 'rpc/save_tournament wird gehalten').toBe(true);
          expect(schreibweg.gehaltene()[0]).toMatch(/^POST \/rest\/v1\/rpc\/save_tournament/);
          expect(schreibweg.durchgelassen(), 'und hat den Server nicht erreicht').toEqual([]);
          await schreibweg.freigeben();
          expect(await ziel, 'nach dem Freigeben abgebrochen').toBe('save_tournament: Failed to fetch');
        } else {
          expect(await ziel, 'die Seite sieht „Failed to fetch“').toBe('save_tournament: Failed to fetch');
          expect(schreibweg.verlorene()[0], 'der Server hat die Anfrage beantwortet').toMatch(/^POST \/rest\/v1\/rpc\/save_tournament/);
          expect(schreibweg.durchgelassen()).toEqual(schreibweg.verlorene());
        }
      } finally {
        await context.close();
      }
    }
    expect(SCHREIBZIEL.test('/rest/v1/rpc/save_tournament_x'), 'ein anderer Name mit gleichem Anfang wird nicht gefangen').toBe(false);
  });
});
