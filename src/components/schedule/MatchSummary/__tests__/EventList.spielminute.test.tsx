/**
 * Zuschauer-Seite nach dem Abpfiff (PR-01, @AE-023, @AE-021): dieselbe Spielminute wie im Cockpit, aus der genauen Zeit des Ereignisses.
 * Hier sind die Spielregeln des Spiels nicht bekannt (Befund im PR-Text): nur „angefangene Minute“, der Grenzfall genau 10:00 am
 * Abschnittsende ist ohne Regeln nicht lösbar.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { RuntimeMatchEvent } from '../../../../types/tournament';
import { EventList } from '../EventList';

vi.unmock('i18next'); vi.unmock('react-i18next');
await (await import('../../../../test/realDeI18n')).initRealDeI18n();

const tor = (id: string, clockMs: number, section: number): RuntimeMatchEvent => ({
  id, type: 'GOAL', timestampSeconds: Math.floor(clockMs / 1000), clockMs, section, payload: { teamId: 'nord' }, scoreAfter: { home: 1, away: 0 },
});

function zeigen(events: RuntimeMatchEvent[], regeln?: { abschnitte: number; regulaerEndeMs: number }) {
  render(<EventList events={events} homeTeamId="nord" awayTeamId="sued" homeTeamName="FC Nord" awayTeamName="SV Süd" minutenRegeln={regeln} />);
}

describe('@AE-023 Ereignisliste nach dem Abpfiff nennt dieselbe Spielminute', () => {
  it('@AE-023 Tor bei 12:20 → „Tor FC Nord, 13.“', () => {
    zeigen([tor('g1', 740_000, 2)]);
    expect(screen.getByText('Tor FC Nord, 13.')).toBeTruthy();
  });

  it('@AE-021 Zt2: 599,9 s → „10.“ (angefangene Minute)', () => {
    zeigen([tor('g1', 599_900, 1)]);
    expect(screen.getByText('Tor FC Nord, 10.')).toBeTruthy();
  });

  it('@AE-022 mit bekannten Regeln: genau 10:00 am Ende der 1. Halbzeit → „10.“', () => {
    zeigen([tor('g1', 600_000, 1)], { abschnitte: 2, regulaerEndeMs: 20 * 60_000 });
    expect(screen.getByText('Tor FC Nord, 10.')).toBeTruthy();
  });

  it('@AE-022 Gegenbeispiel: ohne Regeln ist genau 10:00 „11.“ (bekannter Befund: Zuschauer-Ansicht beendeter Spiele kennt die Abschnittslänge nicht)', () => {
    zeigen([tor('g1', 600_000, 1)]);
    expect(screen.getByText('Tor FC Nord, 11.')).toBeTruthy();
  });
});
