/**
 * LiveCockpit, @SL-264: das hängende ältere Spiel steht als eigene Zeile mit Warnzeichen über der Spielkarte, ohne Tippen, und sperrt nichts
 * (echte deutsche Texte). Ebene `[Cockpit]`; die Auswahl des gezeigten Spiels (@SL-276) prüfen `haengend.test.ts` und `ManagementTab.haengend.test.tsx`.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { LiveCockpit } from '../LiveCockpit';
import { makeLiveMatch, makeProps } from './cockpitFixtures';

vi.unmock('i18next');
vi.unmock('react-i18next');
await initRealDeI18n();

vi.mock('../../../hooks/useMatchSound', () => ({
  useMatchSound: () => ({ play: vi.fn(), stop: vi.fn(), testPlay: vi.fn(), activate: vi.fn(), isPlaying: false, isLoading: false, isReady: true, isActivated: true, error: null }),
}));
vi.mock('../../../hooks/useSyncStatus', () => ({
  useSyncStatus: () => ({
    status: 'synced', isSyncing: false, pendingChanges: 0, failedChanges: 0, failedMutations: [],
    syncTournament: vi.fn(), retryFailedMutation: vi.fn(), discardFailedMutation: vi.fn(), isCloudSyncAvailable: false,
  }),
}));
vi.mock('../../../hooks/useActorRole', () => ({ useActorRole: () => 'helper' }));

const spiel11 = makeLiveMatch({
  id: 'm11', number: 11, status: 'RUNNING', homeScore: 1, awayScore: 0,
  homeTeam: { id: 'tsv-west', name: 'TSV West' }, awayTeam: { id: 'sg-mitte', name: 'SG Mitte' },
});

describe('@SL-264 LiveCockpit: Zeile für das hängende Spiel [Cockpit]', () => {
  it('[Cockpit] @SL-264 Zeile 1: Spiel 11 läuft, Spiel 9 hängt: über der Karte steht „Spiel 9 ist noch offen – beenden oder prüfen“ mit Warnzeichen, ohne Tippen, und Spiel 11 läuft ungestört weiter (Tor-Taste bedienbar)', () => {
    render(<LiveCockpit {...makeProps(spiel11, { haengendeSpiele: [{ id: 'm09', nummer: 9 }] })} />);
    const zeile = screen.getByTestId('match-hanging-row');
    expect(zeile).toHaveTextContent('Spiel 9 ist noch offen – beenden oder prüfen');
    expect(zeile.querySelector('svg')).not.toBeNull(); // Warnzeichen: Farbe allein trägt keine Bedeutung
    expect(zeile.compareDocumentPosition(screen.getByTestId('scoreboard')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy(); // über der Karte
    expect(screen.getByTestId('goal-button-home')).toBeEnabled(); // sperrt nichts
  });

  it('[Cockpit] @SL-264 Zeile 3 und 5: ohne hängendes Spiel steht keine solche Zeile da', () => {
    render(<LiveCockpit {...makeProps(spiel11, { haengendeSpiele: [] })} />);
    expect(screen.queryByTestId('match-hanging-row')).toBeNull();
  });

  it('[Cockpit] @SL-264 „Prüfen“ (Frage 6) öffnet Spiel 9 zur Ansicht; die Taste ist mindestens 44 px hoch', async () => {
    const onPruefe = vi.fn();
    render(<LiveCockpit {...makeProps(spiel11, { haengendeSpiele: [{ id: 'm09', nummer: 9 }], onPruefeHaengendes: onPruefe })} />);
    const taste = screen.getByTestId('match-hanging-check-m09');
    expect(taste).toHaveStyle({ minHeight: '44px' });
    expect(taste).toHaveAccessibleName('Spiel 9 prüfen'); // zwei hängende Spiele: die Tasten unterscheiden sich für Bildschirmleser
    await userEvent.setup().click(taste);
    expect(onPruefe).toHaveBeenCalledWith('m09');
  });

  it('[Cockpit] @SL-277 Zeile 1 und 2: nach „Prüfen“ steht über Spiel 9 „Spiel 11 läuft – zurück“ mit der Taste „Zu Spiel 11“ (mindestens 44 px); sie ruft den Rückweg', async () => {
    const onZurueck = vi.fn();
    const spiel9 = makeLiveMatch({ id: 'm09', number: 9, status: 'RUNNING', homeTeam: { id: 'a', name: 'FC A' }, awayTeam: { id: 'b', name: 'FC B' } });
    render(<LiveCockpit {...makeProps(spiel9, { rueckwegZumLaufenden: { nummer: 11, onZurueck } })} />);
    const zeile = screen.getByTestId('match-hanging-back-row');
    expect(zeile).toHaveTextContent('Spiel 11 läuft – zurück');
    expect(zeile.querySelector('svg')).not.toBeNull();
    expect(zeile.compareDocumentPosition(screen.getByTestId('scoreboard')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const taste = screen.getByTestId('match-hanging-back');
    expect(taste).toHaveTextContent('Zu Spiel 11');
    expect(taste).toHaveStyle({ minHeight: '44px' });
    await userEvent.setup().click(taste);
    expect(onZurueck).toHaveBeenCalledTimes(1);
  });

  it('[Cockpit] @SL-277 Zeile 3: ohne Rückweg (Spiel 9 beendet) steht keine Rückweg-Zeile da', () => {
    render(<LiveCockpit {...makeProps(spiel11)} />);
    expect(screen.queryByTestId('match-hanging-back-row')).toBeNull();
  });
});
