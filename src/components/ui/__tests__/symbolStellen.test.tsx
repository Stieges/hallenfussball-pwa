/**
 * @OB-038 „kein Symbol sieht aus wie eine bekannte Aktion, die es nicht auslöst (drei Striche nur für ein Menü)“ samt den
 * Beispielen „Seitenkopf Statistik-Bericht → gezeichnetes Diagramm“ und „Link Impressum → gezeichnetes Dokument“. Geprüft wird jede
 * Stelle, an der bisher drei Striche standen, ohne ein Menü zu öffnen. (Der Seitenkopf steht in `StatisticsReport.test.tsx`.)
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactElement } from 'react';
import { RechtstexteSchmal } from '../../../features/arbeitsplatz/ArbeitsplatzRechtstexte';
import { SlideHeading } from '../../../features/monitor-display/components/SlideHeading';
import { FinalHeading } from '../../../features/monitor-display/slides/FinalHeading';
import { HostOpeningChoice } from '../../../features/tournament-creation/components/HostOpeningChoice';
import { MatchActionIcon } from '../../schedule/actionMenu/matchActionIcons';
import { Icons } from '../Icons';
import { BottomNavigation } from '../BottomNavigation';
import { PublicBottomNav } from '../PublicBottomNav';
import { erwarteBedeutungsSymbol } from '../../../test/symbolForm';

const nichts = (): void => undefined;
const FARBEN = { text: 'currentColor' } as never;

function symbolIn(element: ReactElement, testId: string): SVGSVGElement {
  render(<MemoryRouter>{element}</MemoryRouter>);
  const svg = screen.getByTestId(testId).querySelector('svg');
  expect(svg).not.toBeNull();
  return svg!;
}

/** Das Symbol der Taste, die dieses Wort trägt. */
function symbolNeben(wort: string): SVGSVGElement {
  const svg = screen.getByRole('button', { name: new RegExp(wort) }).querySelector('svg');
  expect(svg).not.toBeNull();
  return svg!;
}

describe('@OB-038 drei Striche nur für ein Menü', () => {
  it('Link „Impressum“ in der schmalen Leiste des Arbeitsplatzes: ein Dokument', () => {
    const svg = symbolIn(<RechtstexteSchmal />, 'schmal-recht-impressum');
    erwarteBedeutungsSymbol(svg);
    expect(svg).toHaveAttribute('data-icon', 'document');
  });

  it('Monitor, Überschrift „Nächste Spiele“', () => {
    erwarteBedeutungsSymbol(symbolIn(<SlideHeading icon="nextMatches" color="currentColor">Nächste Spiele</SlideHeading>, 'slide-heading'));
  });

  it('Monitor, Überschrift „Tabelle“: das Diagramm im selben Raster wie die Nachbarn', () => {
    const svg = symbolIn(<SlideHeading icon="standings" color="currentColor">Tabelle</SlideHeading>, 'slide-heading');
    erwarteBedeutungsSymbol(svg);
    expect(svg).toHaveAttribute('data-icon', 'chart');
  });

  it('Monitor, Überschrift „Torschützen“', () => {
    erwarteBedeutungsSymbol(symbolIn(<FinalHeading icon="scorers" title="Torschützen" subtitle="Cup" colors={FARBEN} />, 'monitor-final-heading'));
  });

  it('Assistent, Eröffnung „Beide beginnen als Heim“', () => {
    const summary = { openingChoice: true, mode: 'both-home', teams: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }] } as never;
    erwarteBedeutungsSymbol(symbolIn(<HostOpeningChoice summary={summary} onChange={vi.fn()} />, 'wizard-opening-both-home'));
  });

  it('Fußleiste der Turnierleitung, Reiter „Spielplan“: derselbe Kalender wie im Arbeitsplatz und über der Spielplan-Folie', () => {
    render(<BottomNavigation activeTab="schedule" onTabChange={nichts} />);
    const svg = symbolNeben('Spielplan');
    erwarteBedeutungsSymbol(svg);
    expect(svg).toHaveAttribute('data-icon', 'calendar');
    expect(svg.innerHTML).toBe(render(<Icons.Calendar />).container.querySelector('svg')?.innerHTML);
  });

  it('Fußleiste der Zuschauer-Seite, Reiter „Spiele“', () => {
    render(<PublicBottomNav activeTab="schedule" onTabChange={nichts} />);
    const svg = symbolNeben('Spiele');
    erwarteBedeutungsSymbol(svg);
    // „Nächste Spiele“ bleibt vom einfachen Kalender des Spielplans unterscheidbar
    expect(svg).not.toHaveAttribute('data-icon', 'calendar');
  });

  it('Aktionsblatt, Eintrag „Protokoll“', () => {
    const { container } = render(<MatchActionIcon action="protocol" />);
    erwarteBedeutungsSymbol(container.querySelector('svg')!);
  });
});
