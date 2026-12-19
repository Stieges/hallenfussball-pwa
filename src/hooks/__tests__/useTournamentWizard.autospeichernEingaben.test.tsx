/**
 * @W1-045 Eine Eingabe während des automatischen Speicherns geht nicht verloren.
 * Gegeben die App speichert den Entwurf gerade automatisch, wenn Olli noch währenddessen etwas ändert,
 * dann steht nach dem Speichern sein Stand auf dem Bildschirm, der nächste Lauf sichert ihn, und bei einem
 * fehlgeschlagenen Speichern bleibt der Stand stehen und der nächste Lauf versucht es erneut.
 * Gegenbeispiel: ohne Eingabe während des Speicherns übernimmt das Formular weiter, was das Speichern liefert.
 */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tournament } from '../../types/tournament';

interface Wartend {
  tournament: Tournament;
  fertig: () => void;
  scheitern: (fehler: Error) => void;
}

const gestartet: Wartend[] = [];
let sofortScheitern: Error | null = null;
const save = vi.fn((tournament: Tournament): Promise<void> => {
  if (sofortScheitern) { return Promise.reject(sofortScheitern); }
  return new Promise<void>((resolve, reject) => {
    gestartet.push({ tournament, fertig: resolve, scheitern: reject });
  });
});

vi.mock('../useRepository', () => ({
  useRepository: () => ({
    save: (t: Tournament) => save(t),
    get: () => Promise.resolve(null),
  }),
}));

import { useTournamentWizard } from '../useTournamentWizard';

const keineRueckfrage = () => Promise.resolve(false);

function neuerAssistent() {
  const rendered = renderHook(() => useTournamentWizard(undefined, keineRueckfrage));
  act(() => {
    rendered.result.current.addTeam();
  });
  return rendered;
}

/** Startet ein Speichern und lässt es offen, bis der Test es beendet. */
function speichernStarten(result: { current: ReturnType<typeof useTournamentWizard> }): Promise<Tournament> {
  let versprechen: Promise<Tournament> = Promise.resolve({} as Tournament);
  act(() => {
    versprechen = result.current.saveDraft();
  });
  return versprechen;
}

async function speichernBeenden(index: number, versprechen: Promise<Tournament>) {
  await act(async () => {
    gestartet[index].fertig();
    await versprechen;
  });
}

describe('@W1-045 Eingabe während des automatischen Speicherns', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    gestartet.length = 0;
    sofortScheitern = null;
  });

  it('@W1-045 Beispiel 1: Name „SV Süd“ im ersten Team während des Speicherns steht danach vollständig da', async () => {
    const { result } = neuerAssistent();
    const teamId = result.current.formData.teams?.[0].id ?? '';
    const speichern = speichernStarten(result);

    act(() => { result.current.updateTeam(teamId, { name: 'SV Süd' }); });
    await speichernBeenden(0, speichern);

    expect(result.current.formData.teams?.[0].name).toBe('SV Süd');
  });

  it('@W1-045 Beispiel 2: Anzahl der Felder von 1 auf 2 während des Speicherns bleibt 2', async () => {
    const { result } = neuerAssistent();
    act(() => { result.current.updateForm('numberOfFields', 1); });
    const speichern = speichernStarten(result);

    act(() => { result.current.updateForm('numberOfFields', 2); });
    await speichernBeenden(0, speichern);

    expect(result.current.formData.numberOfFields).toBe(2);
  });

  it('@W1-045 Beispiel 3: mit „Weiter“ während des Speicherns in Schritt 2 bleibt Schritt 2, frühere Eingaben stehen noch da', async () => {
    const { result } = neuerAssistent();
    act(() => { result.current.updateForm('title', 'Nikolaus-Turnier'); });
    const speichern = speichernStarten(result);

    act(() => { result.current.updateForm('numberOfFields', 2); });
    act(() => { result.current.handleStepChange(2); });
    await speichernBeenden(0, speichern);

    expect(result.current.step).toBe(2);
    expect(result.current.formData.title).toBe('Nikolaus-Turnier');
    expect(result.current.formData.numberOfFields).toBe(2);
  });

  it('@W1-045 nächster Lauf sichert den Stand der Eingabe, die während des ersten Speicherns gemacht wurde', async () => {
    const { result } = neuerAssistent();
    const teamId = result.current.formData.teams?.[0].id ?? '';
    const erstes = speichernStarten(result);
    act(() => { result.current.updateTeam(teamId, { name: 'SV Süd' }); });
    await speichernBeenden(0, erstes);

    const zweites = speichernStarten(result);
    await speichernBeenden(1, zweites);

    expect(gestartet[1].tournament.teams[0].name).toBe('SV Süd');
    expect(result.current.formData.teams?.[0].name).toBe('SV Süd');
  });

  it('@W1-045 Fehlfall: schlägt das Speichern fehl, bleibt die Eingabe stehen und der nächste Lauf speichert sie erneut', async () => {
    const { result } = neuerAssistent();
    const teamId = result.current.formData.teams?.[0].id ?? '';
    const erstes = speichernStarten(result);
    const abgelehnt = expect(erstes).rejects.toThrow('offline');
    act(() => { result.current.updateTeam(teamId, { name: 'SV Süd' }); });
    await act(async () => {
      gestartet[0].scheitern(new Error('offline'));
      await abgelehnt;
    });

    expect(result.current.formData.teams?.[0].name).toBe('SV Süd');
    expect(JSON.stringify(result.current.formData)).not.toBe(result.current.lastSavedDataRef.current);

    const zweites = speichernStarten(result);
    await speichernBeenden(1, zweites);
    expect(gestartet[1].tournament.teams[0].name).toBe('SV Süd');
  });

  it('@W1-045 Gegenbeispiel: ohne Eingabe während des Speicherns übernimmt das Formular die Antwort (Kennung, Stand vom Speichern)', async () => {
    const { result } = neuerAssistent();
    const idVorher = result.current.formData.id;
    const speichern = speichernStarten(result);
    let gespeichert: Tournament | undefined;
    await act(async () => {
      gestartet[0].fertig();
      gespeichert = await speichern;
    });

    expect(gespeichert?.updatedAt).toBeDefined();
    expect(result.current.formData).toEqual(gespeichert);
    expect(result.current.formData.id).toBe(idVorher);
    expect(result.current.lastSavedDataRef.current).toBe(JSON.stringify(gespeichert));
  });

  it('@W1-045 Gegenbeispiel: Eingabe während des Speicherns, aber vom Speichern kommt ein neuer Stand (updatedAt) – der wird übernommen', async () => {
    const { result } = neuerAssistent();
    const speichern = speichernStarten(result);
    act(() => { result.current.updateForm('numberOfFields', 2); });
    let gespeichert: Tournament | undefined;
    await act(async () => {
      gestartet[0].fertig();
      gespeichert = await speichern;
    });

    expect(result.current.formData.updatedAt).toBe(gespeichert?.updatedAt);
    expect(result.current.formData.numberOfFields).toBe(2);
  });
});
