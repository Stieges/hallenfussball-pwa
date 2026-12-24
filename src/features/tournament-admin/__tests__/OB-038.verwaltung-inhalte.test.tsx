/**
 * @OB-038, Beispiele aus docs/anforderungen/2026-10-02_oberflaeche.md:
 * „die Überschrift eines Abschnitts in einer Verwaltungsseite → nur das Wort, ohne Symbol; rechts der gezeichnete Winkel zum Auf- und
 * Zuklappen“, „die Überschrift eines gesperrten Abschnitts (Struktur-Info) → ein gezeichnetes Schloss vor dem Wort“ und je Verwaltungsseite
 * „dort steht kein Emoji und kein Textzeichen als Symbolersatz“.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import i18n from 'i18next';
import deHallenton from '../../../i18n/locales/de/hallenton.json';
import type { ReactElement } from 'react';
import type { Tournament } from '../../../types/tournament';
import { hallencupOstGespielt } from '../../../core/models/__fixtures__/hallencupOstGespielt';

vi.unmock('i18next');
vi.unmock('react-i18next');

vi.mock('../../auth/hooks/useMyTournamentRole', () => ({ useMyTournamentRole: () => ({ role: 'owner', isLoading: false }) }));
vi.mock('../../auth/hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: true, isGuest: false, user: { id: 'olli' } }) }));
vi.mock('../../auth/hooks/useTournamentMembers', () => ({
  useTournamentMembers: () => ({
    members: [], isLoading: false,
    myMembership: { id: 'm1', userId: 'olli', tournamentId: 'x', role: 'owner', teamIds: [], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  }),
}));
const stand = vi.hoisted<{ turnier: unknown }>(() => ({ turnier: null }));
vi.mock('../../../hooks/useTournamentManager', () => ({
  useTournamentManager: () => ({
    tournament: stand.turnier, handleTournamentUpdate: vi.fn(), applyRemote: vi.fn(), scheduleService: null, loadingError: null, reload: vi.fn(),
  }),
}));
vi.mock('../../../hooks/useBreakpoint', () => ({
  useBreakpoint: () => ({ isMobile: false, isTablet: false, isDesktop: true }),
  useIsMobile: () => false,
}));
vi.mock('../components/AdminSidebar', () => ({ AdminSidebar: () => null }));

import { initRealDeI18n } from '../../../test/realDeI18n';
import { ToastProvider } from '../../../components/ui/Toast';
import { RepositoryProvider } from '../../../core/contexts/RepositoryContext';
import { Icons } from '../../../components/ui/Icons';
import { cssVars } from '../../../design-tokens';
import { OHNE_EMOJI } from '../../../test/symbolText';
import { CollapsibleSection } from '../categories/shared/CollapsibleSection';
import { TournamentAdminCenter } from '../TournamentAdminCenter';

await initRealDeI18n();
i18n.addResourceBundle('de', 'hallenton', deHallenton);
beforeEach(async () => { await i18n.changeLanguage('de'); });

/** Textzeichen, die als Symbol dienten; „×“ und Pfeile stehen auch in Fließtext und bleiben erlaubt. */
const ERSATZ = /[✓✔✕✖✗✘▼▲▾▴▶●○◉⋮⚠ℹ✉]/u;

const soll = (zeichnung: ReactElement): string => {
  const huelle = document.createElement('div');
  huelle.innerHTML = renderToStaticMarkup(zeichnung);
  return huelle.querySelector('svg')!.innerHTML;
};

