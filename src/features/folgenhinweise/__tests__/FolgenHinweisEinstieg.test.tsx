/**
 * Einstieg „Folgen-Hinweise“ im Kopf der Verwaltung und im Cockpit-Kopf (B2b, hf-xos.14): Knopf mit Zähler nur für die
 * Turnierleitung (@TM-075 „für Olli und Maria sichtbar“), nicht für Tom (@TM-ERG-1); Liste über `?folgen=1` (URL-ROUTING);
 * Cockpit-Variante unauffällig, ohne Beschriftung und ohne Animation (@FU-132, Höhe wie der Klärungs-Knopf).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.unmock('i18next');
vi.unmock('react-i18next');
import { initRealDeI18n } from '../../../test/realDeI18n';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { cssVars } from '../../../design-tokens';
import { folgenTurnier, hinweis, SPIEL } from './folgenKit';
import { zustand } from './bracketNoticeFake';

let state = zustand([]);
vi.mock('../useFolgenHinweise', () => ({ useFolgenHinweise: () => state, FOLGEN_POLL_MS: 15_000 }));
vi.mock('../FolgenHinweisDialog', () => ({
  FolgenHinweisDialog: ({ isOpen, hervorgehoben }: { isOpen: boolean; hervorgehoben?: number }) =>
    (isOpen ? <div data-testid="folgenhinweis-dialog" data-hervorgehoben={String(hervorgehoben ?? '')} /> : null),
}));
await initRealDeI18n();
const { FolgenHinweisEinstieg } = await import('../FolgenHinweisEinstieg');

const turnier = folgenTurnier();
const offen = () => hinweis({ kind: 'started_follow_up', matchId: SPIEL.finale });
function Wo() { const l = useLocation(); return <span data-testid="adresse">{l.pathname + l.search}</span>; }
function zeige(pfad = '/tournament/folgen-cup/schedule', variant: 'kopf' | 'cockpit' = 'kopf') {
  return render(<MemoryRouter initialEntries={[pfad]}><FolgenHinweisEinstieg tournament={turnier} variant={variant} /><Wo /></MemoryRouter>);
}
beforeEach(() => { state = zustand([]); });

describe('Einstieg Folgen-Hinweise', () => {
  it('@TM-075 Olli sieht den Knopf „Folgen-Hinweise“ mit Zähler 2 und öffnet die Liste über ?folgen=1', () => {
    state = zustand([offen(), offen()]);
    zeige();
    expect(screen.getByTestId('folgenhinweise-knopf')).toHaveTextContent('Folgen-Hinweise');
    expect(screen.getByTestId('folgenhinweise-zaehler')).toHaveTextContent('2');
    fireEvent.click(screen.getByTestId('folgenhinweise-knopf'));
    expect(screen.getByTestId('adresse')).toHaveTextContent('/tournament/folgen-cup/schedule?folgen=1');
    expect(screen.getByTestId('folgenhinweis-dialog')).toBeInTheDocument();
  });

  it('Direktaufruf mit ?folgen=1&hinweis=5 (Sprung aus dem Abschluss) öffnet die Liste und hebt Hinweis 5 hervor', () => {
    state = zustand([offen()]);
    zeige('/tournament/folgen-cup/schedule?folgen=1&hinweis=5');
    expect(screen.getByTestId('folgenhinweis-dialog')).toHaveAttribute('data-hervorgehoben', '5');
  });

  it('Gegenbeispiel @TM-ERG-1 Tom (kein Recht): kein Knopf, keine Liste, auch mit ?folgen=1', () => {
    state = zustand([offen()], { enabled: false });
    zeige('/tournament/folgen-cup/live?folgen=1');
    expect(screen.queryByTestId('folgenhinweise-knopf')).toBeNull();
    expect(screen.queryByTestId('folgenhinweis-dialog')).toBeNull();
  });

  it('Gegenbeispiel: ohne offene Hinweise kein Knopf (erledigte zählen nicht)', () => {
    state = zustand([{ ...offen(), resolvedAt: '2026-12-17T10:05:00Z' }]);
    zeige();
    expect(screen.queryByTestId('folgenhinweise-knopf')).toBeNull();
  });

  it('@FU-132 Cockpit-Kopf: nur der Zähler, ohne Beschriftung, Mindesthöhe aus dem Token (44 px), keine Animation', () => {
    state = zustand([offen()]);
    zeige('/tournament/folgen-cup/live', 'cockpit');
    const knopf = screen.getByTestId('folgenhinweise-knopf-cockpit');
    expect(knopf).not.toHaveTextContent('Folgen-Hinweise');
    expect(knopf).toHaveAccessibleName(/Folgen-Hinweise/);
    expect(knopf.style.minHeight).toBe(cssVars.touchTargets.minimum);
    expect(knopf.style.animation).toBe('');
  });
});
