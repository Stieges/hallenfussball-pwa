/** @EK-011 Verlauf: ein durch Korrektur entfallenes Tor steht durchgestrichen mit „entfallen durch Korrektur“, nicht als „zurückgenommen“ (hf-9ld9). */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');

import { initRealDeI18n } from '../../../test/realDeI18n';
import type { RuntimeMatchEvent } from '../../../types/tournament';
import { ProtocolRow } from '../components/ProtocolRow';

await initRealDeI18n();

const tor = { id: 'g7', matchId: 'm', type: 'GOAL', timestampSeconds: 60, payload: { teamId: 'a', playerNumber: 7 }, scoreAfter: { home: 1, away: 0 } } as RuntimeMatchEvent;
const zeile = (event: RuntimeMatchEvent, retracted: boolean) => render(<ProtocolRow entry={{ event, retracted }} description="Tor FC Nord #7" variant="sheet" />);

describe('@EK-011 Verlauf nach der Korrektur', () => {
  it('entfallen: eigene Markierung, als entfallen vorgelesen', () => {
    zeile({ ...tor, removedByCorrection: true }, true);
    expect(screen.getByTestId('event-row-removed')).toBeInTheDocument();
    expect(screen.getByTestId('event-removed-mark')).toHaveTextContent('entfallen durch Korrektur');
    expect(screen.queryByTestId('event-retracted-mark')).toBeNull();
  });

  it('Gegenbeispiel zurückgenommen: die Rücknahme-Markierung, nichts von „entfallen“', () => {
    zeile(tor, true);
    expect(screen.getByTestId('event-retracted-mark')).toBeInTheDocument();
    expect(screen.queryByTestId('event-removed-mark')).toBeNull();
  });

  it('Gegenbeispiel gültiges Tor: keine Markierung', () => {
    zeile(tor, false);
    expect(screen.queryByTestId('event-removed-mark')).toBeNull();
    expect(screen.queryByTestId('event-retracted-mark')).toBeNull();
  });
});

describe('@EK-011 Ausrichtung der entfallenen Zeile', () => {
  const seitenleiste = (removed: boolean) => render(
    <ProtocolRow entry={{ event: removed ? { ...tor, removedByCorrection: true } : tor, retracted: removed }} description="Tor FC Nord #7" variant="sidebar" onEventEdit={vi.fn()} />,
  );

  it('die Markierung steht ohne Einzug auf eigener Zeile (Kante wie der Text darüber)', () => {
    seitenleiste(true);
    expect(screen.getByTestId('event-removed-mark')).toHaveStyle({ width: '100%', marginLeft: '0px' });
  });

  it('die Minute bleibt in ihrer Spalte: an der Stelle des Stifts steht ein gleich breiter Platzhalter', () => {
    seitenleiste(true);
    expect(screen.getByTestId('event-edit-placeholder')).toHaveStyle({ minWidth: '44px' });
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('Gegenbeispiel gültiges Tor: Stift statt Platzhalter', () => {
    seitenleiste(false);
    expect(screen.getByRole('button')).toBeInTheDocument();
    expect(screen.queryByTestId('event-edit-placeholder')).toBeNull();
  });
});
