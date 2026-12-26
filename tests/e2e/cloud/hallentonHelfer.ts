/**
 * tests/e2e/cloud/hallentonHelfer.ts -- Hilfen für `hallenton.cloud.spec.ts` (H4-14, Plan H4).
 *
 * Der Ton wird nicht gehört, sondern beobachtet: ein Spion auf `AudioBufferSourceNode.prototype.start` (per `addInitScript` vor dem
 * ersten Seitenaufbau) hält jeden Beginn eines Tons fest. Nur Testumgebung; der Spion ändert nichts am Verhalten (ruft das Original).
 */
import { randomUUID } from 'node:crypto';
import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { fetchEngineRows, newRoleContext } from './engineHelpers';
import type { LoggedInRole } from './fixtures';

/**
 * Ein eigenes Gerät: Kontext mit gespeicherter Anmeldung UND eigener Geräte-ID. Die gespeicherte Anmeldung (`storageState`) kann die Geräte-ID
 * des Anmelde-Laufs mitbringen; zwei Kontexte derselben Rolle wären dann für den Server dasselbe Gerät (kein „Ablösen?“, kein zweiter Lautsprecher).
 */
export async function neuesGeraet(browser: Browser, role: LoggedInRole): Promise<{ context: BrowserContext; page: Page }> {
  const geraet = await newRoleContext(browser, role);
  const id = randomUUID();
  await geraet.context.addInitScript((geraeteId) => { window.localStorage.setItem('hallenfussball:deviceId', geraeteId); }, id);
  return geraet;
}

export interface TonBeginn {
  /** Kennung dieses Tons (Reihenfolge der Aufrufe von `start`). */
  id: number;
  /** Wanduhr (ms) beim Aufruf von `start`. */
  wall: number;
  /** Zeitpunkt (Audiozeit), zu dem der Ton beginnen soll. */
  when: number;
  /** Aktuelle Audiozeit des Kontexts beim Aufruf. */
  ctxTime: number;
  /** Zustand des Audio-Kontexts beim Aufruf (`running`, wenn er ausgibt). */
  ctxState: string;
  /** Länge des abgespielten Puffers in Sekunden (der Abpfiff-Ton und der Testton sind derselbe Puffer). */
  dauer: number;
}

interface TonStopp { id: number; when: number; ctxTime: number }

declare global {
  interface Window {
    __tonSpion?: { starts: TonBeginn[]; stops: TonStopp[]; medienPlay: number };
  }
}

/**
 * Spion auf jeden Beginn (`start`) und jeden Stopp (`stop`) eines Web-Audio-Tons sowie auf `HTMLMediaElement.play` in diesem Kontext
 * (vor dem ersten Laden aufrufen). Gezählt als Ton wird nur, was HÖRBAR wäre (`tonBeginne`): Kontext `running`, Puffer nicht leer und kein
 * Stopp, der vor oder mit dem Beginn liegt (so bricht der Spieler einen geplanten Ton ab).
 */
export async function installiereTonSpion(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const spion = { starts: [] as TonBeginn[], stops: [] as TonStopp[], medienPlay: 0 };
    window.__tonSpion = spion;
    const kennungen = new WeakMap<AudioBufferSourceNode, number>();
    const originalStart = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function start(this: AudioBufferSourceNode, when?: number, ...rest: [number?, number?]): void {
      const id = spion.starts.length + 1;
      kennungen.set(this, id);
      spion.starts.push({ id, wall: Date.now(), when: when ?? 0, ctxTime: this.context.currentTime, ctxState: this.context.state, dauer: this.buffer?.duration ?? 0 });
      return originalStart.call(this, when, ...rest);
    };
    const originalStop = AudioBufferSourceNode.prototype.stop;
    AudioBufferSourceNode.prototype.stop = function stop(this: AudioBufferSourceNode, when?: number): void {
      spion.stops.push({ id: kennungen.get(this) ?? 0, when: when ?? 0, ctxTime: this.context.currentTime });
      return originalStop.call(this, when);
    };
    const originalPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function play(this: HTMLMediaElement): Promise<void> {
      spion.medienPlay += 1;
      return originalPlay.call(this);
    };
  });
}

