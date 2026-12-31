/**
 * @DR-056 @W3-030 Ablegen, Wählen und Entfernen, während das Lesen vom Gerät noch läuft (C-TURNIERLOGO-LADEN-UEBERSCHREIBT).
 * „Dann ist sie übernommen wie nach der Wahl über ‚Datei auswählen‘“: auch dann. Die andere hinterlegte Grafik bleibt.
 * Das Lesen wird von Hand angehalten (kein Warten auf Zeit); Aufbereiten (Canvas) ist ersetzt.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Tournament } from '../../../types/tournament';
import type { IStorageAdapter } from '../../../core/storage/IStorageAdapter';
import type { PrepareResult } from '../../../lib/images/prepareTournamentGraphic';
import { initRealDeI18n } from '../../../test/realDeI18n';

vi.unmock('i18next');
vi.unmock('react-i18next');
await initRealDeI18n();

vi.mock('../../../components/LocationForm', () => ({ LocationForm: () => null }));
vi.mock('../../../components/ContactForm', () => ({ ContactForm: () => null }));

/** `hold`: so viele der nächsten Lesezugriffe bleiben stehen; sie liefern den Stand vom Zeitpunkt des Aufrufs. */
const memory = vi.hoisted(() => ({ data: new Map<string, unknown>(), hold: 0, held: [] as Array<() => void> }));
vi.mock('../../../core/storage/StorageFactory', () => ({
  createStorage: (): Promise<IStorageAdapter> => Promise.resolve({
    get: <T,>(key: string) => {
      const value = (memory.data.has(key) ? structuredClone(memory.data.get(key)) : null) as T | null;
      if (memory.hold <= 0) { return Promise.resolve(value); }
      memory.hold -= 1;
      return new Promise<T | null>((resolve) => { memory.held.push(() => resolve(value)); });
    },
    set: <T,>(key: string, value: T) => { memory.data.set(key, structuredClone(value)); return Promise.resolve(); },
    delete: (key: string) => { memory.data.delete(key); return Promise.resolve(); },
    clear: () => { memory.data.clear(); return Promise.resolve(); },
    keys: () => Promise.resolve([...memory.data.keys()]),
  }),
}));

const prepareMock = vi.hoisted(() => vi.fn());
vi.mock('../../../lib/images/prepareTournamentGraphic', () => ({ prepareTournamentGraphic: prepareMock }));

import { Step3_Metadata } from '../Step3_Metadata';
import { tournamentGraphicsStore, type StoredGraphic } from '../../../core/storage/tournamentGraphicsStore';

const TURNIER_ID = 'turnier-spaet';
const dataUrl = (seed: string): string => `data:image/png;base64,${seed}`;
const graphic = (seed: string): StoredGraphic => ({ dataUrl: dataUrl(seed), widthPx: 600, heightPx: 600, originalHeightPx: 600 });
const ok = (seed: string): PrepareResult => ({ ok: true, graphic: graphic(seed), warnLowRes: false });
const datei = (name = 'wappen.svg'): File => new File(['x'], name, { type: 'image/svg+xml' });
const ablegen = (prefix: string, files: File[] = [datei()]): void => {
  fireEvent.drop(screen.getByTestId(`${prefix}-feld`), { dataTransfer: { types: ['Files'], files, dropEffect: 'none' } });
};
const gespeichert = () => tournamentGraphicsStore.load(TURNIER_ID);
const ladenFreigeben = (): Promise<void> => act(async () => { memory.held.splice(0).forEach((release) => release()); await Promise.resolve(); });

function zeige(): void {
  const formData = { id: TURNIER_ID, title: 'Hallencup Nord' } as unknown as Partial<Tournament>;
  render(<Step3_Metadata formData={formData} onUpdate={vi.fn()} />);
}
/** Zeigt Schritt 1, wobei das erste Lesen stehen bleibt, bis `ladenFreigeben` aufgerufen wird. */
async function zeigeMitStehendemLaden(): Promise<void> {
  memory.hold = 1;
  zeige();
  await waitFor(() => expect(memory.held).toHaveLength(1));
}

beforeEach(() => { memory.data.clear(); memory.hold = 0; memory.held = []; prepareMock.mockReset(); });

