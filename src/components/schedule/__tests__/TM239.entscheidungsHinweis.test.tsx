/**
 * Spielplan und Zuschauer-Seite: „Turnierleitung hat entschieden“ (hf-pt8f PR 5, T4; @TM-239, @TM-244) in Tabelle und Karte der
 * Finalrunde und im Kopfblock „Als Nächstes“; an der Karte „Sieger“ nur bei Zuschauern „Platz 1 von der Turnierleitung festgelegt“.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
vi.unmock('i18next');
vi.unmock('react-i18next');
import { initRealDeI18n } from '../../../test/realDeI18n';
await initRealDeI18n();

import type { GeneratedSchedule, ScheduledMatch } from '../../../core/generators';
import { teamSlot } from '../../../core/models/matchSlot';
import { computeFinalStandings } from '../../../core/standings/finalStandings';
import { buildTournamentView } from '../../../core/view';
import { ADV, resultOfHf1 } from '../../../test/advancementKit';
import { BOTH_ABSENT, bothAbsentTournament, patchMatch } from '../../../test/advancementUiKit';
import type { Tournament } from '../../../types/tournament';
import { PublicCurrentBlock } from '../../../features/public-view/components/PublicCurrentBlock';
import { PublicFinalStandingsBlock } from '../../../features/public-view/components/PublicFinalStandings';
import { FinalStandingsView } from '../../../features/tournament-finish/components/FinalStandingsView';
import { FinalStageSchedule } from '../FinalStageSchedule';

vi.mock('../../../hooks/useLiveMatches', () => ({ useLiveMatches: () => ({ liveMatches: new Map() }) }));

const SATZ = 'Turnierleitung hat entschieden';

function turnier(kids = false): Tournament {
  let t = bothAbsentTournament({ advanceTeamId: ADV.berg, scheduledTime: new Date('2026-11-14T14:00:00') });
  t = patchMatch(t, ADV.finale, { slotA: teamSlot(ADV.berg, resultOfHf1('winner')), scheduledTime: new Date('2026-11-14T14:20:00') });
  t = { ...t, date: '2026-11-14', hideScoresForPublic: kids, matches: t.matches.filter((m) => m.id === ADV.hf1 || m.id === ADV.finale) };
  return t;
}
const scheduled = (t: Tournament): ScheduledMatch[] => t.matches.map((m) => ({
  id: m.id, matchNumber: m.matchNumber ?? 0, time: '14:20', field: 1, homeTeam: '', awayTeam: '', originalTeamA: '', originalTeamB: '',
  slotA: m.slotA, slotB: m.slotB, label: m.label, phase: 'final', isFinal: true, finalType: m.finalType,
  startTime: new Date('2026-11-14T14:20:00'), endTime: new Date('2026-11-14T14:30:00'), duration: 10,
}));
const viewOf = (t: Tournament) => buildTournamentView(t, { audience: 'viewer', medium: 'app', locale: 'de' });

describe('@TM-239 Finalrunde im Spielplan', () => {
  const zeige = (t: Tournament) => render(<FinalStageSchedule matches={scheduled(t)} tournament={{ teams: t.teams, view: viewOf(t) }} />);

  it('Tabelle und Karte des Finales tragen den Satz, das gewertete Halbfinale nicht', () => {
    zeige(turnier());
    expect(screen.getAllByTestId(`match-lead-decided-${ADV.finale}`).map((e) => e.textContent)).toEqual([SATZ, SATZ]);
    expect(screen.queryByTestId(`match-lead-decided-${ADV.hf1}`)).toBeNull();
  });

  it('@TM-244 Kindermodus: kein Satz', () => {
    zeige(turnier(true));
    expect(document.body.textContent).not.toContain(SATZ);
  });
});

describe('@TM-239 Zuschauer-Seite, Kopfblock', () => {
  it('„Als Nächstes“ trägt den Satz', () => {
    const t = turnier();
    const schedule = { allMatches: scheduled(t) } as unknown as GeneratedSchedule;
    render(<PublicCurrentBlock view={viewOf(t)} schedule={schedule} tournament={t} currentMatches={t.matches} locale="de" />);
    expect(screen.getByTestId(`public-current-lead-${ADV.finale}`).textContent).toBe(SATZ);
  });
});

describe('Karte „Sieger“ (Produktfrage 1)', () => {
  function finale(kids = false): Tournament {
    const t = turnier(kids);
    return patchMatch({ ...t, matches: t.matches.filter((m) => m.id === ADV.finale) }, ADV.finale, {
      ...BOTH_ABSENT, slotA: teamSlot(ADV.berg), slotB: teamSlot(ADV.sued), advanceTeamId: ADV.berg, finalType: 'final',
    });
  }
  const zeige = (props: { variant?: 'app' | 'public'; hideTableDetails?: boolean }) => {
    const t = finale();
    render(<FinalStandingsView tournament={t} ranking={computeFinalStandings(t).ranking} provisional={false} {...props} />);
    return screen.getByTestId('final-standings-winner').textContent ?? '';
  };

  it('Zuschauer: „Platz 1 von der Turnierleitung festgelegt“', () => {
    expect(zeige({ variant: 'public' })).toContain('Platz 1 von der Turnierleitung festgelegt');
  });
  it('App: nicht an der Karte (steht in der Zeile darunter)', () => {
    expect(zeige({})).not.toContain('von der Turnierleitung');
  });
  it('@ZM-102 Tabellen ausgeblendet: der Satz entfällt wie beim Strafstoßschießen', () => {
    expect(zeige({ variant: 'public', hideTableDetails: true })).not.toContain('von der Turnierleitung');
  });

  // Der Server liefert im Kindermodus keinen Endstand. Käme er trotzdem (samt Festlegung), darf die Karte den Satz nicht zeigen:
  // deshalb hier Endstand und Festlegung geliefert und die Ansicht als „abgeschlossen“ gestellt.
  it.each<[string, boolean, boolean]>([['ohne Kindermodus', false, true], ['im Kindermodus', true, false]])(
    '@TM-244 Zuschauer-Endstand %s, Festlegung geliefert → Karte „Sieger“ (%#)', (_name, kids, mitSatz) => {
      const t = finale(kids);
      const view = viewOf(t);
      render(<PublicFinalStandingsBlock tournament={t} view={{ ...view, placement: { ...view.placement, state: 'final' } }} finalStandings={{
        status: 'final', finishedAt: '2026-11-14T15:00:00+00:00', scorersPublic: false,
        snapshot: { format: 1, appVersion: 'test', computedAt: '2026-11-14T15:00:00+00:00', ranking: computeFinalStandings(t).ranking, scorers: [] },
      }} />);
      const karte = screen.getByTestId('final-standings-winner').textContent ?? '';
      expect(karte).toContain('DJK Berg');
      expect(karte.includes('Platz 1 von der Turnierleitung festgelegt')).toBe(mitSatz);
    },
  );
});