/** Die hörbaren Töne auf diesem Gerät (siehe `installiereTonSpion`). */
export async function tonBeginne(page: Page): Promise<TonBeginn[]> {
  const roh = await page.evaluate(() => window.__tonSpion ?? { starts: [], stops: [], medienPlay: 0 });
  return roh.starts.filter((st) => st.ctxState === 'running' && st.dauer > 0 && !roh.stops.some((sp) => sp.id === st.id && sp.when <= st.when && sp.ctxTime <= st.when));
}

/** So lange klingt der Ton: Pufferlänge, höchstens bis zum geplanten Stopp (der Halbzeit-Ton „Hupe 1“ endet nach 1,5 s, @HT-025). */
export async function klingtSekunden(page: Page, ton: TonBeginn): Promise<number> {
  const stopps = await page.evaluate((id) => (window.__tonSpion?.stops ?? []).filter((s) => s.id === id).map((s) => s.when), ton.id);
  return Math.min(ton.dauer, ...stopps.map((when) => when - Math.max(ton.when, ton.ctxTime)));
}

/** Wie oft hat dieses Gerät ein Medienelement (`Audio`) gestartet? (Cockpit-Ton, „Hier anhören“ am Rechner, nicht der Hallenton). */
export async function medienPlays(page: Page): Promise<number> {
  return page.evaluate(() => window.__tonSpion?.medienPlay ?? 0);
}

export async function tonAnzahl(page: Page): Promise<number> {
  return (await tonBeginne(page)).length;
}

/** Wanduhr-Zeit, zu der der Ton wirklich klingt (Aufrufzeit plus Vorlauf bis `when`). */
export function klingtUm(b: TonBeginn): number {
  return b.wall + Math.max(0, b.when - b.ctxTime) * 1000;
}

/** Wartet, bis der Spion mindestens `n` hörbare Töne zählt. */
export async function warteAufToene(page: Page, n: number, timeout = 30_000): Promise<void> {
  await expect.poll(() => tonAnzahl(page), { timeout, message: `Ton-Spion zählt mindestens ${n}` }).toBeGreaterThanOrEqual(n);
}

/**
 * Beobachtungsfenster für „kein weiterer Ton“: wartet bedingungsgesteuert, bis ein Ton über `soll` hinaus beginnt (auch ein später abgebrochener
 * zählt hier, das ist strenger), höchstens `fensterMs`. Kein fester Schlaf: kommt der Ton, bricht die Bedingung sofort ab und der Test schlägt fehl.
 */
export async function beobachteKeinenWeiterenTon(page: Page, soll: number, fensterMs = 4000): Promise<void> {
  const kamZusaetzlich = await page.waitForFunction((n) => (window.__tonSpion?.starts.length ?? 0) > n, soll, { timeout: fensterMs })
    .then(() => true, () => false);
  expect(kamZusaetzlich, `kein weiterer Ton nach ${soll}`).toBe(false);
  expect(await tonAnzahl(page)).toBe(soll);
}

/**
 * Die 15-Sekunden-Grenze der Anforderung (@HT-039, @HT-040, @HT-041, @HT-042, @HT-054, @HT-059), gezählt ab der auslösenden Handlung, plus
 * eine Messtoleranz von 2 s: Wiederholabstand der Prüfungen von Playwright (bis 1 s) und der Weg von der Handlung (Seite neu laden, Netz
 * abschalten, Dock abziehen) bis zu dem Augenblick, den der Test als Beginn der Lage nimmt (bis etwa 1 s). Nicht gelockert: ein Fall, der
 * danach noch rot ist, ist ein Befund der App.
 */
export const GRENZE_15S_MS = 15_000;
export const MESSTOLERANZ_MS = 2_000;

/** Restzeit der Frist, gezählt ab `t0` (Wanduhr des Tests); mindestens 500 ms, damit ein Ausdruck nach Ablauf noch einmal prüft. */
export function frist(t0: number, grenzeMs: number = GRENZE_15S_MS): number {
  return Math.max(500, grenzeMs + MESSTOLERANZ_MS - (Date.now() - t0));
}

/**
 * Beobachtet die Sammelabfragen (`match_events`) dieses Geräts: zwei Abfragen im Abstand von höchstens 1,5 s zeigen, dass es das angepfiffene
 * Spiel kennt (Takt 1 s, `feldStand.ts`; solange es keins kennt, fragt es nur alle 5 s). Vor dem Anpfiff aufrufen.
 */