describe('@DR-056 @W3-030 Änderungen, während das Lesen noch läuft', () => {
  it('abgelegtes Logo ist sofort zu sehen und bleibt, wenn das Lesen danach fertig wird', async () => {
    prepareMock.mockResolvedValue(ok('TElOS1M='));
    await zeigeMitStehendemLaden();

    ablegen('turnierlogo');

    await screen.findByTestId('turnierlogo-vorschau');
    await ladenFreigeben();
    expect(screen.getByTestId('turnierlogo-vorschau')).toHaveAttribute('src', dataUrl('TElOS1M='));
    expect((await gespeichert()).left?.dataUrl).toBe(dataUrl('TElOS1M='));
  });

  it('gewähltes Logo löscht die hinterlegte zweite Grafik nicht', async () => {
    await tournamentGraphicsStore.save(TURNIER_ID, { right: graphic('UkVDSFRT') });
    prepareMock.mockResolvedValue(ok('TElOS1M='));
    await zeigeMitStehendemLaden();

    fireEvent.change(screen.getByTestId('turnierlogo-datei'), { target: { files: [datei()] } });

    await screen.findByTestId('turnierlogo-vorschau');
    await ladenFreigeben();
    expect(await gespeichert()).toMatchObject({ left: { dataUrl: dataUrl('TElOS1M=') }, right: { dataUrl: dataUrl('UkVDSFRT') } });
    expect(screen.getByTestId('zweite-grafik-vorschau')).toHaveAttribute('src', dataUrl('UkVDSFRT'));
    expect(screen.getByTestId('turnierlogo-vorschau')).toBeInTheDocument();
  });

  it('Entfernen, während das Lesen noch läuft: bleibt entfernt, die zweite Grafik bleibt', async () => {
    await tournamentGraphicsStore.save(TURNIER_ID, { right: graphic('UkVDSFRT') });
    prepareMock.mockResolvedValue(ok('TElOS1M='));
    await zeigeMitStehendemLaden();
    ablegen('turnierlogo');
    await screen.findByTestId('turnierlogo-vorschau');

    fireEvent.click(screen.getByTestId('turnierlogo-entfernen'));

    await screen.findByTestId('turnierlogo-hochladen');
    await ladenFreigeben();
    expect(screen.queryByTestId('turnierlogo-vorschau')).toBeNull();
    expect(await gespeichert()).toEqual({ right: graphic('UkVDSFRT') });
  });

  it('zwei Ablagen kurz nacheinander (links, rechts): beide werden hinterlegt', async () => {
    const offen: Array<(result: PrepareResult) => void> = [];
    prepareMock.mockImplementation(() => new Promise<PrepareResult>((resolve) => { offen.push(resolve); }));
    zeige();
    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull());

    ablegen('turnierlogo');
    ablegen('zweite-grafik', [datei('sponsor.svg')]);

    await waitFor(() => expect(offen).toHaveLength(1));
    await act(async () => { offen[0](ok('TElOS1M=')); await Promise.resolve(); });
    await waitFor(() => expect(offen).toHaveLength(2));
    // die zweite läuft noch: die Tasten bleiben gesperrt
    expect(screen.getByTestId('turnierlogo-aendern')).toHaveAttribute('aria-disabled', 'true');
    await act(async () => { offen[1](ok('UkVDSFRT')); await Promise.resolve(); });

    await screen.findByTestId('zweite-grafik-vorschau');
    expect(screen.getByTestId('turnierlogo-vorschau')).toHaveAttribute('src', dataUrl('TElOS1M='));
    expect(await gespeichert()).toMatchObject({ left: { dataUrl: dataUrl('TElOS1M=') }, right: { dataUrl: dataUrl('UkVDSFRT') } });
  });

  it('Gegenbeispiel: ohne Änderung erscheint nach dem Lesen der hinterlegte Stand, bis dahin sind die Tasten gesperrt', async () => {
    await tournamentGraphicsStore.save(TURNIER_ID, { left: graphic('TElOS1M=') });
    await zeigeMitStehendemLaden();
    expect(screen.queryByTestId('turnierlogo-vorschau')).toBeNull();
    expect(screen.getByTestId('turnierlogo-hochladen')).toHaveAttribute('aria-disabled', 'true');

    await ladenFreigeben();

    expect(await screen.findByTestId('turnierlogo-vorschau')).toHaveAttribute('src', dataUrl('TElOS1M='));
  });
});
