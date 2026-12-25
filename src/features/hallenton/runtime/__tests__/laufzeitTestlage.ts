/**
 * Testlage der Tonlaufzeit (H3b-2b): ein Tab mit echter Laufzeit, echtem Takt-Adapter samt Worker-Kern
 * (`falscheTaktQuelle`), echtem Web-Audio-Spieler auf `FalscherAudioKontext` (Audiozeit = Uhr), echter Sperre und echtem
 * Kanal auf einem gefälschten Gerät. Der Feldstand ist entweder echt (Supabase-Doppel, `Lage` aus H3b-2a) oder gefälscht
 * (`FalscherFeldStand`: Stand je Feld als Funktion der Zeit, für genaue Lagen der Freigabe).
 * Ein Ton „erklingt“, wenn seine Quelle gestartet und nicht vor dem Start gestoppt wurde; seine Serverzeit folgt aus der
 * Audiozeit. Abpfiff-Ton = „Hupe 2“ (2 s), Halbzeit-Ton = „Hupe 3“ (1 s). Torhymnen (H3c): „Hymne A“ 8 s, „Hymne B“ 7 s,
 * „Hymne C“ 6 s, eine lange mit 14 s; eine nicht ladbare Adresse (`HYMNE.kaputt`).
 */
import type { FeldStand, HallTonArt } from '../../../../core/hallenton';
import type { EngineEvent, MatchContext } from '../../../../core/match';
import { CTX_11, server, stand, stateAus } from '../../../../core/hallenton/__tests__/hallentonFixtures';
import { FalscherAudioKontext, tonDaten } from '../../../../test/hallenton/falscherAudioKontext';
import type { FalscheMedienGeraete } from '../../../../test/hallenton/falscheMedienGeraete';
import { FalschesGeraet } from '../../../../test/hallenton/falschesGeraet';
import { erzeugeFalscheTaktQuelle, type FalscheTaktQuelle } from '../../../../test/hallenton/falscheTaktQuelle';
import { ManuelleUhr } from '../../../../test/hallenton/manuelleUhr';
import { erzeugeAusgangListe } from '../ausgang/ausgangListe';
import { erzeugeAusgangWaechter, type AusgangWaechter } from '../ausgang/ausgangWaechter';
import { erzeugeAusgangWahl, type AusgangWahl } from '../ausgang/ausgangWahl';
import type { FeldStandQuelle, FeldStandVerfuegbarkeit } from '../feldStand';
import { erzeugeGeraeteSperre } from '../geraeteSperre';
import { erzeugeHallLautsprecherLaufzeit, type HallLautsprecherLaufzeit } from '../HallLautsprecherLaufzeit';
import { erzeugeHallTonSpieler, type HallTonSpieler, type Speicher, type TonWahl } from '../hallTonSpieler';
import { erzeugeLautsprecherKanal, type LautsprecherKanal } from '../lautsprecherKanal';
import type { TorWahl } from '../torhymnenSteuerung';
import { flush, Lage } from './feldStandTestlage';

/** Öffentliche Adressen der Torhymnen im Test. */
export const HYMNE = {
  a: 'https://halle.test/hallenton-sounds/hymne-a.mp3',
  b: 'https://halle.test/hallenton-sounds/hymne-b.wav',
  c: 'https://halle.test/hallenton-sounds/hymne-c.m4a',
  lang: 'https://halle.test/hallenton-sounds/hymne-lang.mp3',
  kaputt: 'https://halle.test/hallenton-sounds/hymne-kaputt.mp3',
} as const;
export const HYMNEN_DAUER_SEK: Record<string, number> = { [HYMNE.a]: 8, [HYMNE.b]: 7, [HYMNE.c]: 6, [HYMNE.lang]: 14 };
const DAUER: Record<string, number> = { '/sounds/horn-1.mp3': 3, '/sounds/horn-2.mp3': 2, '/sounds/horn-3.mp3': 1, ...HYMNEN_DAUER_SEK };
const ART_JE_DAUER: Record<number, HallTonArt> = { 2: 'abpfiff', 1: 'halbzeit' };
const HYMNEN_DAUERN = new Set(Object.values(HYMNEN_DAUER_SEK));

export type Stufe = { ab: number; log: EngineEvent[] };

