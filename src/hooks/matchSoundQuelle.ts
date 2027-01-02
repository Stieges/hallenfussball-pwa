/**
 * Woher der Cockpit-Ton kommt (`useMatchSound`): immer eine Blob-Adresse, die der Aufrufer wieder freigibt.
 * Die mitgelieferte Hupe wird ganz geholt (aus dem Vorrat des Service Workers, auch ohne Netz, @HT-033), statt dem Audio-Element
 * die Datei-Adresse zu geben: Dessen Teilanfragen beantwortet der Vorrat nie mit 206, Safari verlangt das teils.
 */
import type { MatchSoundPreset } from '../types/tournament';
import { getCustomSoundUrl } from '../utils/soundStorage';

const PRESET_SOUNDS: Record<Exclude<MatchSoundPreset, 'custom'>, string> = {
  'horn-1': '/sounds/horn-1.mp3',
  'horn-2': '/sounds/horn-2.mp3',
  'horn-3': '/sounds/horn-3.mp3',
};

/** `meldung`: der Grund steht fest (kein eigener Ton, unbekannte Wahl). Ladefehler werfen. `null`: inzwischen abgelöst. */
export type TonQuelle = { url: string } | { meldung: string } | null;

export async function holeTonQuelle(soundId: MatchSoundPreset, tournamentId: string, signal: AbortSignal): Promise<TonQuelle> {
  if (soundId === 'custom') {
    const url = await getCustomSoundUrl(tournamentId);
    if (signal.aborted) {
      if (url) { URL.revokeObjectURL(url); }
      return null;
    }
    return url ? { url } : { meldung: 'Kein eigener Sound hochgeladen' };
  }
  if (!(soundId in PRESET_SOUNDS)) {
    return { meldung: 'Unbekannter Sound' };
  }
  const antwort = await fetch(PRESET_SOUNDS[soundId], { signal });
  if (!antwort.ok) {
    throw new Error(`Ton nicht ladbar (${String(antwort.status)})`);
  }
  const daten = await antwort.blob();
  return signal.aborted ? null : { url: URL.createObjectURL(daten) };
}
