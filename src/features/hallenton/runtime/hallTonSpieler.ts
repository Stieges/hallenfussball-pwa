/**
 * Web-Audio-Spieler des Hallen-Lautsprechers (H3b-1), hinter einer Schnittstelle, damit er im Test austauschbar ist.
 *
 * - `aktivieren()` nur aus einer Nutzergeste („Ton aktivieren“): ruft `resume()` sofort, ohne vorheriges `await`.
 *   Ohne Freigabe: Zustand `not_activated` (@HT-012).
 * - `laden()`: Töne der Tonwahl über `hallTonLader.ts` (Hupen, eigener Ton, Rückfall auf „Hupe 1“, @HT-028 Zeile 4); bei einem
 *   eigenen Ton, der nicht ladbar oder länger als 5 s ist, Zustand `custom_sound_failed`.
 * - `planen(id, art, t)`: `AudioBufferSourceNode.start(t)` → Lautstärke (`GainNode`) → Begrenzer (`DynamicsCompressorNode`)
 *   → Ausgang, harter Stopp nach 5 s. Dieselbe Kennung ersetzt den alten Ton. „Hupe 1“ als Halbzeit-Ton endet schon nach
 *   1,5 s mit Ausblendung (`hallTonBlende.ts`, @HT-003, @HT-025), auch beim „Anhören“.
 * - Lautstärke je Ton (auch Torhymne, Regler `tor`) je Gerät in `localStorage` (`hallenton:lautstaerke`),
 *   nicht turnierweit (@HT-023). Abpfiff-Ton auf 0 % → Zustand `volume_zero` (@HT-039).
 * - H4-6: Ausgang (`ausgang/ausgangSenke.ts`): `output_lost` / `output_unconfirmed` stehen vor `not_activated`, halten die Sperre,
 *   planen und spielen nichts, holen nichts nach; ohne gespeicherte Wahl bleibt alles wie vorher (kein `setSinkId`).
 * - H3c: Torhymnen (`hymnen`, `torhymnenAusgabe.ts`) auf derselben Ausgabe; jeder hier geplante Ton beendet sie zu seinem Beginn.
 */
import type { AudioKontext, AudioPuffer, GainKnoten, KompressorKnoten, QuellKnoten } from './webAudioTypen';
import { browserSpeicher, gespeicherteLautstaerke, schreib, vergissAltenStummWert, LAUTSTAERKE_SCHLUESSEL, type TonArt } from './tonEinstellungen';
import { erzeugeBlende } from './hallTonBlende';
import { erzeugeHallTonLader, HART_STOPP_SEK, type LadeStand, type TonWahl } from './hallTonLader';
import { istAusgangsZustand, type HallTonSpieler, type HallTonSpielerAbhaengigkeiten, type SpielerZustand } from './hallTonSpielerTypen';
import { erzeugeSenke } from './ausgang/ausgangSenke';
import { browserAusgang } from './ausgang/browserAusgang';
import { erzeugeHupenVorschau } from './hallTonVorschau';
import { erzeugeTorhymnenAusgabe } from './torhymnenAusgabe';

export type { AudioKontext, AudioPuffer, AudioZiel, GainKnoten, KompressorKnoten, QuellKnoten } from './webAudioTypen';
export { LAUTSTAERKE_SCHLUESSEL, type ReglerArt, type Speicher, type TonArt } from './tonEinstellungen';

export { HART_STOPP_SEK, type HupenId, type LadeStand, type TonWahl } from './hallTonLader';
export type { AnhoerenErgebnis } from './hallTonVorschau';
export type { HallTonSpieler, HallTonSpielerAbhaengigkeiten, SpielerZustand } from './hallTonSpielerTypen';

/** `startAt`/`endetUm`: Audiozeit von Beginn und Ende (für die Torhymne); `blende` nur bei einem gekürzten Ton. */
interface Geplant { quelle: QuellKnoten; gain: GainKnoten; blende: GainKnoten | null; art: TonArt; startAt: number; endetUm: number }