/**
 * Stand eines Felds je Zeit aus Stufen am Server; ein Ereignis um `ab` ist 300 ms später am Rechner bekannt. `alter` ist das
 * Alter der letzten Antwort (fest oder je Zeit).
 */
export function feldAus(stufen: Stufe[], ctx: MatchContext = CTX_11, feldId = 'field-1', alter: number | ((jetzt: number) => number) = server(200)) {
  const states = stufen.map((s) => ({ ab: s.ab, state: stateAus(s.log, ctx) }));
  return (jetzt: number): FeldStand => {
    let aktuell = states[0];
    for (const s of states) {
      if (jetzt >= s.ab + 300) {
        aktuell = s;
      }
    }
    return stand(aktuell.state, ctx, typeof alter === 'function' ? alter(jetzt) : alter, aktuell.ab + 300, feldId);
  };
}

/** Feldstand als Funktion der Zeit; `haengt` hält `aktualisieren` offen (eine Runde läuft). */
export class FalscherFeldStand implements FeldStandQuelle {
  staendeZu: (jetzt: number) => FeldStand[] = () => [];
  verf: FeldStandVerfuegbarkeit = 'verfuegbar';
  gescheitert = false;
  haengt = false;
  aufrufe = 0;
  /** Wie oft das Änderungssignal eine sofortige Abfrage vorgemerkt hat. */
  sofort = 0;
  staendeAufrufe = 0;
  private offen: Array<() => void> = [];

  constructor(private readonly uhr: ManuelleUhr) {}

  aktualisieren(): Promise<void> {
    this.aufrufe += 1;
    return this.haengt ? new Promise((resolve) => { this.offen.push(resolve); }) : Promise.resolve();
  }
  sofortAbfragen(): void {
    this.sofort += 1;
  }
  /** Hängende Runden beenden. */
  loesen(): void {
    this.haengt = false;
    for (const fn of this.offen.splice(0)) {
      fn();
    }
  }
  staende(): FeldStand[] {
    this.staendeAufrufe += 1;
    return this.staendeZu(this.uhr.jetzt());
  }
  naechsterAbfrageTaktMs = (): number => 1000;
  letzteAntwortAt = (): number | null => null;
  letzterVersuchGescheitert = (): boolean => this.gescheitert;
  verfuegbarkeit = (): FeldStandVerfuegbarkeit => this.verf;
  unlesbareSpiele = (): string[] => [];
}

/** Änderungssignal des Monitors (`display:<turnier-id>`) als Doppel: ohne Inhalt, nur „es hat sich etwas geändert“. */
export class FalschesSignal {
  private readonly hoerer = new Set<() => void>();
  anmeldungen = 0;
  anmelden(_turnierId: string, beiSignal: () => void): () => void {
    this.anmeldungen += 1;
    this.hoerer.add(beiSignal);
    return () => { this.hoerer.delete(beiSignal); };
  }
  get angemeldet(): number {
    return this.hoerer.size;
  }
  sende(): void {
    for (const fn of [...this.hoerer]) {
      fn();
    }
  }
}

export interface TabOptionen {
  /** Änderungssignal des Turniers (Rückfall: nur der Takt). */
  signal?: FalschesSignal;
  start: number;
  felder?: number[];
  geraet?: FalschesGeraet;
  uhr?: ManuelleUhr;
  name?: string;
  /** `echt`: Feldstand mit Supabase-Doppel (`lage`); sonst `falsch` (`ffs`). */
  feldStand?: 'echt' | 'falsch';
  wurdeVerworfen?: boolean;
  speicher?: Speicher | null;
  erzeugenScheitert?: boolean;
  /** Versatz der Serveruhr gegen die Uhr des Geräts (ms), z. B. nach `sync()`. */
  serverVersatz?: () => number;
  /** Wirkung von `uhr.sync()` (z. B. Versatz zurücksetzen). */
  beiSync?: () => void;
  /** Versatz der Geräteuhr des Kanals (H3b-3, k4-neu-1: Uhr springt zurück). */
  kanalVersatz?: () => number;
  /** Tonwahl lesen (H3b-3, k4-neu-2: „Anhören“ vor der Aktivierung). */
  leseTonWahl?: () => Promise<Record<'abpfiff' | 'halbzeit', TonWahl>>;
  /** „Ton bei Tor“ und Torhymnen beim Start (H3c). */
  torWahl?: TorWahl;
  /** Ausgänge und Mikrofon des Geräts (H4-6): ohne sie hat der Spieler keinen Ausgang-Wächter, alles wie vor H4-6. */
  medien?: FalscheMedienGeraete;
}

