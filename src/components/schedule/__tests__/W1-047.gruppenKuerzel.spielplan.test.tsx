/** @W1-047 Spielplan: bei jedem Gruppenspiel ist „Gruppe Nord“ von „Gruppe Süd“ zu unterscheiden, nirgends „Gruppe GR“. */
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');
import { initRealDeI18n } from '../../../test/realDeI18n';
await initRealDeI18n();

import { generateFullSchedule } from '../../../core/generators';
import { hallencupTournament } from '../../../lib/pdf/__tests__/pdfFixture';
import { GroupStageSchedule } from '../GroupStageSchedule';

vi.mock('../../../hooks/useLiveMatches', () => ({ useLiveMatches: () => ({ liveMatches: new Map() }) }));

const groups = [{ id: 'A', customName: 'Gruppe Nord' }, { id: 'B', customName: 'Gruppe Süd' }];
const tournament = hallencupTournament({ groups });
const matches = generateFullSchedule(tournament, 'de').allMatches.filter((m) => m.phase === 'groupStage');

describe('@W1-047 Spielplan', () => {
  it('zeigt je Gruppenspiel „NO“ oder „SÜ“, nirgends „GR“', () => {
    const { container } = render(<GroupStageSchedule matches={matches} hasGroups tournament={{ teams: tournament.teams, groups }} editable={false} />);
    const text = container.textContent ?? '';
    expect(text).not.toMatch(/GR(?![a-zäöü])/);
    expect(text).toContain('NO');
    expect(text).toContain('SÜ');
  });
});