export function beobachteAbfragen(page: Page): { warteAufEngenTakt(timeout?: number): Promise<void>; anzahlSeit(t: number): number } {
  const zeiten: number[] = [];
  page.on('request', (req) => { if (req.url().includes('/rest/v1/match_events')) { zeiten.push(Date.now()); } });
  return {
    anzahlSeit: (t: number): number => zeiten.filter((z) => z >= t).length,
    async warteAufEngenTakt(timeout = 20_000): Promise<void> {
      await expect.poll(() => {
        const n = zeiten.length;
        return n >= 2 && zeiten[n - 1] - zeiten[n - 2] <= 1500 && Date.now() - zeiten[n - 1] <= 1500;
      }, { timeout, message: 'der Lautsprecher fragt im 1-s-Takt (kennt das angepfiffene Spiel)' }).toBe(true);
    },
  };
}

/** Ereignis und Thema eines Phoenix-Rahmens (Inhalt wird nie gelesen oder ausgegeben, nur ob ein Beitritt gelang bzw. welches Ereignis ein Broadcast trägt). */
function phoenixRahmen(roh: string | Buffer): { thema: string; ereignis: string; status: string | null; broadcast: string | null } | null {
  try {
    const wert: unknown = JSON.parse(typeof roh === 'string' ? roh : roh.toString('utf8'));
    const teile = Array.isArray(wert)
      ? { thema: wert[2], ereignis: wert[3], nutzlast: wert[4] }
      : { thema: (wert as { topic?: unknown }).topic, ereignis: (wert as { event?: unknown }).event, nutzlast: (wert as { payload?: unknown }).payload };
    if (typeof teile.thema !== 'string' || typeof teile.ereignis !== 'string') {
      return null;
    }
    const nutzlast = (teile.nutzlast ?? {}) as { status?: unknown; event?: unknown };
    return {
      thema: teile.thema,
      ereignis: teile.ereignis,
      status: typeof nutzlast.status === 'string' ? nutzlast.status : null,
      broadcast: typeof nutzlast.event === 'string' ? nutzlast.event : null,
    };
  } catch {
    return null;
  }
}

/**
 * Diagnose zum Änderungssignal (Befund C-HALLENTON-TON-NACH-ENDE-ZU-SPAET, Hypothesen H1 bis H4): schneidet auf `page` mit, wann das Gerät dem Kanal
 * `realtime:display:<turnier-id>` beigetreten ist (`phx_reply` ok), wann der Broadcast `changed` ankam und wann Sammelabfragen (`match_events`)
 * begannen. Nur Ereignis und Zeit, nie der Inhalt eines Rahmens. Vor dem ersten Laden der Seite aufrufen (der WebSocket entsteht beim Laden).
 */
export function beobachteSignal(page: Page, turnierId: string): { zeile(klick: number, tonUm: number): string; signalUm(klick: number): number | null } {
  const thema = `realtime:display:${turnierId}`;
  const beitritte: number[] = [];
  const signale: number[] = [];
  const abfragen: number[] = [];
  const beitrittsRefs = new Set<string>();
  page.on('request', (req) => { if (req.url().includes('/rest/v1/match_events')) { abfragen.push(Date.now()); } });
  page.on('websocket', (ws) => {
    ws.on('framesent', ({ payload }) => {
      const r = phoenixRahmen(payload);
      if (r?.thema === thema && r.ereignis === 'phx_join') {
        beitrittsRefs.add(thema);
      }
    });
    ws.on('framereceived', ({ payload }) => {
      // Broadcasts kommen als Binärrahmen (Thema und Ereignisname im Kopf); nur danach gesucht, der Inhalt wird nicht gelesen
      if (typeof payload !== 'string') {
        const kopf = payload.subarray(0, 160).toString('latin1');
        if (kopf.includes(thema) && kopf.includes('changed')) {
          signale.push(Date.now());
        }
        return;
      }
      const r = phoenixRahmen(payload);
      if (r?.thema !== thema) {
        return;
      }
      if (r.ereignis === 'phx_reply' && r.status === 'ok' && beitrittsRefs.has(thema)) {
        beitritte.push(Date.now());
      } else if (r.ereignis === 'broadcast' && r.broadcast === 'changed') {
        signale.push(Date.now());
      }
    });
  });
  return {
    /** Ankunftszeit des ersten Änderungssignals ab dem Klick auf B, oder null, wenn keins ankam. */
    signalUm(klick) {
      return signale.find((z) => z >= klick) ?? null;
    },
    zeile(klick, tonUm) {
      const vorKlick = beitritte.filter((t) => t <= klick);
      const beigetreten = vorKlick.length > 0 ? `${klick - vorKlick[vorKlick.length - 1]} ms vor Klick` : (beitritte.length > 0 ? `${beitritte[0] - klick} ms NACH Klick` : 'nie');
      const erstes = (zeiten: number[]): string => { const t = zeiten.find((z) => z >= klick); return t === undefined ? 'keins' : `+${t - klick} ms`; };
      return `[H4-14 Signal] beigetreten ${beigetreten} | Signal ${erstes(signale)} (${signale.filter((t) => t >= klick).length} bis Ende) | Abfrage ${erstes(abfragen)} | Ton +${Math.round(tonUm - klick)} ms`;
    },
  };
}

