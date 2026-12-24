/**
 * @OB-038, Beispiel „‚Spiel leiten‘ im Arbeitsplatz und den Reiter ‚Live‘ am Handy → eine Pfeife; das Dreieck steht nur fürs Anpfeifen,
 * Weiterspielen und Abspielen“.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import type { ReactElement } from 'react';
import { BottomNavigation } from '../../../components/ui/BottomNavigation';
import { MatchIcons } from '../../../components/ui/IconsMatch';
import { Icons } from '../../../components/ui/Icons';
import { SchmalePhasenLeiste } from '../SchmalePhasenLeiste';

const soll = (zeichnung: ReactElement): string => {
  const huelle = document.createElement('div');
  huelle.innerHTML = renderToStaticMarkup(zeichnung);
  return huelle.querySelector('svg')!.innerHTML;
};
const zeichnung = (testId: string): string => screen.getByTestId(testId).querySelector('svg')!.innerHTML;

describe('@OB-038 Pfeife statt Dreieck', () => {
  it('„Spiel leiten“ im Arbeitsplatz (schmale Leiste): Pfeife, kein Dreieck', () => {
    render(<MemoryRouter><SchmalePhasenLeiste turnierId="hallencup-ost" /></MemoryRouter>);
    expect(zeichnung('schmal-punkt-spielLeiten')).toBe(soll(<MatchIcons.Whistle />));
    expect(zeichnung('schmal-punkt-spielLeiten')).not.toBe(soll(<Icons.Play />));
  });

  it('Reiter „Live“ am Handy: Pfeife vor dem Wort, kein Dreieck', () => {
    render(<BottomNavigation activeTab="management" onTabChange={() => undefined} />);
    const reiter = screen.getByTestId('bottom-nav-management');
    expect(reiter).toHaveTextContent('Live');
    expect(zeichnung('bottom-nav-management')).toBe(soll(<MatchIcons.Whistle />));
    expect(reiter.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });
});
