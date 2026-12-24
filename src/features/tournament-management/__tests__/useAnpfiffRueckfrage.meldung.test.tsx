/**
 * Meldung nach „Spiel 9 abpfeifen“ (@SL-290), wenn dieses Gerät Spiel 9 nur aus der Turnierkopie kennt: dann gibt es keinen Stand,
 * und die Meldung endet ohne Komma.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import type { ScheduledMatch } from '../../../core/generators';
import type { Match } from '../../../types/tournament';
import { DOPPELTIPP_SPERRE_MS } from '../../../components/live-cockpit/model/doppeltippSperre';
import i18n from 'i18next';
import enCockpit from '../../../i18n/locales/en/cockpit.json';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { useAnpfiffRueckfrage } from '../hooks/useAnpfiffRueckfrage';

vi.unmock('i18next');
vi.unmock('react-i18next');

const toast = vi.hoisted(() => ({ showInfo: vi.fn() }));
vi.mock('../../../components/ui/Toast', () => ({ useToast: () => toast }));
vi.mock('../../match-engine/useMatchEngineContext', () => ({ useMatchEngineContextOptional: () => null }));

const spiele = [9, 11].map((nr) => ({ id: `s${nr}`, matchNumber: nr, field: 1, slot: nr })) as unknown as ScheduledMatch[];
const kopie = [{ id: 's9', field: 1, matchNumber: 9, matchStatus: 'running' }] as unknown as Match[];

async function meldungNachAbpfeifen(): Promise<void> {
  let jetzt = 1_000_000;
  vi.spyOn(Date, 'now').mockImplementation(() => jetzt);
  const hook = renderHook(() => useAnpfiffRueckfrage({
    allMatches: spiele, liveMatches: new Map(), turnierSpiele: kopie, kannSteuern: true,
    abpfeifen: () => Promise.resolve({ art: 'beendet', pfiffId: null, rueckwirkend: true }), halteSpiel: vi.fn(), oeffneSpiel: vi.fn(),
  }));
  act(() => { hook.result.current.vorAnpfiff('s11', vi.fn(), vi.fn()); });
  const dialog = render(<>{hook.result.current.dialog}</>);
  jetzt += DOPPELTIPP_SPERRE_MS + 1;
  await act(async () => { fireEvent.click(screen.getByTestId('anpfiff-rueckfrage-abpfeifen')); await Promise.resolve(); });
  dialog.unmount();
}

describe('@SL-290 Meldung ohne Stand', () => {
  afterEach(() => { vi.restoreAllMocks(); toast.showInfo.mockClear(); });

  it('@SL-290 deutsch: „Spiel 9 beendet“', async () => {
    await initRealDeI18n();
    await i18n.changeLanguage('de');
    await meldungNachAbpfeifen();
    expect(toast.showInfo).toHaveBeenCalledWith('Spiel 9 beendet');
  });

  it('@SL-290 englisch: „Match 9 ended“', async () => {
    await initRealDeI18n();
    i18n.addResourceBundle('en', 'cockpit', enCockpit);
    await i18n.changeLanguage('en');
    await meldungNachAbpfeifen();
    expect(toast.showInfo).toHaveBeenCalledWith('Match 9 ended');
  });
});
