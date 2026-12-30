/**
 * @W1-048 Zuschauer-Seite: Auch beim Filtern und Auswählen heißen die Gruppen, wie Olli sie genannt hat
 * (Gruppenfilter, Teilnehmerliste, Team-Auswahl und „Mein Team“); ohne eigenen Namen weiter „A“ oder „Gruppe A“.
 * Geprüft über die ganze Seite (echte Verdrahtung, echte Texte); Adresse und Filterwert bleiben die Gruppen-Kennung.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.unmock('i18next');
vi.unmock('react-i18next');
import { initRealGlobalI18n } from '../../../test/realI18n';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { buildLiveViewTournament, SHARE_CODE, TEAM_IDS } from '../../../screens/__tests__/liveViewFixture';
import type { TournamentGroup } from '../../../types/tournament';

const { supabaseGet, localGet, rpc } = vi.hoisted(() => ({ supabaseGet: vi.fn(), localGet: vi.fn(), rpc: vi.fn() }));

vi.mock('../../../lib/supabase', () => ({ isSupabaseConfigured: true, supabase: { from: vi.fn(), rpc } }));
vi.mock('../../../core/repositories/SupabaseRepository', () => ({
  SupabaseRepository: vi.fn(function SupabaseRepository() { return { getByShareCode: supabaseGet }; }),
}));
vi.mock('../../../core/repositories/LocalStorageRepository', () => ({
  LocalStorageRepository: vi.fn(function LocalStorageRepository() { return { getByShareCode: localGet }; }),
}));
vi.mock('../defaultPublicSource', async () => {
  const { createLegacyPublicSource } = await import('../legacyPublicSource');
  return { defaultPublicTournamentSource: createLegacyPublicSource() };
});
await initRealGlobalI18n('de');

import { LiveViewScreen } from '../../../screens/LiveViewScreen';
import { RepositoryProvider } from '../../../core/contexts/RepositoryContext';
import { PublicFilterRow } from '../components/PublicFilterRow';
import { PublicMyTeam } from '../components/PublicMyTeam';
import { PublicParticipants } from '../components/PublicParticipants';
import { TeamSelectorDialog } from '../components/TeamSelectorDialog';

const BEIDE: TournamentGroup[] = [{ id: 'A', customName: 'Gruppe Nord' }, { id: 'B', customName: 'Gruppe Süd' }];
const NUR_B: TournamentGroup[] = [{ id: 'A' }, { id: 'B', customName: 'Gruppe Süd' }];
const GRUPPE_B_TEAMS = ['VfL Mitte', 'FC Hafen', 'SV Berg', 'TuS Tal'];

function Adresse() {
  return <output data-testid="adresse">{useLocation().search}</output>;
}

async function seite(groups: TournamentGroup[] | undefined, adresse = '') {
  supabaseGet.mockResolvedValue({ ...buildLiveViewTournament(), ...(groups === undefined ? {} : { groups }) });
  const view = render(
    <RepositoryProvider user={null}>
      <MemoryRouter initialEntries={[`/live/${SHARE_CODE}${adresse}`]}><LiveViewScreen shareCode={SHARE_CODE} /><Adresse /></MemoryRouter>
    </RepositoryProvider>,
  );
  await screen.findAllByRole('heading', { level: 1, name: 'Hallencup Nord' });
  await screen.findByTestId('public-group-chips');
  return view;
}

/** Text des Spielplans (ohne die verborgenen Tabellen aller Gruppen). */
const spielplan = (container: HTMLElement) => container.querySelector('.group-stage-schedule')?.textContent ?? '';
const chip = (id: string) => screen.getByTestId(`public-group-chip-${id}`);
const gruppeAdresse = () => new URLSearchParams(screen.getByTestId('adresse').textContent ?? '').get('g');

function teilnehmerTitel(): string[] {
  fireEvent.click(screen.getByTestId('public-participants-toggle'));
  return within(screen.getByTestId('public-participants-list')).getAllByRole('heading', { level: 3 }).map((h) => h.textContent ?? '');
}

function teamAuswahl(): HTMLElement {
  fireEvent.click(screen.getByTestId('my-team-choose'));
  return screen.getByTestId('team-selector-dialog');
}

/** Wählt das erste Team der Gruppe, das schon gespielt hat (Spiel 1 ist beendet), und gibt die Tabellenzeile zurück. */
function meinTeamZeile(dialog: HTMLElement): string {
  const first = buildLiveViewTournament().matches[0];
  const teamId = first.slotA.kind === 'team' ? first.slotA.teamId : TEAM_IDS.nord;
  const name = buildLiveViewTournament().teams.find((t) => t.id === teamId)?.name ?? '';
  fireEvent.click(within(dialog).getByRole('button', { name: new RegExp(name) }));
  return screen.getByTestId('my-team-table').textContent ?? '';
}

