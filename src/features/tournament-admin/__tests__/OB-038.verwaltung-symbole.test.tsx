/**
 * @OB-038, aus den Beispielen: „das Menü der Verwaltung (Seitenleiste und Liste am Handy) → je Bereich ein gezeichnetes Symbol vor
 * dem Wort, kein buntes Bildzeichen“, „den Seitenkopf eines Bereichs der Verwaltung → dasselbe Symbol wie im Menü“,
 * „den Punkt ‚Gefahrenbereich‘ → ein Warndreieck in der Gefahr-Farbe, nicht das Zeichen für ‚Neu laden‘“.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactElement } from 'react';
import { AdminSidebar } from '../components/AdminSidebar';
import { AdminMobileHub } from '../components/AdminMobileHub';
import { AdminCategoryIcon } from '../components/AdminCategoryIcon';
import { Icons } from '../../../components/ui/Icons';
import { MatchIcons } from '../../../components/ui/IconsMatch';
import { cssVars } from '../../../design-tokens';
import { OHNE_EMOJI, OHNE_SYMBOLERSATZ } from '../../../test/symbolText';
import type { AdminCategoryId } from '../types/admin.types';

/** Zuordnung aus dem freigegebenen Symbol-Blatt (ein Symbol je Bereich), Name im Menü am Computer. */
const BEREICHE: ReadonlyArray<[AdminCategoryId, string, ReactElement]> = [
  ['dashboard', 'Dashboard', <Icons.LayoutDashboard />],
  ['activity-log', 'Activity Log', <Icons.History />],
  ['exports', 'Exporte', <Icons.FileDown />],
  ['team-helpers', 'Team & Helfer', <Icons.Users />],
  ['sponsors', 'Sponsoren', <Icons.Handshake />],
  ['settings', 'Turnier-Einstellungen', <Icons.Settings />],
  ['match-cockpit', 'Match Cockpit', <MatchIcons.Whistle />],
  ['hallenton', 'Hallenton', <Icons.Speaker />],
  ['visibility', 'Sichtbarkeit', <Icons.Eye />],
  ['metadata', 'Meta-Daten', <Icons.FilePen />],
  ['danger-zone', 'Gefahrenbereich', <Icons.AlertTriangle />],
];

const formen = (svg: Element | null): string => svg?.innerHTML ?? '';
const soll = (zeichnung: ReactElement): string => {
  const huelle = document.createElement('div');
  huelle.innerHTML = renderToStaticMarkup(zeichnung);
  return formen(huelle.querySelector('svg'));
};

const menues = [
  ['Seitenleiste', () => <AdminSidebar activeCategory="dashboard" onNavigate={vi.fn()} onBackToTournament={vi.fn()} />],
  ['Liste am Handy', () => <AdminMobileHub onNavigate={vi.fn()} onBackToTournament={vi.fn()} />],
] as const;

describe.each(menues)('@OB-038 Menü der Verwaltung: %s', (_name, menue) => {
  it.each(BEREICHE)('%s: ein gezeichnetes Symbol vor dem Wort, dasselbe wie im Seitenkopf', (id, _wort, zeichnung) => {
    render(menue());
    const symbol = screen.getByTestId(`admin-symbol-${id}`);
    const taste = symbol.closest('button')!;
    expect(formen(symbol.querySelector('svg'))).toBe(soll(zeichnung));
    expect(symbol).toHaveAttribute('aria-hidden', 'true');
    // vor dem Wort
    expect(taste.firstElementChild!.contains(symbol)).toBe(true);
    expect(taste.textContent).not.toMatch(OHNE_EMOJI);
    cleanup();
    const kopf = render(<AdminCategoryIcon id={id} />);
    expect(formen(kopf.container.querySelector('svg'))).toBe(soll(zeichnung));
  });

  it('enthält nirgends ein buntes Bildzeichen', () => {
    const { container } = render(menue());
    expect(container.textContent).not.toMatch(OHNE_EMOJI);
  });
});

describe('@OB-038 Symbole der Verwaltung: Regeln', () => {
  it('je Bereich eine eigene Zeichnung, alle im 24er-Raster mit Strich 2', () => {
    const zeichnungen = BEREICHE.map(([, , z]) => soll(z));
    expect(new Set(zeichnungen).size).toBe(BEREICHE.length);
    for (const [id] of BEREICHE) {
      const { container } = render(<AdminCategoryIcon id={id} />);
      const svg = container.querySelector('svg')!;
      expect(svg.getAttribute('viewBox'), id).toBe('0 0 24 24');
      expect(svg.getAttribute('stroke-width'), id).toBe('2');
      cleanup();
    }
  });

  it('Gefahrenbereich: Warndreieck in der Gefahr-Farbe, nicht das Zeichen für „Neu laden“; andere folgen der Textfarbe', () => {
    render(<><AdminCategoryIcon id="danger-zone" /><AdminCategoryIcon id="exports" /></>);
    const gefahr = screen.getByTestId('admin-symbol-danger-zone');
    expect(gefahr.style.color).toBe(cssVars.colors.error);
    expect(formen(gefahr.querySelector('svg'))).not.toBe(soll(<Icons.Refresh />));
    expect(screen.getByTestId('admin-symbol-exports').style.color).toBe('');
  });

  it('Zurück in Seitenleiste und Handy-Liste ist gezeichnet und hat einen Namen', () => {
    for (const [, menue] of menues) {
      render(menue());
      const zurueck = screen.getAllByRole('button')[0];
      expect(zurueck).toHaveAccessibleName(/.+/);
      expect(zurueck.textContent).not.toMatch(/←/);
      expect(zurueck.textContent).not.toMatch(OHNE_SYMBOLERSATZ);
      expect(formen(zurueck.querySelector('svg'))).toBe(soll(<Icons.ChevronLeft />));
      cleanup();
    }
  });
});