describe('@OB-038 Überschrift eines Abschnitts in einer Verwaltungsseite', () => {
  it('nur das Wort; rechts der gezeichnete Winkel: zu = nach unten, auf = nach oben', () => {
    render(<CollapsibleSection title="Stammdaten"><p>Inhalt</p></CollapsibleSection>);
    const kopf = screen.getByRole('button', { name: 'Stammdaten' });
    expect(kopf.textContent).toBe('Stammdaten');
    expect(kopf.querySelectorAll('svg')).toHaveLength(1);
    expect(kopf.lastElementChild!.querySelector('svg')!.innerHTML).toBe(soll(<Icons.ChevronDown />));
    fireEvent.click(kopf);
    expect(kopf).toHaveAttribute('aria-expanded', 'true');
    expect(kopf.querySelectorAll('svg')).toHaveLength(1);
    expect(kopf.lastElementChild!.querySelector('svg')!.innerHTML).toBe(soll(<Icons.ChevronUp />));
    fireEvent.click(kopf);
    expect(kopf.lastElementChild!.querySelector('svg')!.innerHTML).toBe(soll(<Icons.ChevronDown />));
  });
});

function turnier(): Tournament {
  const t = hallencupOstGespielt();
  return {
    ...t,
    title: 'Hallencup Ost',
    ageClass: 'U11',
    location: { name: 'Sporthalle Ost' },
    status: 'published',
    publishedAt: '2026-11-20T08:00:00.000Z',
    sponsors: [
      { id: 's1', name: 'Bäckerei Muster', tier: 'gold', createdAt: '2026-11-01T00:00:00.000Z' },
      { id: 's2', name: 'Autohaus Muster', tier: 'silver', createdAt: '2026-11-01T00:00:00.000Z' },
    ],
  } as Tournament;
}

function seite(kategorie: string): HTMLElement {
  stand.turnier = turnier();
  return render(
    <MemoryRouter><RepositoryProvider user={null}><ToastProvider>
      <TournamentAdminCenter tournamentId="hallencup-ost" initialCategory={kategorie} onBackToTournament={vi.fn()} />
    </ToastProvider></RepositoryProvider></MemoryRouter>,
  ).container;
}

/** „Ort und Kontakt“ teilt seine Formulare mit dem Assistenten (außerhalb dieses Pakets) und bleibt zu. */
async function oeffneAlle(container: HTMLElement): Promise<void> {
  await screen.findByRole('heading', { level: 1 }, { timeout: 60000 });
  for (const kopf of container.querySelectorAll<HTMLElement>('[role="button"][aria-expanded="false"]')) {
    if (!/^(Ort & Kontakt|Location & Contact)$/.test(kopf.textContent ?? '')) { fireEvent.click(kopf); }
  }
}

const SEITEN = ['dashboard', 'activity-log', 'exports', 'team-helpers', 'sponsors', 'settings', 'match-cockpit', 'hallenton', 'visibility', 'metadata', 'danger-zone'];

/** Fundstellen mit etwas Umfeld, damit eine rote Meldung die Stelle nennt. */
const treffer = (): string[] => [OHNE_EMOJI, ERSATZ].flatMap((muster) => {
  const kopie = document.body.cloneNode(true) as HTMLElement;
  // „Anleitung“ im Hallenton nutzt den Abschnittskopf, den auch Assistent und Startseite tragen (außerhalb dieses Pakets)
  kopie.querySelector('[data-testid="hallenton-anleitung"] [role="button"] > [aria-hidden="true"]:last-child')?.remove();
  const text = kopie.textContent ?? '';
  const stelle = text.search(muster);
  return stelle < 0 ? [] : [text.slice(Math.max(0, stelle - 40), stelle + 20)];
});

