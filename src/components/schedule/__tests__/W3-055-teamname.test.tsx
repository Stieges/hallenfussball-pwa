/**
 * @W3-055 „Teams pfeifen“: Spielplan, Planeditor und Cockpit-Modell nennen den Teamnamen („Schiedsrichter: FC Nord“), nie
 * eine Nummer. Gegenbeispiel je Fläche: „Veranstalter stellt“ sieht aus wie vorher. Umbenannt → neuer Name (@W3-057,
 * @W3-058: gelöschtes oder unbekanntes Team → nichts, keine nackte Nummer).
 */
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');
vi.mock('../../../hooks/useLiveMatches', () => ({ useLiveMatches: () => ({ liveMatches: new Map() }) }));
import { initRealDeI18n } from '../../../test/realDeI18n';
await initRealDeI18n();

import { ScheduleDisplay } from '../../ScheduleDisplay';
import { DraggableMatch } from '../../../features/schedule-editor/components/DraggableMatch';
import { nameTeamRefereeConflicts } from '../../../features/schedule-editor/utils/teamRefereeConflicts';
import { getRefereeStats } from '../../../features/schedule-editor/utils/autoReassign';
import { detectRefereeConflicts } from '../../../features/schedule-editor/utils/scheduleConflicts';
import { buildValidMatches } from '../../../hooks/engineMatchModel';
import { refereeLabelFor } from '../../../lib/pdf/refereeLabel';
import { teamRefereeName } from '../../../core/models/refereeDisplay';
import { generateFullSchedule } from '../../../core/generators';
import type { Match, RefereeConfig, Team, Tournament } from '../../../types/tournament';
import { createMockTournament } from '../../../test/factories';
import { testUuid } from '../../../test/testIds';
import { teamSlot } from '../../../core/models/matchSlot';

const LANG = 'Sportfreunde Oberweiler-Niederstetten 1919 e.V.';
const NAMEN = ['FC Nord', LANG, 'SV Süd', 'TSV West', 'SG Ost', 'VfB Tal', 'FC Berg', 'SV Wiese'];
const teams: Team[] = NAMEN.map((name, i) => ({ id: testUuid(i + 1), name, group: i < 4 ? 'A' : 'B' }));
const NUMMER = /Schiedsrichter:? ?\d/;

const turnier = (mode: 'teams' | 'organizer', mehr: Partial<Tournament> = {}): Tournament => createMockTournament({
  teams, numberOfTeams: 8, numberOfGroups: 2, numberOfFields: 2, groupSystem: 'groupsAndFinals',
  finalsConfig: { preset: 'top-4' }, refereeConfig: { mode, numberOfReferees: 3 }, ...mehr,
});

/** Spielplan, in dem jedes Spiel denselben Schiedsrichter trägt (auch die offenen Finalspiele). */
function plan(mode: 'teams' | 'organizer', referee: number, mannschaften: Team[] = teams) {
  const schedule = generateFullSchedule(turnier(mode, { teams: mannschaften }));
  const mit = <T extends object>(m: T): T => ({ ...m, referee });
  return {
    ...schedule,
    allMatches: schedule.allMatches.map(mit),
    phases: schedule.phases.map((p) => ({ ...p, matches: p.matches.map(mit) })),
  };
}

/** Gelesener Text: was nur fürs Auge da ist (`aria-hidden`), zählt nicht. */
const text = (e: Element): string => {
  const kopie = e.cloneNode(true) as Element;
  kopie.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
  return (kopie.textContent ?? '').replace(/\s+/g, ' ');
};

describe('@W3-055 teamRefereeName', () => {
  const t = { mode: 'teams' } as const;
  it('nennt das Team an der Stelle der Nummer', () => { expect(teamRefereeName(t, teams, 1)).toBe('FC Nord'); });
  it('ohne Zuteilung, bei unbekannter Nummer (gelöschtes Team): leer, nie eine Nummer', () => {
    expect(teamRefereeName(t, teams, undefined)).toBe('');
    expect(teamRefereeName(t, teams, 99)).toBe('');
  });
  it('Veranstalter, „keine“, ohne Einstellung: nicht zuständig', () => {
    const andere: Array<RefereeConfig | undefined> = [{ mode: 'organizer' }, { mode: 'none' }, undefined];
    andere.forEach((c) => expect(teamRefereeName(c, teams, 1)).toBeUndefined());
  });
});

