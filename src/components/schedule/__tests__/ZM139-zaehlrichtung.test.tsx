/**
 * @ZM-139 je Ansicht (Live-Folie, Hallen-Profil, Zuschauer-Kopf, Zuschauer-Karte, Karte der Turnierleitung) in beiden
 * Richtungen; das Cockpit-Modell liefert denselben Wert. Spiel 11: Abschnitte zu je 6 Minuten, zweiter Abschnitt, gespielt 4:10.
 */
import { describe, it, expect, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');
import { initRealDeI18n } from '../../../test/realDeI18n';
await initRealDeI18n();

import { MatchCard, MatchCardDesktop } from '../MatchCard';
import { MatchTimer } from '../../monitor/MatchTimer';
import { HallBand, type HallBandProps } from '../../monitor/hall/HallBand';
import { buildTournamentView, spectatorClockForMatch, type SpectatorClockRules } from '../../../core/view';
import { generateFullSchedule } from '../../../core/generators';
import { fPAUSE } from '../../../core/view/__fixtures__/hallencupNord';
import { ScheduleCurrentBlock } from '../../../features/tournament-management/components/ScheduleCurrentBlock';
import { PublicCurrentBlock } from '../../../features/public-view/components/PublicCurrentBlock';
import { NeuBesetztProvider } from '../../../hooks/NeuBesetztProvider';
import { toScoreboardModel } from '../../live-cockpit/model/toScoreboardModel';
import { cockpitPhaseOf } from '../../live-cockpit/model/cockpitPhase';
import { makeLiveMatch, makePhaseView } from '../../live-cockpit/__tests__/cockpitFixtures';
import { completeMatchCockpitSettings, type Tournament, type TimerDirection } from '../../../types/tournament';

const RICHTUNGEN = [['countdown', '1:50'], ['elapsed', '4:10']] as const;
const T0 = Date.UTC(2026, 10, 28, 14, 0, 0);
const regeln = (timerDirection: TimerDirection): SpectatorClockRules =>
  ({ sections: 2, sectionSeconds: 360, overtimeSeconds: 120, clockMode: 'immer-durchlaufend', timerDirection });
const liveState = {
  status: 'paused', phase: 'regular', section: 2, sections: 2, sectionSeconds: 360, overtimeSeconds: 120,
  sectionStartMs: 360_000, elapsedMs: 610_000, anchorAt: null, breakStartedAt: null, breakSeconds: 60,
};
const cardClock = (richtung: TimerDirection) =>
  spectatorClockForMatch({ isLive: true, status: 'running', clockRules: regeln(richtung) } as Parameters<typeof spectatorClockForMatch>[0], 610, T0);
const BERG = { id: 'berg', name: 'DJK Berg' };
const MITTE = { id: 'mitte', name: 'SG Mitte' };
const RESULT = { goalsA: 1, goalsB: 0, penaltyA: undefined, penaltyB: undefined, decision: null, winner: null } as const;
const LIVE = { kind: 'badge', state: 'live' } as const;

function cockpit(richtung: TimerDirection): string | undefined {
  const view = makePhaseView({ section: 2, sections: 2, sectionLimitMs: 360_000, sectionElapsedMs: 250_000 });
  return toScoreboardModel({
    match: makeLiveMatch({}), phase: cockpitPhaseOf({ view, matchStatus: 'RUNNING', leer: null }), view, links: 'home', rechts: 'away',
    uhrArt: 'immer-durchlaufend', zaehlweise: richtung, eintraegeWarten: 0, helferAnfragen: 0, jetztMs: 0,
  }, (key) => key).uhr?.ziffern;
}

describe.each(RICHTUNGEN)('@ZM-139 Zählrichtung %s → %s', (richtung, zeit) => {
  it('Cockpit-Modell', () => {
    expect(cockpit(richtung)).toBe(zeit);
  });

  it('Live-Folie des Hallenmonitors', () => {
    render(<MatchTimer uhr={{ match: { isLive: true, clockRules: regeln(richtung) }, liveState }} />);
    expect(screen.getByTestId('monitor-clock')).toHaveTextContent(zeit);
  });

  it('Live-Folie im Profil „Halle (sehr fern)“', () => {
    const props = {
      match: { id: 'm', status: 'PAUSED', field: 1 }, badge: LIVE, theme: 'dark', resolvedTheme: 'dark', hideScore: false,
      colors: { textSecondary: 'inherit', text: 'inherit', timerNormal: 'inherit', background: 'inherit' },
      uhr: { match: { isLive: true, clockRules: regeln(richtung) }, liveState },
    } as unknown as HallBandProps;
    render(<HallBand {...props} />);
    expect(screen.getByTestId('hall-clock')).toHaveTextContent(zeit);
  });

  it('Spielkarte im Spielplan (Handy und Zeile am Laptop)', () => {
    const karte = { matchId: 'm11', homeTeam: BERG, awayTeam: MITTE, status: 'running', result: RESULT, badge: LIVE, clock: cardClock(richtung) } as const;
    render(<MatchCard {...karte} />);
    expect(screen.getByTestId('match-clock')).toHaveTextContent(zeit);
    cleanup();
    render(<MatchCardDesktop {...karte} />);
    expect(screen.getByTestId('match-row-clock-m11')).toHaveTextContent(zeit);
  });
});

/** „Hallencup Nord“, ein laufendes Spiel mit 2 × 6 Minuten und 10:10 auf den Zeitfeldern. */
async function nord(richtung: TimerDirection): Promise<Tournament> {
  const { tournament } = await fPAUSE();
  return {
    ...tournament, gamePeriods: 2, groupPhaseGameDuration: 12,
    matchCockpitSettings: completeMatchCockpitSettings({ ...tournament.matchCockpitSettings, timerDirection: richtung }),
    matches: tournament.matches.map((m) => (m.matchStatus === 'running' ? { ...m, timerElapsedSeconds: 610, timerStartTime: undefined } : m)),
  };
}

describe.each([['countdown', '1:50', 'Restzeit'], ['elapsed', '4:10', 'Gespielt']] as const)('@ZM-139 Köpfe, Zählrichtung %s', (richtung, zeit, wort) => {
  it('Kopf der Zuschauer-Seite: Zeit und Wort passen zur Richtung', async () => {
    const tournament = await nord(richtung);
    const view = buildTournamentView(tournament, { audience: 'viewer', medium: 'app', locale: 'de' });
    const id = view.current.live.find((m) => m.status === 'running')?.id ?? '';
    render(<PublicCurrentBlock view={view} schedule={generateFullSchedule(tournament)} tournament={tournament} currentMatches={tournament.matches} locale="de" />);
    expect(screen.getByTestId(`public-current-clock-${id}`)).toHaveTextContent(zeit);
    expect(screen.getByTestId(`public-current-clock-${id}-area`)).toHaveTextContent(wort);
  });

  it('Karte der Turnierleitung', async () => {
    const tournament = await nord(richtung);
    const view = buildTournamentView(tournament, { audience: 'organizer', medium: 'app', locale: 'de' });
    const id = view.current.live.find((m) => m.status === 'running')?.id ?? '';
    render(
      <NeuBesetztProvider matches={tournament.matches}>
        <ScheduleCurrentBlock view={view} schedule={generateFullSchedule(tournament)} tournament={tournament} currentMatches={tournament.matches}
          elapsedSeconds={() => 610} locale="de" rights={{ lead: true, play: true, schedule: true }} />
      </NeuBesetztProvider>,
    );
    expect(screen.getByTestId(`schedule-current-clock-${id}`)).toHaveTextContent(zeit);
    expect(screen.getByTestId(`schedule-current-clock-${id}-area`)).toHaveTextContent(wort);
  });
});
