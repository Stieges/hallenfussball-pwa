/**
 * @ZP-118 Bearbeiten-Modus am PC (Bilder zum Szenario): deutscher Umschalter „Raster“, die Tasten der Rückfrage
 * „Konflikte gefunden“ aus dem Dialog-Baustein.
 */
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { createRealI18n } from '../../../test/realI18n';
import { ScheduleConflictDialog } from '../components/ScheduleConflictDialog';

vi.unmock('i18next');

const konflikt = { id: 'c1', type: 'field_overlap', severity: 'error', message: 'Feld 1 hat zwei überlappende Spiele', matchIds: ['m1', 'm2'] } as const;

describe('@ZP-118 Rückfrage „Konflikte gefunden“', () => {
  it('beide Tasten stehen im Dialog-Baustein, „Trotzdem speichern“ als Haupttaste zuletzt; jede tut das Ihre', () => {
    const onBack = vi.fn();
    const onSaveAnyway = vi.fn();
    render(<ScheduleConflictDialog isOpen critical={[{ ...konflikt, matchIds: [...konflikt.matchIds] }]} warnings={[]} onBack={onBack} onSaveAnyway={onSaveAnyway} />);
    const tasten = within(screen.getByTestId('schedule-conflict-actions')).getAllByRole('button');
    expect(tasten.map((t) => t.dataset.testid)).toEqual(['confirm-dialog-cancel', 'confirm-dialog-confirm']);
    expect(tasten[1]).toHaveAttribute('data-primary');
    fireEvent.click(tasten[0]);
    fireEvent.click(tasten[1]);
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onSaveAnyway).toHaveBeenCalledTimes(1);
  });

  it('nur Warnungen: Haupttaste in der Warnfarbe wie bei den übrigen Rückfragen; kritisch: Gefahr-Farbe', () => {
    const haupttaste = (kritisch: boolean) => {
      const { unmount } = render(<ScheduleConflictDialog isOpen critical={kritisch ? [{ ...konflikt, matchIds: [...konflikt.matchIds] }] : []} warnings={kritisch ? [] : [{ ...konflikt, severity: 'warning', matchIds: [...konflikt.matchIds] }]} onBack={vi.fn()} onSaveAnyway={vi.fn()} />);
      const farbe = screen.getByTestId('confirm-dialog-confirm').style.background;
      unmount();
      return farbe;
    };
    expect(haupttaste(false)).toBe('var(--color-warning-solid)');
    expect(haupttaste(true)).toBe('var(--color-error)');
  });

  it('Gegenbeispiel: geschlossen gibt es keinen Dialog', () => {
    render(<ScheduleConflictDialog isOpen={false} critical={[]} warnings={[]} onBack={vi.fn()} onSaveAnyway={vi.fn()} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('@ZP-118 Umschalter der Ansicht', () => {
  it.each([['de', 'Raster'], ['en', 'Grid']] as const)('%s: „%s“', async (lng, wort) => {
    const i18n = await createRealI18n(lng);
    expect(i18n.t('tournament:toolbar.viewGrid')).toBe(wort);
  });
});
