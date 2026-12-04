/**
 * Spielverlauf im Cockpit zeigt die Spielminute statt mm:ss (PR-01): @SL-184 (Zeit jeder Zeile = Spielminute, durchlaufend,
 * zurückgenommener Eintrag mit „rückgängig gemacht“), @AE-021, @AE-022 (Grenzen), @AE-023 (Cockpit „13'“).
 * Die Verlängerung behält bis PR-25 mm:ss (Befund R3-12c, im PR-Text genannt).
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import type { RuntimeMatchEvent } from '../../../types/tournament';
import { Sidebar } from '../components/Sidebar';
import { EventLogBottomSheet } from '../components/EventLogBottomSheet';

vi.mock('react-i18next', async () => {
  const de: unknown = (await import('../../../i18n/locales/de/cockpit.json')).default;
  const translate = (key: string, opts?: Record<string, unknown>): string => {
    const found = key.split('.').reduce<unknown>(
      (node, part) => (typeof node === 'object' && node !== null ? (node as Record<string, unknown>)[part] : undefined),
      de,
    );
    let text = typeof found === 'string' ? found : key;
    for (const [name, value] of Object.entries(opts ?? {})) {
      text = text.replace(`{{${name}}}`, String(value));
    }
    return text;
  };
  const stable = { t: translate, i18n: { language: 'de' } };
  return { useTranslation: () => stable };
});

const REGELN = { abschnitte: 2, regulaerEndeMs: 20 * 60_000 } as const;
const ms = (minuten: number, sekunden: number) => (minuten * 60 + sekunden) * 1000;

const tor = (id: string, clockMs: number | undefined, section: number | undefined, teamId = 'nord', timestampSeconds = Math.floor((clockMs ?? 0) / 1000)): RuntimeMatchEvent => ({
  id,
  timestampSeconds,
  ...(clockMs === undefined ? {} : { clockMs }),
  ...(section === undefined ? {} : { section }),
  type: 'GOAL',
  payload: { teamId, teamName: teamId === 'nord' ? 'FC Nord' : 'SV Süd', playerNumber: 7 },
  scoreAfter: { home: 1, away: 0 },
});

function sidebar(events: RuntimeMatchEvent[], retracted: RuntimeMatchEvent[] = [], minutenRegeln: typeof REGELN | null = REGELN) {
  render(
    <Sidebar events={events} retractedEvents={retracted} homeTeamName="FC Nord" awayTeamName="SV Süd"
      homeTeamId="nord" awayTeamId="sued" minutenRegeln={minutenRegeln ?? undefined} />,
  );
}

describe('@SL-184 @AE-021 Zeit jeder Zeile ist die Spielminute, durchlaufend über das ganze Spiel', () => {
  it('@SL-184 Tor bei gespielter Zeit 3:12 (1. Halbzeit) steht als 4\', Tor bei 2:05 der 2. Halbzeit als 13\', das rückgängig gemachte bei 0:52 als 11\'', () => {
    sidebar(
      [tor('t1', ms(3, 12), 1), tor('t2', ms(10, 0) + ms(2, 5), 2)],
      [tor('t3', ms(10, 0) + ms(0, 52), 2, 'sued')],
    );
    expect(screen.getByText("4'")).toBeTruthy();
    expect(screen.getByText("13'")).toBeTruthy();
    const durchgestrichen = within(screen.getByTestId('event-row-retracted'));
    expect(durchgestrichen.getByText("11'")).toBeTruthy();
    expect(durchgestrichen.getByTestId('event-retracted-mark')).toBeTruthy();
  });

  it('@SL-184 Gegenbeispiel: die 2. Halbzeit zählt nicht wieder bei 0:00 – 2:05 der 2. Halbzeit steht nicht als 3\'', () => {
    sidebar([tor('t2', ms(10, 0) + ms(2, 5), 2)]);
    expect(screen.queryByText("3'")).toBeNull();
    expect(screen.queryByText('02:05')).toBeNull();
    expect(screen.queryByText('12:05')).toBeNull();
  });

  it('@AE-023 Cockpit: Tor bei 12:20 der durchlaufenden Spielzeit steht als 13\'', () => {
    sidebar([tor('t1', ms(12, 20), 2)]);
    expect(screen.getByText("13'")).toBeTruthy();
  });

  it('@AE-021 Zt2: die Minute wechselt genau bei 60.000 ms – 59.999 ms ist 1\', 60.000 ms ist 2\'', () => {
    sidebar([tor('t1', 59_999, 1), tor('t2', 60_000, 1)]);
    expect(screen.getByText("1'")).toBeTruthy();
    expect(screen.getByText("2'")).toBeTruthy();
  });

  it('@AE-022 Tor bei 10:30 nach verspätetem Pfiff steht als „10(+1)“, genau 11:00 ebenso, 11:00,001 als „10(+2)“; 20:30 in der 2. Halbzeit als „20(+1)“', () => {
    sidebar([tor('t1', ms(10, 30), 1), tor('t2', ms(11, 0), 1), tor('t3', ms(11, 0) + 1, 1), tor('t4', ms(20, 30), 2)]);
    expect(screen.getAllByText('10(+1)')).toHaveLength(2);
    expect(screen.getByText('10(+2)')).toBeTruthy();
    expect(screen.getByText('20(+1)')).toBeTruthy();
  });

  it('@AE-022 Grenze: Ereignis bei genau 10:00 in Abschnitt 1 (Halbzeitpause) steht als 10\', in der ersten Sekunde der 2. Halbzeit als 11\'', () => {
    sidebar([tor('t1', ms(10, 0), 1), tor('t2', ms(10, 0) + 400, 2)]);
    expect(screen.getByText("10'")).toBeTruthy();
    expect(screen.getByText("11'")).toBeTruthy();
  });

  it('@AE-022 Verlängerung: bis PR-25 weiter mm:ss (21:30), nicht als Minute – bekannter Befund R3-12c', () => {
    sidebar([tor('t1', ms(21, 30), 3)]);
    expect(screen.getByText('21:30')).toBeTruthy();
    expect(screen.queryByText(/^2[0-9]'$/)).toBeNull();
  });

  it('@AE-021 Altbestand ohne clockMs (nur ganze Sekunden): die Minute rechnet aus den Sekunden, 740 s → 13\'', () => {
    sidebar([tor('t1', undefined, undefined, 'nord', 740)], [], null);
    expect(screen.getByText("13'")).toBeTruthy();
  });

  it('@AE-023 Handy: das Blatt „Verlauf“ nennt dieselbe Minute wie die Seitenleiste', () => {
    render(
      <EventLogBottomSheet isOpen onClose={() => undefined} events={[tor('t1', ms(12, 20), 2)]} homeTeamName="FC Nord"
        awayTeamName="SV Süd" homeTeamId="nord" awayTeamId="sued" minutenRegeln={REGELN} />,
    );
    expect(screen.getByText("13'")).toBeTruthy();
    expect(screen.queryByText('12:20')).toBeNull();
  });
});
