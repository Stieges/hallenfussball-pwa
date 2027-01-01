/**
 * @OB-084 Die untere Navigation der Startseite ist deckend (Befund C-STARTSEITE-NAV-DURCHSCHEINEND): `surface` ist im dunklen Thema
 * nur 5 % Weiß, Kartentext schien durch. Der aktive Reiter ist nicht nur an der Farbe zu erkennen (Strich oben, `aria-current`).
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { cssVars } from '../../../design-tokens';
import { DashboardNav } from '../DashboardNav';

const mobil = vi.hoisted(() => ({ wert: true }));
vi.mock('../../../hooks/useIsMobile', () => ({ useIsMobile: () => mobil.wert }));

const zeige = () => render(<MemoryRouter initialEntries={['/']}><DashboardNav trashedCount={2} /></MemoryRouter>);

describe('@OB-084 DashboardNav der Startseite', () => {
  it('@OB-084 die Leiste hat eine deckende Fläche (surfaceSolid), nie die halbdurchsichtige surface', () => {
    mobil.wert = true;
    zeige();
    const leiste = screen.getByTestId('dashboard-bottom-nav');
    expect(leiste.style.background).toBe(cssVars.colors.surfaceSolid);
    expect(leiste.style.background).not.toBe(cssVars.colors.surface);
  });

  it('@OB-084 der aktive Reiter trägt Strich oben und aria-current, die anderen nicht', () => {
    mobil.wert = true;
    zeige();
    const aktiv = screen.getByTestId('nav-tab-turniere');
    const andere = screen.getByTestId('nav-tab-archiv');
    expect(aktiv).toHaveAttribute('aria-current', 'page');
    expect(andere).not.toHaveAttribute('aria-current');
    expect(aktiv.style.borderTop).toContain(cssVars.colors.primary);
    expect(andere.style.borderTop).toContain('transparent');
  });

  it('@OB-084 das Zahl-Abzeichen hat den Rand in der Farbe der Leiste und die Schrift passend zur Fläche', () => {
    mobil.wert = true;
    zeige();
    const abzeichen = screen.getByTestId('nav-badge');
    expect(abzeichen.style.border).toContain(cssVars.colors.surfaceSolid);
    expect(abzeichen.style.color).toBe(cssVars.colors.onPrimary);
  });

  it('@OB-084 Abzeichen am PC (Reiterleiste): Schrift deckend, nicht die durchsichtige surface', () => {
    mobil.wert = false;
    zeige();
    expect(screen.getByTestId('nav-badge').style.color).toBe(cssVars.colors.surfaceSolid);
  });
});
