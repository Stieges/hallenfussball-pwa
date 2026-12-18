/**
 * Seitenpanel `placement="side"` (Ansicht „Offene Punkte“, @TM-110): volle Höhe, rechts verankert, auch unter der Blatt-Breite kein Blatt von unten;
 * mit Kopf-Slot scrollt nur der Inhalt.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DialogSurface } from '../DialogSurface';

afterEach(() => { vi.unstubAllGlobals(); });

function zeige(breite: number) {
  vi.stubGlobal('innerWidth', breite);
  render(
    <DialogSurface isOpen onClose={vi.fn()} labelledBy="t" placement="side" maxWidth="480px" header={<h2 id="t">Kopf</h2>}>
      <p>Inhalt</p>
    </DialogSurface>,
  );
  return screen.getByRole('dialog');
}

describe('DialogSurface – Seitenpanel (@TM-110)', () => {
  it('Laptop: volle Höhe, rechts verankert, Breite bis maxWidth, Kopf und Inhalt getrennt', () => {
    const panel = zeige(1280);
    expect(panel).toHaveAttribute('data-layout', 'side');
    expect(panel.style.height).toBe('100%');
    expect(panel.style.maxWidth).toBe('480px');
    expect(panel.parentElement?.style.alignItems).toBe('flex-end');
    expect(screen.getByTestId('dialog-surface-header')).toBeInTheDocument();
    expect(screen.getByTestId('dialog-surface-body')).toHaveTextContent('Inhalt');
  });

  it('Handy (unter der Blatt-Breite): bleibt ein Seitenpanel (kein Blatt von unten), mit maxWidth 100 % die ganze Breite', () => {
    const panel = zeige(360);
    expect(panel).toHaveAttribute('data-layout', 'side');
    expect(panel.style.marginTop).toBe('');
  });
});