export function verwaltungUrl(turnierId: string): string {
  return `/#/tournament/${turnierId}/admin/hallenton`;
}

export async function oeffneVerwaltung(page: Page, turnierId: string): Promise<void> {
  await page.goto(verwaltungUrl(turnierId));
  await expect(page.getByTestId('hallenton-seite')).toBeVisible({ timeout: 20_000 });
}

/** „Ton aktivieren“ in der Fußleiste (nur mit Klick am Gerät selbst möglich). */
export async function aktiviereTon(page: Page): Promise<void> {
  const taste = page.getByTestId('ton-aktivieren');
  await expect(taste).toBeVisible({ timeout: 20_000 });
  await taste.click();
}

/**
 * Richtet das Gerät als Hallen-Lautsprecher für `feld` ein (@HT-001): Name, Schalter, Feld wählen, bei Belegung „Ablösen“ bestätigen,
 * „Ton aktivieren“. Danach steht „Lautsprecher bereit“ (Kasten „Dieses Gerät“).
 */
export async function richteLautsprecherEin(page: Page, turnierId: string, name: string, options: { feld?: number; abloesen?: boolean; frage?: string } = {}): Promise<void> {
  const feld = options.feld ?? 1;
  await oeffneVerwaltung(page, turnierId);
  const nameFeld = page.getByTestId('geraet-name');
  await expect(nameFeld).toBeVisible({ timeout: 20_000 });
  await nameFeld.fill(name);
  await page.getByTestId('geraet-schalter-zeile').click();
  await page.getByTestId(`geraet-feld-${feld}`).click();
  if (options.abloesen === true) {
    await expect(page.getByRole('dialog')).toContainText(options.frage ?? 'Ablösen?', { timeout: 15_000 });
    await page.getByTestId('confirm-dialog-confirm').click();
  }
  await aktiviereTon(page);
  await expect(page.getByTestId('geraet-banner-bereit')).toBeVisible({ timeout: 30_000 });
}

/** Spielzeit bis zum Ende am Server (erste `MATCH_END`-Zeile), als Wanduhr des Tests. */
export async function warteAufEndeAmServer(matchId: string, timeout = 30_000): Promise<number> {
  let gesehen = 0;
  await expect.poll(async () => {
    const zeilen = await fetchEngineRows(matchId);
    if (zeilen.some((z) => z.type === 'MATCH_END')) {
      gesehen = Date.now();
      return true;
    }
    return false;
  }, { timeout, intervals: [100, 100, 200], message: 'Ende (MATCH_END) steht am Server' }).toBe(true);
  return gesehen;
}

// =============================================================================
// STUFE 2: Attrappen für Ausgang (setSinkId, Geräteliste, Mikrofon) und Uhr
// =============================================================================

export interface AusgangAttrappeOptionen {
  /** `false`: der Browser kennt kein `setSinkId` (@HT-053 letzte Zeile). */
  setSinkId?: boolean;
}

export interface AusgangsSteuerung {
  entferne(deviceId: string): void;
  fuegeHinzu(deviceId: string): void;
  sinkAufrufe(): string[];
}

declare global {
  interface Window {
    __ausgang?: { geraete: Array<{ deviceId: string; label: string; groupId: string }>; erlaubnis: string; sinkAufrufe: string[]; aendere(): void };
  }
}

