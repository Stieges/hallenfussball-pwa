/**
 * @W3-030 Speichern und Entfernen, während das Lesen noch läuft: der spät gelesene Stand ersetzt die Anzeige nicht.
 */
import { describe, expect, it } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useTournamentGraphics } from '../useTournamentGraphics';
import type { StoredGraphic, TournamentGraphics, TournamentGraphicsStore } from '../../core/storage/tournamentGraphicsStore';

const graphic = (seed: string): StoredGraphic => ({ dataUrl: `data:image/png;base64,${seed}`, widthPx: 600, heightPx: 600, originalHeightPx: 600 });
const ALT: TournamentGraphics = { left: graphic('QUxU') };
const NEU: TournamentGraphics = { left: graphic('TkVV') };

/** Das erste Lesen bleibt stehen und liefert später `ALT`; alles Weitere antwortet sofort. */
function lateStore(fail = false): { store: TournamentGraphicsStore; release: () => Promise<void> } {
  let pending: (() => void) | undefined;
  let first = true;
  const store: TournamentGraphicsStore = {
    load: () => {
      if (!first) { return Promise.resolve(ALT); }
      first = false;
      return new Promise((resolve, reject) => { pending = () => (fail ? reject(new Error('Lesefehler')) : resolve(ALT)); });
    },
    save: () => Promise.resolve(),
    remove: () => Promise.resolve(),
    copy: () => Promise.resolve(),
  };
  return { store, release: () => act(async () => { pending?.(); await Promise.resolve(); }) };
}

describe('useTournamentGraphics – spätes Lesen', () => {
  it('speichern, dann wird das Lesen fertig: die neue Grafik bleibt', async () => {
    const { store, release } = lateStore();
    const { result } = renderHook(() => useTournamentGraphics('t1', store));

    await act(async () => { await result.current.save(NEU); });
    await release();

    expect(result.current.graphics).toEqual(NEU);
    expect(result.current.loading).toBe(false);
  });

  it('entfernen, dann wird das Lesen fertig: es bleibt leer', async () => {
    const { store, release } = lateStore();
    const { result } = renderHook(() => useTournamentGraphics('t1', store));

    await act(async () => { await result.current.remove(); });
    await release();

    expect(result.current.graphics).toEqual({});
  });

  it('speichern, dann scheitert das alte Lesen: die neue Grafik bleibt, ohne Ladefehler', async () => {
    const { store, release } = lateStore(true);
    const { result } = renderHook(() => useTournamentGraphics('t1', store));

    await act(async () => { await result.current.save(NEU); });
    await release();

    expect(result.current.graphics).toEqual(NEU);
    expect(result.current.error).toBeNull();
  });

  it('Gegenbeispiel: ein gescheitertes Speichern verwirft das laufende Lesen nicht', async () => {
    const { store, release } = lateStore();
    store.save = () => Promise.reject(new Error('Speicher voll'));
    const { result } = renderHook(() => useTournamentGraphics('t1', store));

    await act(async () => { await result.current.save(NEU); });
    await release();

    await waitFor(() => expect(result.current.graphics).toEqual(ALT));
  });
});
