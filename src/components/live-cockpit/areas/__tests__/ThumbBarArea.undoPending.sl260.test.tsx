/**
 * PR-7 (@SL-260): solange „Rückgängig“ auf das Speichern wartet, steht „wird zurückgenommen …“ in der Leiste
 * (`match-undo-pending`); sonst nicht. Ebene `[App]`, Handy (daumen) und Laptop (breit).
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.unmock('i18next');
vi.unmock('react-i18next');

import { initRealDeI18n } from '../../../../test/realDeI18n';
import { ThumbBarArea, type ThumbBarAreaProps } from '../ThumbBarArea';

await initRealDeI18n();

const phase = { zustand: 'laeuft', abschnittArt: 'regulaer', abschnitt: 1, abschnitte: 2, letzterAbschnitt: false } as const;
const controls = (undoPending: boolean) => ({
  onStart: vi.fn(), onPauseResume: vi.fn(), onFinish: vi.fn(), onEventLog: vi.fn(), onMore: vi.fn(), onUndo: vi.fn(), canUndo: true, undoPending,
}) as unknown as ThumbBarAreaProps['controls'];

function zeige(layout: 'daumen' | 'breit', undoPending: boolean) {
  render(<ThumbBarArea phase={phase} layout={layout} kannSteuern istLeitung fieldName="Feld 1" controls={controls(undoPending)} onWeiterNaechstes={vi.fn()} />);
}

describe('@SL-260 [App] Leiste zeigt „wird zurückgenommen …“', () => {
  it.each(['daumen', 'breit'] as const)('Layout %s: mit wartendem Rückgängig steht der Zustand da', (layout) => {
    zeige(layout, true);
    expect(screen.getByTestId('match-undo-pending')).toHaveTextContent('wird zurückgenommen …');
  });

  it('Gegenbeispiel: ohne wartendes Rückgängig steht er nicht da', () => {
    zeige('daumen', false);
    expect(screen.queryByTestId('match-undo-pending')).not.toBeInTheDocument();
  });
});