export function erzeugeHallTonSpieler({ erzeugeKontext, ladeDaten, speicher, ausgang = null }: HallTonSpielerAbhaengigkeiten): HallTonSpieler {
  let kontextWert: AudioKontext | null = null;
  let begrenzerWert: KompressorKnoten | null = null;
  let aktiviert = false;
  let lautstaerke = gespeicherteLautstaerke(speicher);
  vergissAltenStummWert(speicher); // „Stumm“ gibt es nicht mehr (H4-10): ein alter Wert gilt nie
  let puffer: Record<TonArt, AudioPuffer | null> = { abpfiff: null, halbzeit: null };
  let eigenerTonFehlt: Record<TonArt, boolean> = { abpfiff: false, halbzeit: false };
  let kuerzung: Record<TonArt, number | null> = { abpfiff: null, halbzeit: null };
  let letzteWahl: Record<TonArt, TonWahl> | null = null;
  let ladeRunde = 0;
  let jetztZaehler = 0;
  let letzterZustand: SpielerZustand = 'not_activated';
  const geplant = new Map<string, Geplant>();
  const natuerlichBeendet = new Set<string>(); // Töne, die bis zu ihrem Ende klangen (nicht abgebrochen); `endeVerbrauchen` räumt auf
  const zuhoerer = new Set<(zustand: SpielerZustand) => void>();

  /** Zustand ohne den Ausgang (wie vor H4-6); der gewählte Ausgang muss gesetzt sein, sonst „Ton nicht aktiviert“. */
  const grundZustand = (): SpielerZustand => {
    // @HT-012: ohne spielbaren Abpfiff-Ton gilt das Gerät ebenso als „Ton nicht aktiviert“ (der Klick lädt neu)
    if (!aktiviert || kontextWert?.state !== 'running' || puffer.abpfiff === null || !senke.bereit()) {
      return 'not_activated';
    }
    if (lautstaerke.abpfiff === 0) {
      return 'volume_zero';
    }
    return eigenerTonFehlt.abpfiff || eigenerTonFehlt.halbzeit ? 'custom_sound_failed' : 'ready';
  };

  /** @HT-054, @HT-055: der Ausgang geht vor `not_activated` (das Gerät zeigt „Ausgang verloren/bestätigen“). */
  const berechne = (): SpielerZustand => senke.zustand() ?? grundZustand();
  const spielbar = (): boolean => !istAusgangsZustand(berechne()) && berechne() !== 'not_activated';

  const bewerten = (): void => {
    const neu = berechne();
    if (neu !== letzterZustand) {
      letzterZustand = neu;
      for (const fn of [...zuhoerer]) {
        fn(neu);
      }
    }
  };

  const kontext = (): AudioKontext => {
    if (!kontextWert) {
      kontextWert = erzeugeKontext();
      kontextWert.addEventListener('statechange', () => {
        senke.beiStatus(); // steht der Ausgang still, zuerst prüfen: verloren oder nur angehalten?
        bewerten();
      });
      senke.kontextErzeugt();
    }
    return kontextWert;
  };

  const begrenzer = (): KompressorKnoten => {
    if (!begrenzerWert) {
      const k = kontext();
      begrenzerWert = k.createDynamicsCompressor();
      begrenzerWert.threshold.value = -3;
      begrenzerWert.knee.value = 0;
      begrenzerWert.ratio.value = 20;
      begrenzerWert.attack.value = 0.003;
      begrenzerWert.release.value = 0.25;
      begrenzerWert.connect(k.destination);
    }
    return begrenzerWert;
  };

  const trennen = (eintrag: Geplant): void => {
    eintrag.quelle.disconnect();
    eintrag.gain.disconnect();
    eintrag.blende?.disconnect();
  };

  const lader = erzeugeHallTonLader({ kontext, ladeDaten });
  const vorschau = erzeugeHupenVorschau({ kontext, begrenzer });
  /** Klingt gerade ein echter End-Ton oder Testton? (Beginn erreicht, Ende noch nicht.) */
  const echterTonKlingt = (): boolean => [...geplant.values()].some((e) => e.startAt <= kontext().currentTime && kontext().currentTime < e.endetUm);
  const senke = erzeugeSenke({
    ausgang,
    kontext: () => kontextWert,
    geaendert: bewerten,
    beiVerlust: () => {
      // Ausgang weg oder unbestätigt: nichts Geplantes darf nach der Rückkehr nachgeholt werden (Web Audio spielt Vergangenes sofort)
      for (const id of [...geplant.keys()]) {
        abbrechen(id);
      }
      hymnen.stoppen();
      vorschau.beenden();
    },
    darfResume: () => aktiviert,
  });
  letzterZustand = berechne();
  const hymnen = erzeugeTorhymnenAusgabe({
    kontext, begrenzer, dekodiere: lader.dekodiere, andereToene: () => geplant.values(), lautstaerke: () => lautstaerke.tor,
    vorschauBeenden: vorschau.beenden,
    darf: () => aktiviert && kontextWert?.state === 'running' && lautstaerke.tor > 0 && senke.zustand() === null && senke.bereit(), // ohne geladenen Abpfiff-Ton
  });

  const abbrechen = (id: string): void => {
    const eintrag = geplant.get(id);
    if (!eintrag) {
      return;
    }
    geplant.delete(id);
    try {
      eintrag.quelle.stop(kontext().currentTime);
    } catch {
      // schon beendet
    }
    trennen(eintrag);
    hymnen.toeneGeaendert(); // die Hymne läuft wieder bis zu ihrer harten Grenze
  };

  // Ein Ton mit vergangener Startzeit spielt sofort (Web Audio): die 5-s-Regel von @HT-013 („kein altes Ende nachholen“)
  // muss deshalb der Planer halten, der Spieler prüft sie nicht.
  const planen = (id: string, art: TonArt, startAtAudioSec: number): boolean => {
    const ton = puffer[art];
    if (!spielbar() || lautstaerke[art] === 0 || !ton) {
      return false;
    }
    abbrechen(id);
    natuerlichBeendet.delete(id);
    vorschau.beendenUm(startAtAudioSec); // ein echter Ton beendet jedes Anhören zu seinem Beginn
    const k = kontext();
    const quelle = k.createBufferSource();
    const kurz = kuerzung[art];
    // ein gekürzter Ton zählt ab seinem wirklichen Beginn: verspätet übergeben, klänge er sonst kürzer oder gar nicht
    const startAt = kurz === null ? startAtAudioSec : Math.max(startAtAudioSec, k.currentTime);
    const maxSek = kurz ?? HART_STOPP_SEK;
    const endetUm = startAt + Math.min(ton.duration, maxSek);
    const blende = kurz === null ? null : erzeugeBlende(k, begrenzer(), endetUm);
    const gain = k.createGain();
    quelle.buffer = ton;
    gain.gain.value = lautstaerke[art] / 100;
    quelle.connect(gain);
    gain.connect(blende ?? begrenzer());
    const eintrag: Geplant = { quelle, gain, blende, art, startAt, endetUm };
    quelle.onended = () => {
      if (geplant.get(id) === eintrag) {
        geplant.delete(id);
        natuerlichBeendet.add(id); // nicht abgebrochen (ein Abbruch nimmt den Eintrag vorher aus `geplant`): der Ton hat geklungen
      }
      trennen(eintrag);
    };
    quelle.start(startAtAudioSec);
    quelle.stop(startAt + maxSek);
    geplant.set(id, eintrag);
    hymnen.toeneGeaendert(); // jeder Ton beendet eine laufende Hymne genau zu seinem Beginn (@HT-024)
    return true;
  };

  const laden = async (toene: Record<TonArt, TonWahl>): Promise<Record<TonArt, LadeStand>> => {
    letzteWahl = toene;
    const runde = ++ladeRunde;
    const { puffer: neuePuffer, eigenerTonFehlt: neuFehlt, stand, kuerzung: neuKuerzung } = await lader.ladeWahl(toene);
    if (runde === ladeRunde) {
      puffer = neuePuffer;
      eigenerTonFehlt = neuFehlt;
      kuerzung = neuKuerzung;
      bewerten();
    }
    return stand;
  };

  return {
    async aktivieren() {
      const k = kontext();
      const freigabe = k.resume(); // sofort in der Geste, vor jedem await
      aktiviert = true;
      try {
        await freigabe;
      } catch {
        // verweigert: der Zustand bleibt not_activated
      }
      await senke.fertig(); // der gewählte Ausgang ist gesetzt, bevor der Zustand gilt (H4-6)
      if (puffer.abpfiff === null && letzteWahl) {
        await laden(letzteWahl); // @HT-012: der Klick lädt einen nicht geladenen Abpfiff-Ton neu
      }
      bewerten();
      return berechne() !== 'not_activated';
    },
    laden,
    planen,
    abbrechen,
    jetztSpielen(art) {
      jetztZaehler += 1;
      return planen(`jetzt-${jetztZaehler}`, art, kontext().currentTime);
    },
    anhoeren(art) {
      const ton = puffer[art];
      if (!spielbar() || lautstaerke[art] === 0 || !ton) {
        return false;
      }
      if (echterTonKlingt() || hymnen.laeuft()) {
        return 'belegt';
      }
      hymnen.anhoerenStoppen();
      vorschau.spielen(art, ton, lautstaerke[art], kuerzung[art] ?? HART_STOPP_SEK, kuerzung[art] !== null);
      // ein schon geplanter End-Ton beendet das Anhören zu seinem Beginn (wie bei der Torhymne)
      const jetzt = kontext().currentTime;
      const naechster = Math.min(...[...geplant.values()].filter((e) => e.startAt > jetzt).map((e) => e.startAt));
      if (Number.isFinite(naechster)) {
        vorschau.beendenUm(naechster);
      }
      return true;
    },
    audioZeitFuerServerZeit(serverMs, serverNowMs) {
      const k = kontext();
      return k.currentTime + (serverMs - serverNowMs) / 1000 - (k.outputLatency ?? 0);
    },
    lautstaerke: (art) => lautstaerke[art],
    setzeLautstaerke(art, prozent) {
      const wert = Math.round(Math.min(100, Math.max(0, prozent)));
      lautstaerke = { ...lautstaerke, [art]: wert };
      schreib(speicher, LAUTSTAERKE_SCHLUESSEL, JSON.stringify(lautstaerke));
      if (art === 'tor') {
        hymnen.setzeLautstaerke(wert);
      } else {
        vorschau.setzeLautstaerke(art, wert);
      }
      for (const eintrag of geplant.values()) {
        if (eintrag.art === art) {
          eintrag.gain.gain.value = wert / 100;
        }
      }
      bewerten();
    },
    zustand: berechne,
    ausgabeLaeuft: () => grundZustand() !== 'not_activated',
    tonGeladen: () => puffer.abpfiff !== null,
    onZustand(fn) {
      zuhoerer.add(fn);
      return () => zuhoerer.delete(fn);
    },
    geplant: () => [...geplant.keys()],
    endeVerbrauchen(id) {
      return natuerlichBeendet.delete(id);
    },
    audioKontext: kontext,
    hymnen,
  };
}

async function holeDaten(url: string): Promise<ArrayBuffer> {
  const antwort = await fetch(url);
  if (!antwort.ok) {
    throw new Error(`Ton nicht ladbar (${antwort.status})`);
  }
  return antwort.arrayBuffer();
}

/** Spieler mit echtem `AudioContext`, `fetch` und `localStorage` (Browser). */
export function erzeugeBrowserHallTonSpieler(): HallTonSpieler {
  const erzeugeKontext = (): AudioKontext => new AudioContext();
  return erzeugeHallTonSpieler({ erzeugeKontext, ladeDaten: holeDaten, speicher: browserSpeicher(), ausgang: browserAusgang().waechter });
}
