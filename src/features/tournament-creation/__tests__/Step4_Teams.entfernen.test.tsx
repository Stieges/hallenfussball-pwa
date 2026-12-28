/** Assistent: „Team entfernen“ bei einem Team der Finalrunde (@ET-073, gleiche Regel wie im Reiter „Teams“). */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { H, RECORD_KO, hallencup } from '../../../core/standings/finalStandings/__tests__/hallencupKit';
import { Step4_Teams } from '../Step4_Teams';

function setup() {
  const onRemoveTeam = vi.fn();
  render(
    <Step4_Teams
      formData={hallencup({ ko: RECORD_KO })}
      onUpdate={vi.fn()}
      onAddTeam={vi.fn()}
      onRemoveTeam={onRemoveTeam}
      onUpdateTeam={vi.fn()}
    />,
  );
  return { user: userEvent.setup(), onRemoveTeam };
}

describe('@ET-073 im Assistenten', () => {
  it('Finalist: nicht entfernt, die App sagt warum', async () => {
    const { user, onRemoveTeam } = setup();
    await user.click(screen.getByTestId(`wizard-remove-team-${H.nord}`));

    expect(screen.getByTestId('team-removal-blocked-dialog')).toHaveTextContent('teams.removalBlocked.done');
    expect(onRemoveTeam).not.toHaveBeenCalled();
  });

  it('@ET-074 Gruppen-Ausgeschiedene: wird entfernt', async () => {
    const { user, onRemoveTeam } = setup();
    await user.click(screen.getByTestId(`wizard-remove-team-${H.west}`));

    expect(onRemoveTeam).toHaveBeenCalledWith(H.west);
    expect(screen.queryByTestId('team-removal-blocked-dialog')).not.toBeInTheDocument();
  });
});
