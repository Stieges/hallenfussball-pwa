/**
 * useAngehaltenSeit mit echter Engine: Szenario @AP-020 – die Zeit „angehalten seit …“ wird aus dem Zeitpunkt des Anhaltens gerechnet
 * (Serverzeit), nicht ab dem Neuladen und nicht aus der Gerätezeit. Beispiel: Olli hat die Uhr vor 23 Sekunden angehalten, Tom sieht „0:23“.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useAngehaltenSeit } from '../useAngehaltenSeit';
import { engineWrapper, laufendesEngineSpiel, HARNESS_CTX, HARNESS_MATCH_ID } from '../../__tests__/engineHarnessSupport';
import { T0 } from '../../__tests__/enginePhaseFixture';

const zu = (ms: number): void => { vi.setSystemTime(T0 + ms); };

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); zu(0); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('@AP-020 useAngehaltenSeit', () => {
  it('@AP-020 ein Gerät, das die Pause erst 23 Sekunden nach dem Anhalten zum ersten Mal sieht (Neuladen), zeigt 0:23 und nicht 0:00', async () => {
    const { value, commands } = await laufendesEngineSpiel();
    zu(192_000);
    await commands.pause(HARNESS_MATCH_ID, HARNESS_CTX, 'leitung');
    zu(192_000 + 23_000);
    const { result } = renderHook(() => useAngehaltenSeit(HARNESS_MATCH_ID, true), { wrapper: engineWrapper(value) });
    expect(result.current).toBe(23);
  });

  it('@AP-020 die Zeit rechnet gegen die Serverzeit der Engine, nicht gegen die Gerätezeit (Uhr des Geräts 10 Sekunden nachgehend/vorgehend)', async () => {
    const { value, commands } = await laufendesEngineSpiel();
    zu(192_000);
    await commands.pause(HARNESS_MATCH_ID, HARNESS_CTX, 'leitung');
    // Gerätezeit steht 13 Sekunden später, die Serverzeit 10 Sekunden weiter als die Gerätezeit: seit dem Anhalten sind 23 Sekunden vergangen
    zu(192_000 + 13_000);
    vi.spyOn(value.engine, 'serverNow').mockImplementation(() => Date.now() + 10_000);
    const { result } = renderHook(() => useAngehaltenSeit(HARNESS_MATCH_ID, true), { wrapper: engineWrapper(value) });
    expect(result.current).toBe(23);
  });

  it('@AP-019 Gegenbeispiel: ohne Pause im laufenden Abschnitt (aktiv = false) gibt es keine Zeit', async () => {
    const { value, commands } = await laufendesEngineSpiel();
    zu(192_000);
    await commands.pause(HARNESS_MATCH_ID, HARNESS_CTX, 'leitung');
    const { result } = renderHook(() => useAngehaltenSeit(HARNESS_MATCH_ID, false), { wrapper: engineWrapper(value) });
    expect(result.current).toBeNull();
  });
});
