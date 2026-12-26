/**
 * Ausschnitte der Web-Audio-Typen für den Hallen-Lautsprecher (H3b-1). Ein echter `AudioContext` erfüllt `AudioKontext`
 * (vom Compiler geprüft in `erzeugeBrowserHallTonSpieler`); im Test ersetzt ihn `src/test/hallenton/falscherAudioKontext.ts`.
 */
export type AudioZiel = object;
export interface AudioPuffer { readonly duration: number }
interface AudioWert { value: number }
export interface QuellKnoten {
  buffer: AudioPuffer | null;
  onended: ((ereignis: Event) => unknown) | null;
  connect(ziel: AudioZiel): unknown;
  disconnect(): void;
  start(wann?: number): void;
  stop(wann?: number): void;
}
/** Lautstärke mit Automatik (Ausblenden). */
interface AudioRampe extends AudioWert {
  setValueAtTime(wert: number, um: number): unknown;
  linearRampToValueAtTime(wert: number, um: number): unknown;
}
export interface GainKnoten { readonly gain: AudioRampe; connect(ziel: AudioZiel): unknown; disconnect(): void }
export interface KompressorKnoten {
  readonly threshold: AudioWert; readonly knee: AudioWert; readonly ratio: AudioWert;
  readonly attack: AudioWert; readonly release: AudioWert;
  connect(ziel: AudioZiel): unknown;
}
export interface AudioKontext {
  readonly currentTime: number;
  readonly outputLatency?: number;
  readonly state: string;
  /** Gewählter Ausgang (H4-6, Chrome/Edge ab 110; fehlt in Safari und Firefox): Kennung oder „keiner“. */
  readonly sinkId?: string | { readonly type: string };
  readonly destination: AudioZiel;
  resume(): Promise<void>;
  /** Fehlt im Browser ohne Ausgangswahl (H4-6): dann bleibt es beim „Standard“ des Systems. */
  setSinkId?(sinkId: string): Promise<void>;
  decodeAudioData(daten: ArrayBuffer): Promise<AudioPuffer>;
  createBufferSource(): QuellKnoten;
  createGain(): GainKnoten;
  createDynamicsCompressor(): KompressorKnoten;
  addEventListener(type: 'statechange' | 'sinkchange', fn: () => void): void;
  removeEventListener(type: 'statechange' | 'sinkchange', fn: () => void): void;
}
