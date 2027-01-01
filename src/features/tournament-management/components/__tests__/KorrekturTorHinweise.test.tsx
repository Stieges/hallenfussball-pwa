/** @EK-074, @EK-076: die Hinweise der Grund-Rückfrage passen zur gewählten Folge (hf-9ld9). */
import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');

import { initRealDeI18n } from '../../../../test/realDeI18n';
import { KorrekturTorHinweise } from '../KorrekturTorHinweise';
import type { TorHinweis } from '../../hooks/scheduleCorrectionTore';

await initRealDeI18n();

const team: TorHinweis = {
  teamId: 'n', teamName: 'FC Nord', entfaellt: [], ohneNummerEntfaellt: 1,
  zaehltWieder: [{ id: 'a', nummer: 9, eigentor: false, schuetzenTeam: 'FC Nord' }],
};

function Huelle() {
  const [stattdessen, setStattdessen] = useState<string[]>([]);
  return <KorrekturTorHinweise tore={[team]} stattdessen={stattdessen} onToggle={(id) => setStattdessen((s) => (s.includes(id) ? [] : [id]))} />;
}

describe('@EK-074 „Stattdessen Tor ohne Nummer“', () => {
  it('@EK-076 der Satz „1 Tor ohne Nummer entfällt“ steht dann nicht mehr da und kommt beim Abwählen zurück', () => {
    render(<Huelle />);
    expect(screen.getByTestId('result-entry-goal-missing')).toHaveTextContent('1 Tor ohne Nummer entfällt');
    fireEvent.click(screen.getByTestId('result-entry-goal-instead'));
    expect(screen.queryByTestId('result-entry-goal-missing')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('result-entry-goal-instead'));
    expect(screen.getByTestId('result-entry-goal-missing')).toBeInTheDocument();
  });
});
