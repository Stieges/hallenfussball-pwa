/**
 * [App] @SL-267 Z. 1 (Review PR #666 H2): Olli darf Tom nicht über die Übernahme das Steuer eines Spiels abnehmen, das Tom eben fortgesetzt hat.
 * Ollis Gerät zeigt Spiel 11 noch als beendet (Realtime-Meldung noch nicht da). Tom (Handy) steuert Feld 1 und hat Spiel 11 fortgesetzt; es läuft.
 * Bevor Ollis Gerät übernimmt, liest es den Stand vom Server (`engine.catchUp`): läuft das Spiel schon wieder, übernimmt es nicht, der Dialog sagt „schon
 * fortgesetzt“, Toms Gerät steuert weiter und nichts ändert sich. Gegenprobe: ist das Spiel noch beendet, übernimmt Olli wie bisher (@FU-027).
 * Echte Texte (DE), echter Dialog, Server als kleines Abbild des Vertrags (`take_field_control`, wie `useCockpitFieldControl.test.tsx`).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.unmock('i18next');
vi.unmock('react-i18next');

vi.mock('../../../../core/device/deviceId', () => ({ getDeviceId: () => 'olli-laptop' }));

const server = vi.hoisted(() => ({ halter: 'tom-handy', epoch: 1, rpc: vi.fn() }));
vi.mock('../../../../lib/supabase', () => ({ isSupabaseConfigured: true, supabase: { rpc: server.rpc } }));

import { initRealDeI18n } from '../../../../test/realDeI18n';
import { MatchEngineContext, type MatchEngineContextValue } from '../../../match-engine/matchEngineContextInstance';
import type { LiveMatch } from '../../../../components/live-cockpit/types';
import { useCockpitFieldControl } from '../useCockpitFieldControl';

await initRealDeI18n();

const feldInfo = () => ({
  field: 1, epoch: server.epoch, holderName: server.halter.startsWith('tom') ? 'Tom' : 'Olli', holderRole: 'helper', holderDeviceLabel: 'phone',
  isMine: server.halter === 'olli-laptop', claimedAt: 1_790_000_000_000,
});

/** Der Stand, den `engine.catchUp` aus dem Server nachlädt: `running` = Tom hat inzwischen fortgesetzt. */
const stand = { status: 'finished' as 'finished' | 'running' | 'scheduled' | 'skipped', nachgeladen: 0 };
const engine = {
  accountId: 'konto',
  sender: { subscribe: () => () => undefined, kick: () => Promise.resolve() },
  engine: {
    catchUp: vi.fn(() => { stand.nachgeladen += 1; return Promise.resolve(); }),
    view: () => ({ result: { state: { status: stand.status } } }),
  },
} as unknown as MatchEngineContextValue;

const spiel11 = { id: 'spiel-11', number: 11, status: 'FINISHED' } as LiveMatch;

function OllisCockpit() {
  const steuer = useCockpitFieldControl({ tournamentId: 'live-cup', feld: 1, feldName: 'Feld 1', canPlay: true, istLeitung: true, feldLaeuft: false, currentMatch: spiel11 });
  return (
    <section>
      <span data-testid="kann">{String(steuer.kannSteuern)}</span>
      <button type="button" data-testid="uebernehmen" onClick={steuer.steuerung?.onUebernehmen}>Spielleitung übernehmen</button>
      {steuer.dialog}
    </section>
  );
}

const uebernahmen = () => server.rpc.mock.calls.filter(([fn]) => fn === 'take_field_control');

beforeEach(() => {
  server.halter = 'tom-handy';
  server.epoch = 1;
  stand.status = 'finished';
  stand.nachgeladen = 0;
  server.rpc.mockReset();
  server.rpc.mockImplementation((fn: string) => Promise.resolve({
    data: fn === 'field_control_state'
      ? [feldInfo()]
      : (() => { const vorher = feldInfo(); server.halter = 'olli-laptop'; server.epoch += 1; return { status: 'taken', control: feldInfo(), previous: vorher, serverTime: 1 }; })(),
    error: null,
  }));
  vi.mocked(engine.engine.catchUp).mockClear();
});

describe('[App] @SL-267 Z. 1 Ollis Gerät nimmt Tom das laufende Spiel nicht ab', () => {
  it('[App] @SL-267 Z. 1 Tom hat Spiel 11 fortgesetzt, Ollis Gerät zeigt es noch beendet: Olli tippt „Spielleitung übernehmen“ → „schon fortgesetzt“, keine Übernahme, Toms Gerät steuert weiter', async () => {
    stand.status = 'running';
    render(<MatchEngineContext.Provider value={engine}><OllisCockpit /></MatchEngineContext.Provider>);
    await userEvent.click(await screen.findByTestId('uebernehmen'));
    await userEvent.click(await screen.findByTestId('takeover-confirm'));

    expect(await screen.findByTestId('takeover-fehler')).toHaveTextContent('Spiel 11 ist schon fortgesetzt und läuft wieder. Die Spielleitung wird nicht übernommen.');
    expect(stand.nachgeladen).toBe(1); // der Stand wurde vor dem Übernehmen vom Server gelesen
    expect(uebernahmen()).toHaveLength(0);
    expect(server.halter).toBe('tom-handy');
    expect(screen.getByTestId('kann')).toHaveTextContent('false');
    expect(screen.getByTestId('takeover-confirm')).toBeDisabled(); // ein zweiter Tipp ändert nichts
  });

  it('Gegenprobe @FU-027: ist Spiel 11 nach dem Nachladen noch beendet, übernimmt Olli wie bisher', async () => {
    render(<MatchEngineContext.Provider value={engine}><OllisCockpit /></MatchEngineContext.Provider>);
    await userEvent.click(await screen.findByTestId('uebernehmen'));
    await userEvent.click(await screen.findByTestId('takeover-confirm'));
    await waitFor(() => expect(uebernahmen()).toHaveLength(1));
    expect(stand.nachgeladen).toBe(1);
    expect(screen.queryByTestId('takeover-fehler')).toBeNull();
    await waitFor(() => expect(screen.getByTestId('kann')).toHaveTextContent('true'));
  });

  it.each([
    ['scheduled', 'die Wertung von Spiel 11 ist zurückgenommen, das Spiel steht wieder auf „angesetzt“'],
    ['skipped', 'Spiel 11 ist ausgefallen'],
  ] as const)('Gegenprobe (N1 „läuft“ statt „nicht beendet“): %s – %s → kein „schon fortgesetzt“, Olli übernimmt', async (status, _grund) => {
    stand.status = status;
    render(<MatchEngineContext.Provider value={engine}><OllisCockpit /></MatchEngineContext.Provider>);
    await userEvent.click(await screen.findByTestId('uebernehmen'));
    await userEvent.click(await screen.findByTestId('takeover-confirm'));
    await waitFor(() => expect(uebernahmen()).toHaveLength(1));
    expect(screen.queryByTestId('takeover-fehler')).toBeNull();
  });
});
