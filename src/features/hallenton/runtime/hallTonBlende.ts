/**
 * Ausblendung eines gekürzten Tons (@HT-025): ein eigener Gain-Knoten hinter der Lautstärke. So geht die Rampe vom
 * eingestellten Wert aus, und der Regler (er stellt nur den Lautstärke-Knoten) hebt sie nicht auf. Alle Zeiten Audiozeit (s).
 */
import { AUSBLENDEN_SEK } from './hallTonLader';
import type { AudioKontext, AudioZiel, GainKnoten } from './webAudioTypen';

export function erzeugeBlende(kontext: AudioKontext, ziel: AudioZiel, endeAt: number): GainKnoten {
  const blende = kontext.createGain();
  blende.gain.setValueAtTime(1, endeAt - AUSBLENDEN_SEK);
  blende.gain.linearRampToValueAtTime(0, endeAt);
  blende.connect(ziel);
  return blende;
}
