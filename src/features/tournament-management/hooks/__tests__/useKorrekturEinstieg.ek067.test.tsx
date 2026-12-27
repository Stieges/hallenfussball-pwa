/**
 * @EK-067 (Record `2026-10-02_ergebnisse-korrigieren`): solange noch nicht nachgelesen ist, ob beide nicht angetreten sind, zeigt der
 * Korrekturdialog bei 0:0 keine Strafstoßfelder -- Getipptes würde sonst still verworfen. Ein echtes 0:0 bleibt dabei nie hängen:
 * schlägt das Nachlesen fehl oder dauert es länger als die Nachlese-Grenze, erscheinen die Felder.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');

import { initRealDeI18n } from '../../../../test/realDeI18n';
import { NACHLESE_GRENZE_MS } from '../../../../core/utils/serverGrenze';
import type { KorrekturLage } from '../korrekturLage';
import { useKorrekturEinstieg } from '../useKorrekturEinstieg';

await initRealDeI18n();

const ohneKopie: KorrekturLage = { knockout: true, regel: 'shootout', beideNichtAngetreten: false };
const spiel = { number: 11, homeName: 'FC Nord', awayName: 'SG Mitte', scoreHome: 0, scoreAway: 0 };

function Host({ lade }: { lade: () => Promise<KorrekturLage> }) {
  const k = useKorrekturEinstieg({ enterScore: vi.fn(), spielOf: () => spiel, istLeitung: true, korrekturLage: { lies: () => ohneKopie, lade } });
  return <div><button type="button" data-testid="auf" onClick={() => { k.onKorrigieren?.('m1'); }}>auf</button>{k.dialog}</div>;
}

async function oeffne(lade: () => Promise<KorrekturLage>) {
  render(<Host lade={lade} />);
  await act(async () => { fireEvent.click(screen.getByTestId('auf')); await Promise.resolve(); });
}
const felderDa = () => screen.queryByTestId('cockpit-korrektur-penalty') !== null;
const warte = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('@EK-067 0:0, solange die Lage lädt', () => {
  it('@EK-067 beide nicht angetreten: vor und nach dem Laden keine Strafstoßfelder', async () => {
    let fertig: (lage: KorrekturLage) => void = () => undefined;
    await oeffne(() => new Promise((resolve) => { fertig = resolve; }));
    expect(felderDa()).toBe(false);
    await act(async () => { fertig({ ...ohneKopie, beideNichtAngetreten: true }); await Promise.resolve(); });
    await warte(NACHLESE_GRENZE_MS);
    expect(felderDa()).toBe(false);
  });

  it('@EK-018 ein echtes 0:0: die Felder erscheinen, sobald geladen ist', async () => {
    await oeffne(() => Promise.resolve(ohneKopie));
    await warte(0);
    expect(felderDa()).toBe(true);
  });

  it('@EK-018 schlägt das Laden fehl, erscheinen die Felder trotzdem', async () => {
    await oeffne(() => Promise.reject(new Error('kein Netz')));
    await warte(0);
    expect(felderDa()).toBe(true);
  });

  it('@EK-018 dauert das Laden, erscheinen die Felder nach der Nachlese-Grenze; eine späte Antwort gilt trotzdem', async () => {
    let fertig: (lage: KorrekturLage) => void = () => undefined;
    await oeffne(() => new Promise((resolve) => { fertig = resolve; }));
    await warte(NACHLESE_GRENZE_MS - 1);
    expect(felderDa()).toBe(false);
    await warte(1);
    expect(felderDa()).toBe(true);
    await act(async () => { fertig({ ...ohneKopie, wiederOeffnen: () => undefined }); await Promise.resolve(); });
    expect(screen.getByTestId('cockpit-korrektur-reopen')).toBeInTheDocument();
  });
});