describe('@W1-048 Zuschauer-Seite', () => {
  beforeEach(async () => {
    await initRealGlobalI18n('de');
    localStorage.clear();
    localGet.mockResolvedValue(null);
    rpc.mockResolvedValue({ data: null, error: { message: 'x' } });
  });

  it('Gruppenfilter: Tasten mit Kürzel „NO“/„SÜ“, Vorlesename der volle Name', async () => {
    await seite(BEIDE);
    expect(chip('A').textContent).toBe('NO');
    expect(chip('B').textContent).toBe('SÜ');
    expect(chip('A')).toHaveAccessibleName('Gruppe Nord (NO)');
    expect(chip('B')).toHaveAccessibleName('Gruppe Süd (SÜ)');
  });

  it('Gruppenfilter: „Gruppe Nord“ zeigt die Spiele der Gruppe A, die Adresse trägt weiter „A“', async () => {
    const { container } = await seite(BEIDE);
    expect(spielplan(container)).toContain('VfL Mitte');
    fireEvent.click(screen.getByRole('button', { name: 'Gruppe Nord (NO)' }));
    expect(gruppeAdresse()).toBe('A');
    for (const name of GRUPPE_B_TEAMS) { expect(spielplan(container)).not.toContain(name); }
    expect(spielplan(container)).toContain('FC Nord');
  });

  it('Alter Link mit „A“ wählt „Gruppe Nord“ vor', async () => {
    const { container } = await seite(BEIDE, '?g=A');
    expect(screen.getByRole('button', { name: 'Gruppe Nord (NO)' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Gruppe Süd (SÜ)' })).toHaveAttribute('aria-pressed', 'false');
    for (const name of GRUPPE_B_TEAMS) { expect(spielplan(container)).not.toContain(name); }
  });

  it('Teilnehmerliste: Überschriften „Gruppe Nord“, „Gruppe Süd“ in der Reihenfolge A, B', async () => {
    await seite(BEIDE);
    expect(teilnehmerTitel()).toEqual(['Gruppe Nord', 'Gruppe Süd']);
  });

  it('Team-Auswahl und „Mein Team“ nennen den vollen Namen, ohne doppeltes „Gruppe“', async () => {
    await seite(BEIDE);
    const dialog = teamAuswahl();
    expect(within(dialog).getByRole('button', { name: /VfL Mitte/ }).textContent).toBe('VfL MitteGruppe Süd');
    expect(within(dialog).getByRole('button', { name: /FC Nord/ }).textContent).toBe('FC NordGruppe Nord');
    expect(dialog.textContent).not.toContain('Gruppe Gruppe');
    expect(meinTeamZeile(dialog)).toMatch(/^Platz \d in Gruppe Nord · \d+ Punkte$/);
  });

  it('nur eine Gruppe hat einen Namen: die andere heißt weiter „A“ bzw. „Gruppe A“', async () => {
    await seite(NUR_B);
    expect(chip('A').textContent).toBe('A');
    expect(chip('A')).toHaveAccessibleName('Gruppe A');
    expect(chip('B').textContent).toBe('SÜ');
    expect(chip('B')).toHaveAccessibleName('Gruppe Süd (SÜ)');
    expect(teilnehmerTitel()).toEqual(['Gruppe A', 'Gruppe Süd']);
  });

  it('Gegenbeispiel ohne eigene Namen: „A“ und „Gruppe A“ an allen Stellen', async () => {
    await seite(undefined);
    expect(chip('A').textContent).toBe('A');
    expect(chip('A')).toHaveAccessibleName('Gruppe A');
    expect(teilnehmerTitel()).toEqual(['Gruppe A', 'Gruppe B']);
    const dialog = teamAuswahl();
    expect(within(dialog).getByRole('button', { name: /FC Nord/ }).textContent).toBe('FC NordGruppe A');
    expect(meinTeamZeile(dialog)).toMatch(/^Platz \d in Gruppe A · \d+ Punkte$/);
  });
});

/** Die Zuschauer-Seite ist fest deutsch (B-41); die Bausteine selbst folgen der Sprache, die Teilnehmerliste auch bei der Turnierleitung. */
describe('@W1-048 Bausteine auf Englisch', () => {
  const teams = buildLiveViewTournament().teams;
  const zeige = (groups?: TournamentGroup[]) => render(
    <>
      <PublicFilterRow groups={['A', 'B']} tournamentGroups={groups} selectedGroup={null} hiddenCount={0} sheetOpen={false} onGroupChange={vi.fn()} onOpenSheet={vi.fn()} />
      <PublicParticipants teams={teams} tournamentGroups={groups} />
      <TeamSelectorDialog teams={teams} tournamentGroups={groups} myTeamId={null} onSelectTeam={vi.fn()} onClose={vi.fn()} />
      <PublicMyTeam teamName="FC Nord" tournamentGroups={groups} facts={{ table: { place: 1, points: 3, group: 'A' } }} onOpenSelector={vi.fn()} onlyMine={false} onOnlyMineChange={vi.fn()} />
    </>,
  );

  beforeEach(async () => { await initRealGlobalI18n('en'); });

  it.each([
    ['ohne eigene Namen', undefined, 'Group A', 'Place 1 in group A · 3 points'],
    ['mit eigenen Namen', BEIDE, 'Gruppe Nord', 'Place 1 in Gruppe Nord · 3 points'],
  ] as const)('%s', (_fall, groups, nameA, zeile) => {
    zeige(groups === undefined ? undefined : [...groups]);
    expect(chip('A')).toHaveAccessibleName(groups === undefined ? nameA : `${nameA} (NO)`);
    expect(within(screen.getByTestId('team-selector-dialog')).getByRole('button', { name: /FC Nord/ }).textContent).toBe(`FC Nord${nameA}`);
    expect(screen.getByTestId('my-team-table').textContent).toBe(zeile);
    fireEvent.click(screen.getByTestId('public-participants-toggle'));
    expect(within(screen.getByTestId('public-participants-list')).getAllByRole('heading', { level: 3 })[0]).toHaveTextContent(nameA);
  });
});
