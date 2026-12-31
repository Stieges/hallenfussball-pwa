/**
 * @FU-155 + @LZ-007/@LZ-008: Reicht das Öffnen den Stand des Servers nach, wechselt die Karte „Turnierstand“ auf „Alles entschieden“.
 * „Turnier abschließen“ bleibt dabei dasselbe Element (gleiche Handlung), damit ein Tipp nicht verloren geht, wenn der Wechsel
 * zwischen Drücken und Loslassen fällt.
 */
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { FinishSectionCards, type FinishSectionCardsProps } from '../FinishSectionCards';

const basis: FinishSectionCardsProps = {
  suggest: false, facts: { played: 14, total: 16 } as FinishSectionCardsProps['facts'], openReviews: 0, lateSince: null, onOpen: () => undefined,
};

describe('@FU-155 „Turnier abschließen“ beim Kartenwechsel', () => {
  it.each([
    ['Turnierstand → Alles entschieden', { suggest: false }, { suggest: true }],
    ['mit offenen Prüfungen → Alles entschieden', { suggest: false, openReviews: 2 }, { suggest: true, openReviews: 0 }],
    ['Alles entschieden → Turnierstand', { suggest: true }, { suggest: false, openReviews: 1 }],
  ])('%s: gleiches Element, der Tipp kommt an', (_name, vorher, nachher) => {
    const onOpen = vi.fn();
    const { rerender } = render(<FinishSectionCards {...basis} {...vorher} onOpen={onOpen} />);
    const taste = screen.getByTestId('tournament-finish-open');
    fireEvent.mouseDown(taste);

    rerender(<FinishSectionCards {...basis} {...nachher} onOpen={onOpen} />);
    fireEvent.mouseUp(taste);
    fireEvent.click(taste);

    expect(screen.getByTestId('tournament-finish-open')).toBe(taste);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
