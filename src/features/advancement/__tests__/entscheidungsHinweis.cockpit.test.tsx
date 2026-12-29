/**
 * Cockpit: „Turnierleitung hat entschieden“ (hf-pt8f PR 5, T5; @TM-239, @TM-243): auch Helfer Tom (nur Leitungsrecht am
 * Spiel, ohne `manageLifecycle`) sieht den Satz vor dem Anpfiff, danach nicht; die Zeile „Nächstes“ trägt ihn nur am Laptop.
 */
import { describe, expect, it, vi } from 'vitest';
vi.unmock('i18next');
vi.unmock('react-i18next');
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { emptyOutboxStatus } from '../../../core/match/client/outboxTypes';

const env = vi.hoisted(() => ({ rights: new Set<string>(['leadMatches']) }));
vi.mock('../../auth/hooks/useCan', () => ({
  useCanState: (permission: string) => ({ allowed: env.rights.has(permission), isLoading: false }),
  useCan: (permission: string) => env.rights.has(permission),
}));
vi.mock('../../../core/contexts/RepositoryContext', () => ({ useRepositories: () => ({ tournamentRepository: {} }) }));
vi.mock('../../collaboration', () => ({ AwaitingServerCopyLine: () => null }));
vi.mock('../../hallenton/ui/CockpitHallHinweis', () => ({ CockpitHallHinweis: () => null }));
vi.mock('../../../components/live-cockpit/areas/WiederOffenHinweis', () => ({ WiederOffenHinweis: () => null }));

import { initRealDeI18n } from '../../../test/realDeI18n';
import { teamSlot } from '../../../core/models/matchSlot';
import { ADV, resultOfHf1 } from '../../../test/advancementKit';
import { bothAbsentTournament, patchMatch } from '../../../test/advancementUiKit';
import { CockpitKopfStreifen } from '../../../components/live-cockpit/areas/CockpitKopfStreifen';
import { NextMatchArea } from '../../../components/live-cockpit/areas/NextMatchArea';
import type { CockpitZustand } from '../../../components/live-cockpit/model/cockpitPhase';
import { AdvancementProvider } from '../AdvancementProvider';

await initRealDeI18n();

const SATZ = 'Turnierleitung hat entschieden';
const turnier = () => patchMatch(bothAbsentTournament({ advanceTeamId: ADV.berg }), ADV.finale, { slotA: teamSlot(ADV.berg, resultOfHf1('winner')) });

function zeige(zustand: CockpitZustand, layout: 'daumen' | 'breit' = 'breit', matchId: string = ADV.finale) {
  return render(
    <MemoryRouter>
      <AdvancementProvider tournament={turnier()} reload={async () => undefined}>
        <CockpitKopfStreifen tournamentId="T-adv" matchId={matchId} feldId="field-1" zustand={zustand} verdeckt={false} readOnly={false}
          fremdGesteuert={false} outboxStatus={emptyOutboxStatus()} onOutboxReload={vi.fn()} nurZusehen={null} />
        <NextMatchArea
          naechstes={{ id: ADV.finale, number: 14, phaseLabel: 'Finale', scheduledKickoff: '15:40', fieldId: 'field-1', homeTeam: { id: ADV.berg, name: 'DJK Berg' }, awayTeam: { id: ADV.sued, name: 'SV Süd' }, farben: { home: null, away: null } }}
          phase={{ zustand: 'laeuft', abschnittArt: 'regulaer', abschnitt: 1, abschnitte: 2, letzterAbschnitt: false }} restSpielMs={600_000} layout={layout}
        />
      </AdvancementProvider>
    </MemoryRouter>,
  );
}

describe('@TM-239 Toms Cockpit', () => {
  it('vor dem Anpfiff steht der Satz im Kopfstreifen und am Laptop in der Zeile „Nächstes“, ohne Grund', () => {
    zeige('vorAnpfiff');
    expect(screen.getByTestId('cockpit-entscheidung').textContent).toBe(SATZ);
    expect(screen.getByTestId('cockpit-naechstes-entscheidung').textContent).toBe(SATZ);
    expect(document.body.textContent).not.toContain('Los');
  });

  it('@TM-243 läuft das Spiel, steht der Satz nicht mehr im Kopfstreifen', () => {
    zeige('laeuft');
    expect(screen.queryByTestId('cockpit-entscheidung')).toBeNull();
  });

  it('ein Spiel ohne Festlegung bekommt ihn nicht', () => {
    zeige('vorAnpfiff', 'breit', ADV.platz5);
    expect(screen.queryByTestId('cockpit-entscheidung')).toBeNull();
  });

  it('am Handy bleibt die Zeile „Nächstes“ ohne den Satz', () => {
    zeige('vorAnpfiff', 'daumen');
    expect(screen.queryByTestId('cockpit-naechstes-entscheidung')).toBeNull();
  });
});
