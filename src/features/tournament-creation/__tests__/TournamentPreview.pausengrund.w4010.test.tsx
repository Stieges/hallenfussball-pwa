/**
 * @W4-010: Die Vorschau beim Anlegen (Turnierleitung) zeigt die eingeschobene Pause mit Grund.
 */
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';

const displayProps = vi.hoisted((): { current: Record<string, unknown> } => ({ current: {} }));
vi.mock('../../../components/ScheduleDisplay', () => ({ ScheduleDisplay: (props: Record<string, unknown>) => { displayProps.current = props; return null; } }));

import { hallencupSchedule, hallencupTournament } from '../../../lib/pdf/__tests__/pdfFixture';
import { TournamentPreview } from '../TournamentPreview';

describe('@W4-010:teil Vorschau im Assistenten', () => {
  it('gibt dem Spielplan den Grund der Pause mit', () => {
    const tournament = hallencupTournament({ isPublic: false, shareCode: undefined });
    render(<TournamentPreview tournament={tournament} schedule={hallencupSchedule(tournament)} onEdit={() => undefined} onPublish={() => undefined} />);

    expect(displayProps.current.showRestReason).toBe(true);
  });
});
