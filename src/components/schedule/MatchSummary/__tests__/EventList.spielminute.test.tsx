/**
 * Zuschauer-Seite nach dem Abpfiff (PR-01, @AE-023, @AE-021): dieselbe Spielminute wie im Cockpit, aus der genauen Zeit des Ereignisses.
 * Die Regeln des Spiels (Abschnitte, Spielzeit) kommen aus der Turnier-Ansicht (`MatchView.minutenRegeln`, auch beendet) und werden
 * über `SummaryExpand` hierher gereicht; genau 10:00 am Abschnittsende ist damit auch nach dem Abpfiff „10.“.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { RuntimeMatchEvent } from '../../../../types/tournament';
import { EventList } from '../EventList';
import { SummaryExpand } from '../../MatchExpand/SummaryExpand';

vi.unmock('i18next'); vi.unmock('react-i18next');
await (await import('../../../../test/realDeI18n')).initRealDeI18n();

const tor = (id: string, clockMs: number, section: number): RuntimeMatchEvent => ({
  id, type: 'GOAL', timestampSeconds: Math.floor(clockMs / 1000), clockMs, section, payload: { teamId: 'nord' }, scoreAfter: { home: 1, away: 0 },
});

const REGELN = { abschnitte: 2, regulaerEndeMs: 20 * 60_000 };

function zeigen(events: RuntimeMatchEvent[], regeln?: { abschnitte: number; regulaerEndeMs: number }) {
  render(<EventList events={events} homeTeamId="nord" awayTeamId="sued" homeTeamName="FC Nord" awayTeamName="SV Süd" minutenRegeln={regeln} />);
}

describe('@AE-023 Ereignisliste nach dem Abpfiff nennt dieselbe Spielminute', () => {
  it('@AE-023 Tor bei 12:20 → „Tor FC Nord, 13.“', () => {
    zeigen([tor('g1', 740_000, 2)]);
    expect(screen.getByText('Tor FC Nord, 13.')).toBeTruthy();
  });

  it('@AE-021 Zt2: die Minute wechselt genau bei 60.000 ms (ohne Regeln) – 59.999 ms → „1.“, 60.000 ms → „2.“', () => {
    zeigen([tor('g1', 59_999, 1), tor('g2', 60_000, 1)]);
    expect(screen.getByText('Tor FC Nord, 1.')).toBeTruthy();
    expect(screen.getByText('Tor FC Nord, 2.')).toBeTruthy();
  });

  it('@AE-023 @AE-022 genau 10:00 am Ende der 1. Halbzeit → „10.“ (Regeln des Spiels bekannt, wie im Cockpit)', () => {
    zeigen([tor('g1', 600_000, 1)], REGELN);
    expect(screen.getByText('Tor FC Nord, 10.')).toBeTruthy();
  });

  it('@AE-023 @AE-022 Gegenbeispiel: 10:00 ist nicht „11.“, und die erste Sekunde der 2. Halbzeit ist nicht „10.“', () => {
    zeigen([tor('g1', 600_000, 1), tor('g2', 600_500, 2)], REGELN);
    expect(screen.getByText('Tor FC Nord, 11.')).toBeTruthy(); // die 2. Halbzeit
    expect(screen.getAllByText('Tor FC Nord, 10.')).toHaveLength(1);
  });

  it('@AE-023 @AE-022 Tor bei 10:30 nach verspätetem Pfiff → „10(+1)“ ohne Punkt', () => {
    zeigen([tor('g1', 630_000, 1)], REGELN);
    expect(screen.getByText('Tor FC Nord, 10(+1)')).toBeTruthy();
  });

  it('@AE-023 Zuschauer-Ansicht nach dem Abpfiff über SummaryExpand: 10:00 → „10.“, 12:20 → „13.“', () => {
    render(<SummaryExpand homeTeamName="FC Nord" awayTeamName="SV Süd" homeTeamId="nord" awayTeamId="sued" homeScore={2} awayScore={0}
      events={[tor('g1', 600_000, 1), tor('g2', 740_000, 2)]} minutenRegeln={REGELN} />);
    expect(screen.getByText('Tor FC Nord, 10.')).toBeTruthy();
    expect(screen.getByText('Tor FC Nord, 13.')).toBeTruthy();
  });
});
