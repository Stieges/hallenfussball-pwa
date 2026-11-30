/**
 * Bündel B11 (Beads hf-xos.11): @TM-011 „Wer Turnierform und Herkunft einstellen darf“ und @TM-012 „Nach dem ersten
 * Anpfiff lässt sich nur die Herkunft noch nicht besetzter Plätze ändern“ (Record `2026-10-01_turniermodi`). Aus dem
 * Gherkin abgeleitet, Bedienweg: Verwaltung → Einstellungen (SettingsTab), „Erweiterte Bearbeitung“ im Assistenten.
 *
 * Heute gibt es nur den Weg über den Assistenten („Spielmodus ändern“, Voreinstellung der Finalrunde) – nur mit Recht
 * `restructure` und nur vor dem ersten Anpfiff (@LZ-003). Eine Einstellung der Herkunft EINES Platzes (Gastseite von
 * Halbfinale 1) gibt es in der Oberfläche nicht; das ist der Befund C-HERKUNFT-PLATZ-OHNE-BEDIENUNG (it.fails unten).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Tournament } from '../../../types/tournament';

vi.unmock('i18next');
vi.unmock('react-i18next');

const role = vi.hoisted(() => ({ current: 'owner' }));
vi.mock('../../auth/hooks/useMyTournamentRole', () => ({
  useMyTournamentRole: () => ({ role: role.current, isLoading: false }),
}));
vi.mock('../../../hooks/useTournaments', () => ({ useTournaments: () => ({ tournaments: [], loading: false }) }));

import { initRealDeI18n } from '../../../test/realDeI18n';
import { SettingsTab } from '../SettingsTab';
import { createMockTournament } from '../../../test/factories';

await initRealDeI18n();

type Status = 'scheduled' | 'running' | 'finished';

/** „Hallencup Nord“ mit Halbfinale 1 (Erster Gruppe A gegen Zweiter Gruppe B); `first` ist der Stand des ersten Spiels. */
function hallencup(first: Status): Tournament {
  return createMockTournament({
    id: 'hallencup-nord', title: 'Hallencup Nord', status: 'published', groupSystem: 'groupsAndFinals',
    teams: [{ id: 'nord', name: 'FC Nord', group: 'A' }, { id: 'berg', name: 'DJK Berg', group: 'B' }],
    matches: [
      { id: 'g1', matchStatus: first, group: 'A' },
      { id: 'hf1', matchStatus: 'scheduled', isFinal: true, label: '1. Halbfinale' },
    ] as unknown as Tournament['matches'],
    startDate: '2026-11-14', startTime: '09:00', ageClass: 'U11',
    location: { name: 'Halle Nord', city: 'Musterstadt' }, placementLogic: [],
  });
}

async function openSettings(tournament: Tournament) {
  const user = userEvent.setup();
  render(<SettingsTab tournament={tournament} onTournamentUpdate={vi.fn()} onEditInWizard={vi.fn()} />);
  await user.click(screen.getByText('Metadaten bearbeiten'));
}

const formButton = () => screen.queryByRole('button', { name: 'Spielmodus ändern' });
const herkunftControl = () => screen.queryByRole('button', { name: /Herkunft/ });

beforeEach(() => vi.clearAllMocks());

describe('Wer die Turnierform einstellen darf (Weg „Spielmodus ändern“)', () => {
  it.each([
    { person: 'Olli', rolle: 'Turnierleitung (Eigentümer)', role: 'owner' },
    { person: 'Maria', rolle: 'Co-Admin', role: 'co-admin' },
  ])('@TM-011:teil $person ($rolle): „Spielmodus ändern“ wird angeboten', async ({ role: r }) => {
    role.current = r;
    await openSettings(hallencup('scheduled'));
    expect(formButton()).toBeInTheDocument();
  });

  it.each([
    { person: 'Tom', rolle: 'Helfer', role: 'collaborator' },
    { person: 'Tom (Helfer-Zugang)', rolle: 'Helfer ohne Konto', role: 'helper' },
    { person: 'Zuschauerin', rolle: 'Zuschauer', role: 'viewer' },
  ])('@TM-011:teil Gegenbeispiel $person ($rolle): die App bietet „Spielmodus ändern“ nicht an', async ({ role: r }) => {
    role.current = r;
    await openSettings(hallencup('scheduled'));
    expect(formButton()).not.toBeInTheDocument();
  });

  it.fails.each([
    { person: 'Olli', role: 'owner' },
    { person: 'Maria', role: 'co-admin' },
  ])('@TM-011 C-HERKUNFT-PLATZ-OHNE-BEDIENUNG $person kann die Herkunft der Gastseite von Halbfinale 1 ändern', async ({ role: r }) => {
    role.current = r;
    await openSettings(hallencup('scheduled'));
    expect(herkunftControl()).toBeInTheDocument();
  });
});

describe('Nach dem ersten Anpfiff', () => {
  it.each<Status>(['running', 'finished'])(
    '@TM-014:teil Stand „erstes Spiel angepfiffen“ (%s): die App bietet das Neu-Erzeugen über den Assistenten nicht an',
    async (first) => {
      role.current = 'owner';
      await openSettings(hallencup(first));
      for (const name of ['Teams bearbeiten', 'Spielmodus ändern', 'Gruppen & Felder']) {
        expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
      }
    },
  );

  it('@TM-014:teil Gegenbeispiel: vor dem ersten Anpfiff bietet die App das Neu-Erzeugen über den Assistenten an', async () => {
    role.current = 'owner';
    await openSettings(hallencup('scheduled'));
    for (const name of ['Teams bearbeiten', 'Spielmodus ändern', 'Gruppen & Felder']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
  });

  // Gast „Zweiter Gruppe B“ ist noch unbesetzt: die Herkunft müsste auch nach dem Anpfiff änderbar bleiben.
  it.fails('@TM-012 C-HERKUNFT-PLATZ-OHNE-BEDIENUNG nach dem ersten Anpfiff gelingt die Änderung der Herkunft der noch unbesetzten Gastseite', async () => {
    role.current = 'owner';
    await openSettings(hallencup('finished'));
    expect(herkunftControl()).toBeInTheDocument();
  });
});