export class Tab {
  readonly geraet: FalschesGeraet;
  readonly uhr: ManuelleUhr;
  readonly takt: FalscheTaktQuelle;
  readonly kontext = new FalscherAudioKontext();
  readonly spieler: HallTonSpieler;
  readonly kanal: LautsprecherKanal;
  readonly laufzeit: HallLautsprecherLaufzeit;
  readonly ffs: FalscherFeldStand;
  readonly lage: Lage | null;
  /** Wahl und Wächter des Ausgangs dieses Tabs (H4-6); nur mit `medien`. */
  readonly wahl: AusgangWahl;
  readonly waechter: AusgangWaechter | null;
  /** Probe der Geräteuhr (`Date.now`, `performance.now`) für den Uhrsprung. */
  wandVersatz = 0;
  /** Adressen, deren Abruf gerade scheitert (z. B. WLAN-Aussetzer), und alle Abrufe (H3c Fixrunde 1). */
  readonly nichtLadbar = new Set<string>();
  readonly geholt: string[] = [];
  syncAufrufe = 0;
  feldStandErzeugt = 0;
  private readonly t0: number;

  constructor(o: TabOptionen) {
    this.geraet = o.geraet ?? new FalschesGeraet();
    this.uhr = o.uhr ?? new ManuelleUhr(o.start);
    this.t0 = this.uhr.jetzt();
    const name = o.name ?? '';
    this.takt = erzeugeFalscheTaktQuelle({ uhr: this.uhr, name, erzeugenScheitert: o.erzeugenScheitert });
    Object.defineProperty(this.kontext, 'currentTime', { get: () => (this.uhr.jetzt() - this.t0) / 1000 });
    const seite = this.geraet.neueSeite();
    this.wahl = erzeugeAusgangWahl({ speicher: seite.speicher, seite: seite.seite });
    this.waechter = o.medien
      ? erzeugeAusgangWaechter({ liste: erzeugeAusgangListe({ geraete: o.medien, berechtigungen: o.medien }), wahl: this.wahl, zeitgeber: this.uhr.gruppe(`ausgang${name}`) })
      : null;
    this.spieler = erzeugeHallTonSpieler({
      ausgang: this.waechter,
      erzeugeKontext: () => this.kontext,
      ladeDaten: (url) => {
        this.geholt.push(url);
        return this.nichtLadbar.has(url) ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve(tonDaten(DAUER[url] ?? 255));
      },
      speicher: o.speicher ?? null,
    });
    const kanalVersatz = o.kanalVersatz ?? (() => 0);
    this.kanal = erzeugeLautsprecherKanal({
      speicher: this.geraet.speicher, kanal: this.geraet.kanal(), tabId: `tab${name}`, jetzt: () => this.uhr.jetzt() + kanalVersatz(),
    });
    this.ffs = new FalscherFeldStand(this.uhr);
    const felder = o.felder ?? [1];
    this.lage = o.feldStand === 'echt' ? new Lage({ felder, uhr: this.uhr }) : null;
    const versatz = o.serverVersatz ?? (() => 0);
    const signal = o.signal;
    this.laufzeit = erzeugeHallLautsprecherLaufzeit({
      turnierId: 'hallencup-nord',
      felder,
      erzeugeTakt: () => this.takt.quelle,
      spieler: this.spieler,
      erzeugeFeldStand: () => {
        this.feldStandErzeugt += 1;
        return this.lage?.fs ?? this.ffs;
      },
      uhr: { serverNow: () => this.uhr.jetzt() + versatz(), sync: () => { this.syncAufrufe += 1; o.beiSync?.(); return Promise.resolve(true); } },
      uhrProbe: () => ({ wandMs: this.uhr.jetzt() + this.wandVersatz, monoMs: this.uhr.jetzt() }),
      sperre: erzeugeGeraeteSperre(this.geraet.sperren),
      kanal: this.kanal,
      wurdeVerworfen: o.wurdeVerworfen ?? false,
      tonWahl: { abpfiff: 'horn-2', halbzeit: 'horn-3' },
      gedaechtnisSpeicher: this.geraet.speicher,
      leseTonWahl: o.leseTonWahl,
      torWahl: o.torWahl,
      hoereAufAenderung: signal ? (id, fn) => signal.anmelden(id, fn) : undefined,
    });
  }