describe('@W3-055 Spielplan (Karten PC und Handy, Finalrunde)', () => {
  it('Teams pfeifen: überall der Teamname, nie eine Nummer', () => {
    const { container } = render(<ScheduleDisplay schedule={plan('teams', 1)} />);
    const zeilen = [...container.querySelectorAll('[data-testid^="referee-of-"]')];
    const anzahl = generateFullSchedule(turnier('teams')).allMatches.length;
    // jedes Spiel steht in der PC- und der Handy-Ansicht, jeweils mit Namen
    expect(zeilen).toHaveLength(anzahl * 2);
    zeilen.forEach((z) => expect(text(z)).toBe('Schiedsrichter: FC Nord'));
    expect(text(container)).not.toMatch(NUMMER);
  });

  it('umbenanntes Team: der neue Name', () => {
    const neu = teams.map((x, i) => (i === 0 ? { ...x, name: 'FC Neu' } : x));
    const { container } = render(<ScheduleDisplay schedule={plan('teams', 1)} tournamentTeams={neu} />);
    expect(text(container)).toContain('Schiedsrichter: FC Neu');
    expect(text(container)).not.toContain('Schiedsrichter: FC Nord');
  });

  it('Nummer ohne Team (gelöscht): weder Name noch Nummer', () => {
    const { container } = render(<ScheduleDisplay schedule={plan('teams', 99)} />);
    expect(container.querySelector('[data-testid^="referee-of-"]')).toBeNull();
    // Die Spaltenüberschrift „Schiedsrichter“ bleibt, dahinter steht aber nie eine Zuteilung
    expect(text(container)).not.toMatch(/Schiedsrichter:|Schiedsrichter ?\d|\b99\b/);
  });

  it('Gegenbeispiel „Veranstalter stellt“: wie vorher „Schiedsrichter 2“', () => {
    const { container } = render(<ScheduleDisplay schedule={plan('organizer', 2)} />);
    expect(text(container)).toContain('Schiedsrichter 2');
    expect(text(container)).not.toContain('Schiedsrichter:');
    expect(container.querySelectorAll('[data-testid^="referee-of-"]')).toHaveLength(0);
  });
});

const spiel = (id: string, referee: number, field = 1): Match => ({
  id, round: 1, field, referee, matchNumber: field, scheduledTime: new Date('2030-01-05T09:00:00'), matchStatus: 'scheduled',
  slotA: teamSlot(teams[2].id), slotB: teamSlot(teams[3].id),
});

describe('@W3-055 Planeditor (Raster, Konflikttext, Auslastung)', () => {
  const karte = (mode: 'teams' | 'organizer', referee: number) => render(
    <DraggableMatch match={spiel('m1', referee)} teams={teams} refereeConfig={{ mode }} isEditing />,
  ).container;

  it('Rasterkarte: „Schiedsrichter: Name“, auch mit langem Namen; Veranstalter wie vorher', () => {
    expect(text(karte('teams', 2))).toContain(`Schiedsrichter: ${LANG}`);
    expect(text(karte('organizer', 2))).toContain('Schiedsrichter 2');
    expect(text(karte('organizer', 2))).not.toContain(LANG);
  });

  const konflikte = () => detectRefereeConflicts([spiel('m1', 1), spiel('m2', 1, 2)], turnier('teams'));

  it('Konflikttext nennt das Team; Veranstalter bleibt wörtlich wie vorher', () => {
    const [mitName] = nameTeamRefereeConflicts(konflikte(), { mode: 'teams' }, teams);
    expect(mitName.message).toBe('Schiedsrichter: FC Nord ist zwei Spielen gleichzeitig zugewiesen.');
    const [ohne] = nameTeamRefereeConflicts(konflikte(), { mode: 'organizer' }, teams);
    expect(ohne.message).toMatch(/^Schiedsrichter 1 ist zwei Spielen gleichzeitig zugewiesen\.?$/); // Satz aus dem Bestand
  });

  it('Auslastung zählt je Team mit Namen, nicht je Nummer', () => {
    const stats = getRefereeStats([spiel('m1', 2)], { mode: 'teams', numberOfReferees: 2 }, teams);
    expect(stats.map((s) => s.name)).toEqual(NAMEN);
    expect(stats.find((s) => s.name === LANG)?.count).toBe(1);
    const veranstalter = getRefereeStats([spiel('m1', 2)], { mode: 'organizer', numberOfReferees: 2 }, teams);
    expect(veranstalter.map((s) => s.name)).toEqual(['Schiedsrichter 1', 'Schiedsrichter 2']);
  });
});

describe('@W3-055 Cockpit-Modell und Ausdruck', () => {
  const meta = (mode: 'teams' | 'organizer') => buildValidMatches(turnier(mode, { matches: [spiel('m1', 2)] }))[0].meta;

  it('Cockpit: Teamname statt Nummer; Veranstalter wie vorher ohne Anzeige', () => {
    expect(meta('teams').refereeTeamName).toBe(LANG);
    expect(meta('teams').refereeName).toBe(LANG);
    expect(meta('organizer').refereeTeamName).toBeUndefined();
    expect(meta('organizer').refereeName).toBe('Schiedsrichter 2');
  });

  it('Ausdruck: Nummer ohne Team ergibt eine leere Zelle, keine Nummer', () => {
    const label = refereeLabelFor({ refereeConfig: { mode: 'teams' }, teams });
    expect(label({ referee: 99 } as never)).toBe('');
    expect(label({ referee: 2 } as never)).toBe(LANG);
  });
});