describe('@OB-038 je Verwaltungsseite kein Emoji und kein Textzeichen als Symbol', { timeout: 90000 }, () => {
  it.each(SEITEN)('%s', async (kategorie) => {
    const container = seite(kategorie);
    await oeffneAlle(container);
    expect(treffer()).toEqual([]);
    for (const kopf of container.querySelectorAll('[role="button"][aria-expanded]:not([data-testid="hallenton-anleitung"] *)')) {
      expect(kopf.querySelector('svg'), kopf.textContent ?? '').not.toBeNull();
    }
    cleanup();
  });

  it('Sponsoren: auch im Formular zum Anlegen kein Emoji, Zeilentasten gezeichnet und mit Namen', async () => {
    seite('sponsors');
    const aendern = await screen.findByRole('button', { name: /Bäckerei Muster.*bearbeiten/i }, { timeout: 60000 });
    expect(aendern.querySelector('svg')).not.toBeNull();
    expect(screen.getByRole('button', { name: /Bäckerei Muster.*löschen/i }).querySelector('svg')).not.toBeNull();
    fireEvent.click(aendern);
    expect(document.body.textContent).not.toMatch(OHNE_EMOJI);
    expect(document.body.textContent).not.toMatch(ERSATZ);
  });
});

describe('@OB-038 Überschrift eines gesperrten Abschnitts', { timeout: 90000 }, () => {
  it('Struktur-Info: gezeichnetes Schloss vor dem Wort, die übrigen Abschnitte ohne Symbol', async () => {
    seite('metadata');
    const gesperrt = await screen.findByRole('button', { name: 'Struktur-Info (gesperrt)' }, { timeout: 60000 });
    const symbole = gesperrt.querySelectorAll('svg');
    expect(symbole).toHaveLength(2);
    expect(symbole[0].innerHTML).toBe(soll(<Icons.Lock />));
    expect(symbole[0].getAttribute('viewBox')).toBe('0 0 24 24');
    expect(symbole[0].getAttribute('stroke-width')).toBe('2');
    expect(symbole[0].getAttribute('aria-hidden')).toBe('true');
    expect(gesperrt.textContent).toBe('Struktur-Info (gesperrt)');
    expect(screen.getByRole('button', { name: 'Stammdaten' }).querySelectorAll('svg')).toHaveLength(1);
  });
});

describe('@OB-038 „ein älteres, dicker gezeichnetes Symbol neben einem neuen → beide gleich dick, auf demselben Raster“', () => {
  it.each(['Share', 'Check', 'Restore'] as const)('%s: 24er-Raster, Strich 2', (name) => {
    const Symbol = Icons[name];
    const svg = render(<Symbol />).container.querySelector('svg')!;
    expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(svg.getAttribute('stroke-width')).toBe('2');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    cleanup();
  });
});

describe('@OB-038 Symbol dort, wo es Halt gibt, ohne dass etwas springt', { timeout: 90000 }, () => {
  it('„Gespeichert“: das Zeichen ist 16 groß und macht die Kopfzeile nicht höher', async () => {
    seite('metadata');
    const marke = await screen.findByText('Gespeichert', {}, { timeout: 60000 });
    expect(marke.querySelector('svg')!.getAttribute('width')).toBe('16');
  });

  it('Sponsor ohne Logo: im Feld steht ein gedämpftes Bild-Zeichen', async () => {
    seite('sponsors');
    await screen.findByRole('button', { name: /Bäckerei Muster.*bearbeiten/i }, { timeout: 60000 });
    const leer = screen.getAllByTestId('sponsor-ohne-logo');
    expect(leer).toHaveLength(2);
    expect(leer[0].querySelector('svg')!.innerHTML).toBe(soll(<Icons.Image color={cssVars.colors.textMuted} />));
    expect(leer[0].querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('Felder: die Stift-Taste nennt das Feld', async () => {
    const container = seite('settings');
    await oeffneAlle(container);
    expect(screen.getByRole('button', { name: /^Bezeichnung bearbeiten: / })).toBeInTheDocument();
  });

  it('„Neuen Code generieren“ und „Public View öffnen“: mindestens das Tipp-Maß hoch', async () => {
    seite('visibility');
    for (const name of ['Neuen Code generieren', 'Public View öffnen']) {
      const taste = await screen.findByRole('button', { name }, { timeout: 60000 });
      expect(taste.style.minHeight, name).toBe(cssVars.touchTargets.minimum);
    }
  });
});