  async starte({ aktivieren = true }: { aktivieren?: boolean } = {}): Promise<void> {
    this.laufzeit.start();
    await flush();
    if (aktivieren) {
      await this.laufzeit.tonAktivieren();
      await flush();
    }
  }

  /** Zeit im 10-ms-Raster vorrücken; nach jedem Schritt laufen die Versprechen der Runde. */
  async vor(ms: number, schritte: Array<{ um: number; tu: () => void }> = []): Promise<void> {
    const offen = [...schritte].sort((a, b) => a.um - b.um);
    const ziel = this.uhr.jetzt() + ms;
    while (this.uhr.jetzt() < ziel) {
      while (offen.length > 0 && offen[0].um <= this.uhr.jetzt()) {
        offen.shift()?.tu();
      }
      this.uhr.vorruecken(Math.min(10, ziel - this.uhr.jetzt()));
      await flush();
    }
    if (offen.some((schritt) => schritt.um <= ziel)) {
      throw new Error('Schritt am Ende des Zeitraums: Zeitraum verlängern');
    }
  }

  /** Erklungene End-Töne mit Serverzeit (ms) und Art; ein vor dem Start abgebrochener Ton erklingt nicht (ohne Torhymnen). */
  toene(): Array<{ at: number; art: HallTonArt; gain: number }> {
    const lautstaerken = this.kontext.gains.filter((g) => g.rampen.length === 0); // je Quelle einer; Blenden zählen nicht
    return this.kontext.quellen.flatMap((quelle, i) => {
      if (HYMNEN_DAUERN.has(quelle.buffer?.duration ?? -1)) {
        return [];
      }
      const start = quelle.starts[0];
      const erklungen = start !== undefined && quelle.stops.every((stop) => stop === undefined || stop > start);
      const art = ART_JE_DAUER[quelle.buffer?.duration ?? 0] ?? 'abpfiff';
      return erklungen ? [{ at: Math.round(this.t0 + start * 1000), art, gain: lautstaerken[i]?.gain.value ?? 0 }] : [];
    });
  }

  /**
   * Gespielte Torhymnen (H3c): welche (`HYMNE`-Schlüssel), Beginn und tatsächliches Ende in Serverzeit (ms) – das Ende ist die
   * zuletzt gesetzte Stoppzeit (Web Audio: der letzte Aufruf gilt) oder das Dateiende, was früher ist –, Lautstärke.
   */
  hymnen(): Array<{ hymne: string; at: number; bis: number; gain: number }> {
    const name = (dauer: number): string => Object.entries(HYMNE).find(([, url]) => HYMNEN_DAUER_SEK[url] === dauer)?.[0] ?? '?';
    const lautstaerken = this.kontext.gains.filter((g) => g.rampen.length === 0);
    return this.kontext.quellen.flatMap((quelle, i) => {
      const dauer = quelle.buffer?.duration ?? -1;
      const start = quelle.starts[0];
      if (!HYMNEN_DAUERN.has(dauer) || start === undefined) {
        return [];
      }
      const stop = quelle.stops.length > 0 ? quelle.stops[quelle.stops.length - 1] ?? start + dauer : start + dauer;
      const bis = Math.min(start + dauer, stop);
      return [{ hymne: name(dauer), at: Math.round(this.t0 + start * 1000), bis: Math.round(this.t0 + bis * 1000), gain: lautstaerken[i]?.gain.value ?? 0 }];
    });
  }

  /** Abgebrochene Töne (gestartet, dann vor dem Start gestoppt). */
  abgebrochen(): number {
    return this.kontext.quellen.filter((q) => q.starts[0] !== undefined && q.stops.some((stop) => stop !== undefined && stop <= q.starts[0])).length;
  }
}
