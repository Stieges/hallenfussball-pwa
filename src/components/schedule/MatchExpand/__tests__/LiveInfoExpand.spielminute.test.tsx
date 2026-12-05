/**
 * Zuschauer-Seite, laufendes Spiel (PR-01, @AE-023, @AE-021, @AE-022, @ZM-002/@ZM-003): die Ereigniszeile nennt dieselbe Spielminute wie
 * das Cockpit, gerechnet aus der genauen Zeit des Ereignisses. Tor bei 12:20 → „Tor FC Nord, 13.“
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');

import { initRealDeI18n } from '../../../../test/realDeI18n';
import { LiveInfoExpand, type MatchEvent } from '../LiveInfoExpand';

await initRealDeI18n();

const team = (id: string, name: string) => ({ id, name });
const REGELN = { abschnitte: 2, regulaerEndeMs: 20 * 60_000 } as const;

const tor = (id: string, clockMs: number, section: number): MatchEvent => ({
  id, type: 'GOAL', teamId: 'nord', teamName: 'FC Nord', timestampSeconds: Math.floor(clockMs / 1000), clockMs, section,
});

function zeigen(events: MatchEvent[], mitRegeln = true) {
  render(
    <LiveInfoExpand homeTeam={team('nord', 'FC Nord')} awayTeam={team('sued', 'SV Süd')} homeScore={1} awayScore={0}
      events={events} minutenRegeln={mitRegeln ? REGELN : null} />,
  );
}

describe('@AE-023 Zuschauer-Seite nennt dieselbe Spielminute', () => {
  it('@AE-023 Tor bei 12:20 der durchlaufenden Spielzeit → „Tor FC Nord, 13.“', () => {
    zeigen([tor('g1', 740_000, 2)]);
    expect(screen.getByText('Tor FC Nord, 13.')).toBeTruthy();
  });

  it('@AE-023 Gegenbeispiel: nicht „3.“ (Zeit je Halbzeit) und nicht „12.“ (abgerundet)', () => {
    zeigen([tor('g1', 740_000, 2)]);
    expect(screen.queryByText('Tor FC Nord, 3.')).toBeNull();
    expect(screen.queryByText('Tor FC Nord, 12.')).toBeNull();
  });

  it('@AE-022 Grenzfall: Tor genau bei 10:00 am Ende der 1. Halbzeit → „10.“ (bisher „11.“)', () => {
    zeigen([tor('g1', 600_000, 1)]);
    expect(screen.getByText('Tor FC Nord, 10.')).toBeTruthy();
  });

  it('@AE-022 Grenzfall: erste Sekunde der 2. Halbzeit → „11.“', () => {
    zeigen([tor('g1', 600_400, 2)]);
    expect(screen.getByText('Tor FC Nord, 11.')).toBeTruthy();
  });

  it('@AE-021 Zt2: die Minute wechselt genau bei 60.000 ms – 59.999 ms → „1.“, 60.000 ms → „2.“', () => {
    zeigen([tor('g1', 59_999, 1), tor('g2', 60_000, 1)]);
    expect(screen.getByText('Tor FC Nord, 1.')).toBeTruthy();
    expect(screen.getByText('Tor FC Nord, 2.')).toBeTruthy();
  });

  it('@AE-023 @AE-022 Tor bei 10:30 nach verspätetem Pfiff → „10(+1)“ ohne Punkt, genau 11:00 ebenso, danach „10(+2)“', () => {
    zeigen([tor('g1', 630_000, 1), tor('g2', 660_000, 1), tor('g3', 660_001, 1)]);
    expect(screen.getAllByText('Tor FC Nord, 10(+1)')).toHaveLength(2);
    expect(screen.getByText('Tor FC Nord, 10(+2)')).toBeTruthy();
  });

  it('@AE-022 Verlängerung bleibt bis PR-25 die durchlaufende Zahl („22.“), nicht „20(+2)“ (Befund R3-12c)', () => {
    zeigen([tor('g1', 21 * 60_000 + 30_000, 3)]);
    expect(screen.getByText('Tor FC Nord, 22.')).toBeTruthy();
  });

  it('@ZM-003 Altbestand ohne clockMs (nur Sekunden, Regeln unbekannt): 740 s → „13.“', () => {
    zeigen([{ id: 'g1', type: 'GOAL', teamId: 'nord', teamName: 'FC Nord', timestampSeconds: 740 }], false);
    expect(screen.getByText('Tor FC Nord, 13.')).toBeTruthy();
  });
});