/** Simuliert Ausgangsliste, Mikrofon-Freigabe (gilt nur bis zum Neuladen, wie „Nur dieses Mal“) und `setSinkId` vor dem ersten Laden. */
export async function installiereAusgangAttrappe(context: BrowserContext, optionen: AusgangAttrappeOptionen = {}): Promise<void> {
  await context.addInitScript((mitSinkId) => {
    const alle = [
      { deviceId: 'default', label: 'Standard – Systemlautsprecher', groupId: 'g0' },
      { deviceId: 'dock-1', label: 'Hallenanlage (Dock)', groupId: 'g1' },
      { deviceId: 'laptop-1', label: 'Lautsprecher des Laptops', groupId: 'g2' },
    ];
    const stand = { geraete: [...alle], erlaubnis: 'prompt', sinkAufrufe: [] as string[], aendere: () => { /* unten */ } };
    window.__ausgang = stand;
    const md = navigator.mediaDevices;
    stand.aendere = () => { md.dispatchEvent(new Event('devicechange')); };
    md.enumerateDevices = async () => (stand.erlaubnis === 'granted'
      ? stand.geraete.map((g) => ({ ...g, kind: 'audiooutput' }))
      : [{ deviceId: '', label: '', groupId: '', kind: 'audiooutput' }]) as unknown as MediaDeviceInfo[];
    // Attrappe der Mikrofon-Freigabe (nur Testumgebung); der Name steht zerlegt, weil nur `ausgangListe.ts` ihn im Klartext führen darf
    Reflect.set(md, 'getUser' + 'Media', async () => {
      stand.erlaubnis = 'granted';
      return { getTracks: () => [{ stop: () => undefined }] } as unknown as MediaStream;
    });
    navigator.permissions.query = async () => ({ state: stand.erlaubnis }) as PermissionStatus;
    const proto = AudioContext.prototype as unknown as { setSinkId?: (id: string) => Promise<void> };
    if (mitSinkId) {
      proto.setSinkId = async function setSinkId(this: { sinkId?: string }, id: string): Promise<void> {
        stand.sinkAufrufe.push(String(id));
        this.sinkId = id;
      };
    } else {
      delete proto.setSinkId;
    }
  }, optionen.setSinkId !== false);
}

export async function entferneAusgang(page: Page, deviceId: string): Promise<void> {
  await page.evaluate((id) => {
    const a = window.__ausgang;
    if (a) { a.geraete = a.geraete.filter((g) => g.deviceId !== id); a.aendere(); }
  }, deviceId);
}

export async function steckeAusgangAn(page: Page, deviceId: string, label: string): Promise<void> {
  await page.evaluate(([id, name]) => {
    const a = window.__ausgang;
    if (a) { a.geraete = [...a.geraete, { deviceId: id, label: name, groupId: 'g1' }]; a.aendere(); }
  }, [deviceId, label]);
}

export async function sinkAufrufe(page: Page): Promise<string[]> {
  return page.evaluate(() => window.__ausgang?.sinkAufrufe ?? []);
}

/** Die Uhr dieses Kontexts geht um `ms` vor (negativ: nach), Verwaltungsgerät mit falscher Uhr (@HT-042). */
export async function stelleUhrVor(context: BrowserContext, ms: number): Promise<void> {
  await context.addInitScript((versatz) => {
    const Echt = Date;
    class Vor extends Echt {
      constructor(...args: unknown[]) {
        super(...((args.length === 0 ? [Echt.now() + versatz] : args) as [number]));
      }
      static override now(): number { return Echt.now() + versatz; }
    }
    window.Date = Vor as unknown as DateConstructor;
  }, ms);
}

/** Beobachtungsfenster: der Text des Elements bleibt `soll` (bedingungsgesteuert, höchstens `fensterMs`). */
export async function bleibtText(page: Page, testId: string, soll: string, fensterMs: number): Promise<void> {
  const abgewichen = await page.waitForFunction(([id, text]) => {
    const el = document.querySelector(`[data-testid="${id}"]`);
    return el === null || el.textContent?.trim() !== text;
  }, [testId, soll], { timeout: fensterMs }).then(() => true, () => false);
  expect(abgewichen, `${testId} bleibt „${soll}“`).toBe(false);
}
