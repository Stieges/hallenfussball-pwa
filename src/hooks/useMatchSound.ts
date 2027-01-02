/**
 * useMatchSound Hook
 *
 * Manages sound playback for match events (timer end, goals, etc.).
 * Handles preloading, volume control, and browser autoplay restrictions.
 *
 * @see docs/concepts/MATCH-COCKPIT-PRO-KONZEPT.md Section 3.3
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import type { MatchSoundPreset } from '../types/tournament';
import { holeTonQuelle } from './matchSoundQuelle';

/**
 * Return type for useMatchSound
 */
export interface UseMatchSoundReturn {
  /** Play the selected sound */
  play: () => Promise<void>;
  /** Stop any currently playing sound */
  stop: () => void;
  /** Test play the sound (respects volume) */
  testPlay: () => Promise<void>;
  /** Whether the sound is currently playing */
  isPlaying: boolean;
  /** Whether sound is currently loading */
  isLoading: boolean;
  /** Whether sound is ready to play (loaded) */
  isReady: boolean;
  /** Whether audio has been activated by user interaction */
  isActivated: boolean;
  /** Activate audio context (must be called from user interaction) */
  activate: () => Promise<void>;
  /** Error message if sound failed to load/play */
  error: string | null;
}

/**
 * Hook for managing match end sounds
 *
 * @param soundId - Sound preset ID or 'custom'
 * @param volume - Volume level (0-100)
 * @param enabled - Whether sound is enabled
 * @param tournamentId - Tournament ID (for custom sound lookup)
 */
export function useMatchSound(
  soundId: MatchSoundPreset | null,
  volume: number,
  enabled: boolean,
  tournamentId: string
): UseMatchSoundReturn {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [isActivated, setIsActivated] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const volumeRef = useRef(volume);
  /** Läuft gerade ein Laden, wartet „Anhören“ darauf. */
  const ladenRef = useRef<Promise<void> | null>(null);

  const releaseUrl = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  // Load sound when soundId or tournamentId changes
  useEffect(() => {
    if (!enabled || !soundId) {
      setIsReady(false);
      setIsLoading(false);
      return;
    }

    const abbruch = new AbortController();

    async function loadSound(id: MatchSoundPreset) {
      setIsLoading(true);
      setIsReady(false);
      setError(null);

      // Create or update audio element; die vorige Hupe darf nicht mehr erklingen
      const audio = (audioRef.current ??= new Audio());
      if (audio.getAttribute('src')) {
        audio.pause();
        audio.removeAttribute('src');
      }
      releaseUrl();

      try {
        const quelle = await holeTonQuelle(id, tournamentId, abbruch.signal);
        if (!quelle || abbruch.signal.aborted) {
          return;
        }
        if ('meldung' in quelle) {
          setError(quelle.meldung);
          setIsLoading(false);
          return;
        }
        objectUrlRef.current = quelle.url;

        audio.src = quelle.url;
        audio.volume = volumeRef.current / 100;
        audio.preload = 'auto';

        // Wait for audio to be loadable
        await new Promise<void>((resolve, reject) => {
          const onCanPlay = () => {
            audio.removeEventListener('canplaythrough', onCanPlay);
            audio.removeEventListener('error', onError);
            resolve();
          };

          const onError = () => {
            audio.removeEventListener('canplaythrough', onCanPlay);
            audio.removeEventListener('error', onError);
            reject(new Error('Failed to load audio'));
          };

          audio.addEventListener('canplaythrough', onCanPlay);
          audio.addEventListener('error', onError);

          // Trigger load
          audio.load();
        });

        if (!abbruch.signal.aborted) {
          setIsReady(true);
          setIsLoading(false);
        }
      } catch (err) {
        if (!abbruch.signal.aborted) {
          console.error('[useMatchSound] Failed to load sound:', err);
          setError('Sound konnte nicht geladen werden');
          setIsLoading(false);
        }
      }
    }

    const laden = loadSound(soundId).finally(() => {
      if (ladenRef.current === laden) {
        ladenRef.current = null;
      }
    });
    ladenRef.current = laden;

    return () => {
      abbruch.abort();
    };
  }, [soundId, tournamentId, enabled, releaseUrl]);

  // Update volume when it changes
  useEffect(() => {
    volumeRef.current = volume;
    if (audioRef.current) {
      audioRef.current.volume = volume / 100;
    }
  }, [volume]);

  // Cleanup audio element and object URL on unmount
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute('src');
      }
      releaseUrl();
    };
  }, [releaseUrl]);

  // Activate audio context (must be called from user gesture)
  const activate = useCallback(async () => {
    try {
      // Create a silent audio element and play it to unlock audio
      const silentAudio = new Audio();
      silentAudio.src = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQQAAAAAAA==';
      silentAudio.volume = 0;
      await silentAudio.play();
      silentAudio.pause();
      setIsActivated(true);
      setError(null);
    } catch (err) {
      console.warn('[useMatchSound] Audio activation failed:', err);
      // Don't set isActivated - activation genuinely failed
      // Some browsers may still work without activation, but we report the issue
      setError('Audio-Aktivierung fehlgeschlagen. Bitte erneut versuchen.');
    }
  }, []);

  // Set up ended event handler once
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }

    const handleEnded = () => {
      setIsPlaying(false);
    };

    audio.addEventListener('ended', handleEnded);

    return () => {
      audio.removeEventListener('ended', handleEnded);
    };
  }, [isReady]); // Re-attach when audio element changes

  // Play the sound
  const play = useCallback(async () => {
    if (!enabled || !isReady || !audioRef.current) {
      return;
    }

    try {
      // Reset to start if already playing
      audioRef.current.currentTime = 0;
      setIsPlaying(true);

      await audioRef.current.play();
    } catch (err) {
      console.error('[useMatchSound] Failed to play sound:', err);
      setIsPlaying(false);
      setError('Sound konnte nicht abgespielt werden');
    }
  }, [enabled, isReady]);

  // Stop playback
  const stop = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      setIsPlaying(false);
    }
  }, []);

  // Test play (same as play but always tries)
  const testPlay = useCallback(async () => {
    // Nur während des Ladens warten: sonst bleibt `play()` direkt in der Nutzergeste (iOS)
    if (ladenRef.current) {
      await ladenRef.current;
    }
    if (!audioRef.current?.getAttribute('src')) {
      setError((bisher) => bisher ?? 'Kein Audio geladen');
      return;
    }

    try {
      audioRef.current.currentTime = 0;
      setIsPlaying(true);
      setError(null);
      await audioRef.current.play();
      // Event listener is already set up in useEffect above
    } catch (err) {
      console.error('[useMatchSound] Test play failed:', err);
      setIsPlaying(false);
      setError('Sound konnte nicht abgespielt werden');
    }
  }, []);

  return {
    play,
    stop,
    testPlay,
    isPlaying,
    isLoading,
    isReady,
    isActivated,
    activate,
    error,
  };
}

/**
 * Hook for managing multiple sounds across tabs via BroadcastChannel
 */
export function useMatchSoundSync(tournamentId: string): {
  broadcastPlay: (soundId: MatchSoundPreset, volume: number) => void;
} {
  const channelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    channelRef.current = new BroadcastChannel(`match-sound-${tournamentId}`);

    return () => {
      channelRef.current?.close();
    };
  }, [tournamentId]);

  const broadcastPlay = useCallback((soundId: MatchSoundPreset, volume: number) => {
    channelRef.current?.postMessage({
      type: 'PLAY_SOUND',
      soundId,
      volume,
    });
  }, []);

  return { broadcastPlay };
}
