/**
 * @W4-056: Eine überholte Zeit-Empfehlung lässt sich nicht mehr übernehmen. @W4-057: Die Auswahlfelder zeigen den
 * eingestellten Wert. Mit dem echten Assistenten-Zustand, dem echten Planer und deutschen Texten.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useEffect } from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import type { Tournament } from '../../../types/tournament';
import { testUuid } from '../../../test/testIds';

vi.unmock('i18next');
vi.unmock('react-i18next');

import { initRealDeI18n } from '../../../test/realDeI18n';
import { SmartConfig } from '../components/SmartConfig';
import { useTournamentWizard } from '../../../hooks/useTournamentWizard';
import { TournamentCreationService } from '../../../core/services/TournamentCreationService';

await initRealDeI18n();
// Rechnet mit dem echten Planer; unter Abdeckungsmessung dauert das länger als die Vorgabe von 5 s.
vi.setConfig({ testTimeout: 30_000 });

const showWarning = vi.fn();
vi.mock('../../../components/ui/Toast/ToastContext', () => ({
  useToast: () => ({ showWarning, showSuccess: vi.fn(), showError: vi.fn() }),
  useOptionalToast: () => null,
}));
vi.mock('../../../hooks/useRepository', () => ({
  useRepository: () => ({
    get: vi.fn(() => Promise.resolve(null)), getAll: vi.fn(() => Promise.resolve([])),
    save: vi.fn(() => Promise.resolve()), delete: vi.fn(() => Promise.resolve()),
  }),
}));

const turnier = (extra: Partial<Tournament> = {}): Tournament => ({
  ...TournamentCreationService.draftFrom({
    groupSystem: 'groupsAndFinals', numberOfTeams: 8, numberOfGroups: 2, numberOfFields: 2, finalsConfig: { preset: 'top-4' },
    groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, finalRoundGameDuration: 10, finalRoundBreakDuration: 2,
    breakBetweenPhases: 5, minRestSlots: 1,
  }),
  ...extra,
});

type Wizard = ReturnType<typeof useTournamentWizard>;
let wizard: Wizard;

function Assistent({ start }: { start: Tournament }) {
  const aktuell = useTournamentWizard(start, () => Promise.resolve(false));
  // für die Tests: der Stand des Assistenten nach jedem Zeichnen
  useEffect(() => { wizard = aktuell; });
  return (
    <SmartConfig
      formData={aktuell.formData}
      onApply={(config) => {
        aktuell.updateForm('numberOfTeams', config.numberOfTeams);
        aktuell.updateForm('numberOfFields', config.numberOfFields);
        aktuell.updateForm('groupPhaseGameDuration', config.groupPhaseGameDuration);
        aktuell.updateForm('groupPhaseBreakDuration', config.groupPhaseBreakDuration);
      }}
    />
  );
}

const warte = (): void => { act(() => { vi.advanceTimersByTime(300); }); };
const aendere = <K extends keyof Tournament>(feld: K, wert: Tournament[K]): void => {
  act(() => { wizard.updateForm(feld, wert); });
  warte();
};
const oeffne = (extra: Partial<Tournament> = {}): void => {
  render(<Assistent start={turnier(extra)} />);
  fireEvent.click(screen.getByText('Smart-Konfiguration'));
  warte();
};
const zeit = (stunden: string): void => { fireEvent.change(screen.getByLabelText('Stunden'), { target: { value: stunden } }); };
const sperre = (index: number): void => { fireEvent.click(screen.getAllByRole('checkbox')[index]); };
const berechne = (): void => { fireEvent.click(screen.getByLabelText('Optimale Konfiguration berechnen')); warte(); };
const karte = () => screen.queryByRole('region', { name: 'Empfohlene Konfiguration' });
const uebernehmen = () => screen.queryByLabelText('Empfohlene Konfiguration übernehmen');
const hinweis = () => screen.queryByTestId('smart-config-stale');
const auswahl = (): HTMLSelectElement[] => screen.getAllByRole('combobox');

const erwarteUeberholt = (): void => {
  expect(karte()).toBeNull();
  expect(uebernehmen()).toBeNull();
  expect(screen.queryAllByRole('alert')).toHaveLength(0);
  expect(hinweis()?.textContent).toBe('Eingaben geändert. Bitte neu berechnen.');
  expect(screen.getAllByLabelText('Optimale Konfiguration berechnen')).toHaveLength(1);
};

beforeEach(() => { vi.mocked(localStorage.getItem).mockReset(); showWarning.mockClear(); vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('@W4-056 eine überholte Empfehlung lässt sich nicht mehr übernehmen', () => {
  it('8 Teams berechnet, dann 12 Teams und 4 Gruppen → nicht übernehmbar, neu berechnen, Einstellung bleibt', () => {
    oeffne();
    zeit('8');
    berechne();
    expect(uebernehmen()).not.toBeNull();

    aendere('numberOfTeams', 12);
    aendere('numberOfGroups', 4);

    erwarteUeberholt();
    expect(wizard.formData).toMatchObject({ numberOfTeams: 12, numberOfGroups: 4 });

    berechne();
    expect(hinweis()).toBeNull();
    fireEvent.click(uebernehmen()!);
    warte();
    expect(wizard.formData).toMatchObject({ numberOfTeams: 12, numberOfGroups: 4 });
  });

  it.each<[string, () => void]>([
    ['Teams', () => aendere('numberOfTeams', 9)],
    ['Gruppen', () => aendere('numberOfGroups', 3)],
    ['Felder', () => aendere('numberOfFields', 3)],
    ['Modus', () => aendere('groupSystem', 'roundRobin')],
    ['Spieldauer Gruppen', () => aendere('groupPhaseGameDuration', 12)],
    ['Pause Gruppen', () => aendere('groupPhaseBreakDuration', 3)],
    ['Spieldauer Finalrunde', () => aendere('finalRoundGameDuration', 12)],
    ['Pause Finalrunde', () => aendere('finalRoundBreakDuration', 3)],
    ['Pause vor der Finalrunde', () => aendere('breakBetweenPhases', 10)],
    ['Halbzeiten', () => aendere('gamePeriods', 2)],
    ['Halbzeitpause', () => aendere('halftimeBreak', 3)],
    ['Mindestpause', () => aendere('minRestSlots', 2)],
    ['Finalrunde', () => aendere('finalsConfig', { preset: 'final-only', placements: [] })],
    ['Platzierungsspiele', () => aendere('finalsConfig', { preset: 'top-4', placements: [] })],
    ['Halbfinale nacheinander', () => aendere('finalsConfig', { preset: 'top-4', parallelSemifinals: false })],
    ['Eröffnung', () => aendere('openingMode', 'club-derby')],
    ['Veranstalter-Mannschaft', () => aendere('hostTeamIds', ['a'])],
    ['Gruppeneinteilung', () => aendere('teams', [{ id: 'a', name: 'Adler', group: 'B' }])],
    ['Sportart', () => aendere('sportId', 'handball')],
    ['verfügbare Zeit', () => { zeit('9'); }],
    ['Haken Felder', () => { sperre(1); }],
    ['festgehaltene Teamzahl', () => { fireEvent.change(auswahl()[0], { target: { value: '10' } }); }],
  ])('nach Änderung von %s ist die Karte weg und der Hinweis da', (_name, tu) => {
    oeffne();
    zeit('8');
    berechne();
    tu();
    erwarteUeberholt();
  });

  it('Runden (jeder gegen jeden)', () => {
    oeffne({ groupSystem: 'roundRobin', numberOfTeams: 6 });
    zeit('8');
    berechne();
    aendere('numberOfRounds', 2);
    erwarteUeberholt();
  });

  it.each<[string, () => void]>([
    ['Name', () => aendere('title', 'Winterpokal')],
    ['Ort', () => aendere('location', { name: 'Halle 2' })],
    ['Datum', () => aendere('date', '2031-02-02')],
    ['Punktesystem', () => aendere('pointSystem', { win: 2, draw: 1, loss: 0 })],
    ['Schiedsrichter', () => aendere('refereeConfig', { mode: 'organizer', numberOfReferees: 3 })],
  ])('Gegenbeispiel: %s ändert nichts an der Karte', (_name, tu) => {
    oeffne();
    zeit('8');
    berechne();
    tu();
    expect(karte()).not.toBeNull();
    expect(uebernehmen()).not.toBeNull();
    expect(hinweis()).toBeNull();
  });

  it('Gegenbeispiel: ein umbenanntes Team räumt nichts ab', () => {
    const teams = Array.from({ length: 8 }, (_, i) => ({ id: testUuid(i + 1), name: `Team ${String(i)}`, group: i % 2 ? 'B' : 'A' }));
    oeffne({ teams });
    zeit('8');
    berechne();
    expect(uebernehmen()).not.toBeNull();
    aendere('teams', teams.map((team, i) => (i === 0 ? { ...team, name: 'Adler' } : team)));
    expect(uebernehmen()).not.toBeNull();
    expect(hinweis()).toBeNull();
  });

  it('„reicht nicht“ verschwindet, wenn die Zeit erhöht wird', () => {
    oeffne();
    zeit('1');
    sperre(1); sperre(2); sperre(3);
    berechne();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    zeit('9');
    erwarteUeberholt();
  });

  it('„kein Spielplan“ verschwindet, wenn die Gruppen geändert werden', () => {
    oeffne({ numberOfTeams: 4, numberOfGroups: 4, finalsConfig: { preset: 'none' } });
    expect(screen.queryByTestId('smart-config-no-plan')).not.toBeNull();
    aendere('numberOfGroups', 2);
    expect(screen.queryByTestId('smart-config-no-plan')).toBeNull();
    erwarteUeberholt();
  });

  it('Gegenbeispiel @W4-022: das eigene „Übernehmen“ zählt nicht als Änderung (Karte bleibt, Zeit reicht nicht)', () => {
    oeffne({ numberOfFields: 1 });
    zeit('2');
    sperre(1); sperre(2); sperre(3);
    fireEvent.change(auswahl()[1], { target: { value: '2' } });
    berechne();

    fireEvent.click(uebernehmen()!);
    warte();

    expect(wizard.formData.numberOfFields).toBe(2);
    expect(karte()).not.toBeNull();
    expect(hinweis()).toBeNull();
    expect(screen.getByTestId('smart-config-applied').textContent).toBe('Übernommen');

    // eine spätere eigene Änderung räumt ab, auch „Übernommen“
    aendere('numberOfTeams', 12);
    erwarteUeberholt();
    expect(screen.queryByTestId('smart-config-applied')).toBeNull();
  });

  it('eine laufende Rechnung mit überholten Eingaben zeigt kein Ergebnis', () => {
    oeffne();
    zeit('8');
    fireEvent.click(screen.getByLabelText('Optimale Konfiguration berechnen'));
    act(() => { wizard.updateForm('numberOfTeams', 12); });
    warte();
    erwarteUeberholt();
  });

  it('eine überholte Rechnung meldet auch nicht „mit diesen Einschränkungen nicht möglich“', () => {
    oeffne();
    sperre(0); sperre(1); sperre(2); sperre(3);
    zeit('1');
    fireEvent.click(screen.getByLabelText('Optimale Konfiguration berechnen'));
    act(() => { wizard.updateForm('numberOfFields', 3); });
    warte();
    expect(showWarning).not.toHaveBeenCalled();
    erwarteUeberholt();
  });

  const wiederherstellen = () => screen.queryByLabelText('Letzte Konfiguration wiederherstellen');
  // der Speicher ist im Test eine Attrappe: die gespeicherte letzte Konfiguration hier hineinlegen
  const mitLetzterKonfiguration = (): void => {
    vi.mocked(localStorage.getItem).mockReturnValue(JSON.stringify({ lastHours: 4, lastApplied: { teams: 8, fields: 2, gameDuration: 5, breakDuration: 0 } }));
  };

  it('nach „Übernehmen“ und geänderten Eingaben bietet auch „Wiederherstellen“ die alte Empfehlung nicht an', () => {
    oeffne();
    zeit('1');
    sperre(1);
    berechne();
    fireEvent.click(uebernehmen()!);
    warte();

    aendere('numberOfTeams', 12);
    aendere('numberOfGroups', 4);

    erwarteUeberholt();
    expect(wiederherstellen()).toBeNull();
    expect(wizard.formData).toMatchObject({ numberOfTeams: 12, numberOfGroups: 4 });

    // nach dem neuen Berechnen steht die neue Karte, weiterhin ohne die alte Zeile
    berechne();
    expect(karte()).not.toBeNull();
    expect(wiederherstellen()).toBeNull();
  });

  it('Gegenbeispiel: mit gespeicherter letzter Konfiguration bleibt das frische Öffnen wie bisher', () => {
    mitLetzterKonfiguration();
    oeffne();
    expect(karte()).not.toBeNull();
    expect(wiederherstellen()).toBeNull();
    expect(hinweis()).toBeNull();
  });

  it('Gegenbeispiel: ohne Ergebnis und ohne Änderung (kein Spielplan) bleibt „Wiederherstellen“ angeboten', () => {
    mitLetzterKonfiguration();
    oeffne({ numberOfTeams: 4, numberOfGroups: 4, finalsConfig: { preset: 'none' } });
    expect(wiederherstellen()).not.toBeNull();
  });

  it('während des Rechnens geändert und danach zurückgestellt: Karte oder Hinweis, nie nichts', () => {
    oeffne();
    zeit('8');
    fireEvent.click(screen.getByLabelText('Optimale Konfiguration berechnen'));
    act(() => { wizard.updateForm('numberOfTeams', 12); });
    warte();
    aendere('numberOfTeams', 8);
    expect(hinweis() !== null || karte() !== null).toBe(true);
    berechne();
    expect(karte()).not.toBeNull();
    expect(hinweis()).toBeNull();
  });

  it('automatisches Speichern ergänzt Vorgaben (Halbzeiten, Sportart, Pause vor der Finalrunde): die Karte bleibt', () => {
    // ein älterer Entwurf: die Angaben fehlen ganz
    const { gamePeriods: _p, halftimeBreak: _h, sportId: _s, breakBetweenPhases: _b, ...luecke } = turnier();
    render(<Assistent start={luecke as Tournament} />);
    fireEvent.click(screen.getByText('Smart-Konfiguration'));
    warte();
    zeit('8');
    berechne();
    expect(wizard.formData.gamePeriods).toBeUndefined();

    act(() => { wizard.setFormData((alt) => TournamentCreationService.draftFrom(alt)); });
    warte();

    expect(wizard.formData.gamePeriods).toBeDefined();
    expect(karte()).not.toBeNull();
    expect(hinweis()).toBeNull();
  });

  it('der Hinweis steht bei „Berechnen“, vor den festen Einschränkungen', () => {
    oeffne();
    berechne();
    zeit('8');
    const folgt = Node.DOCUMENT_POSITION_FOLLOWING;
    const taste = screen.getByLabelText('Optimale Konfiguration berechnen');
    expect(taste.compareDocumentPosition(hinweis()!) & folgt).toBeTruthy();
    expect(hinweis()!.compareDocumentPosition(screen.getAllByRole('checkbox')[0]) & folgt).toBeTruthy();
  });

  it('Gegenbeispiel: ohne Berechnung gibt es keinen Hinweis', () => {
    render(<Assistent start={turnier()} />);
    fireEvent.click(screen.getByText('Smart-Konfiguration'));
    warte();
    zeit('9');
    zeit('9');
    fireEvent.click(screen.getByText('Smart-Konfiguration'));
    aendere('numberOfTeams', 12);
    fireEvent.click(screen.getByText('Smart-Konfiguration'));
    warte();
    expect(hinweis()).toBeNull();
    expect(karte()).not.toBeNull();
  });
});

describe('@W4-057 die Auswahlfelder zeigen den eingestellten Wert', () => {
  const werte = (index: number): number[] => Array.from(auswahl()[index].options, (option) => Number(option.value));
  const sortiert = (liste: number[]): number[] => [...new Set(liste)].sort((a, b) => a - b);

  // Ränder der Regler im Assistenten: Teams 2–24, Felder 1–10, Spieldauer 3–30, Pause 0–15
  it.each<[string, number, keyof Tournament, number]>([
    ...[2, 3, 11, 23, 24].map((wert): [string, number, keyof Tournament, number] => ['Anzahl Teams', wert, 'numberOfTeams', 0]),
    ...[5, 6, 10].map((wert): [string, number, keyof Tournament, number] => ['Anzahl Felder', wert, 'numberOfFields', 1]),
    ...[3, 9, 20, 30].map((wert): [string, number, keyof Tournament, number] => ['Spieldauer', wert, 'groupPhaseGameDuration', 2]),
    ...[0, 4, 15].map((wert): [string, number, keyof Tournament, number] => ['Pausendauer', wert, 'groupPhaseBreakDuration', 3]),
  ])('%s: eingestellt %i → Feld zeigt den Wert, richtig einsortiert', (_name, wert, feld, index) => {
    render(<Assistent start={turnier({ [feld]: wert })} />);
    fireEvent.click(screen.getByText('Smart-Konfiguration'));
    expect(auswahl()[index].value).toBe(String(wert));
    expect(werte(index)).toEqual(sortiert(werte(index)));
  });

  it('11 Teams: Feld zeigt 11 und die Empfehlung rechnet mit 11', () => {
    oeffne({ numberOfTeams: 11 });
    expect(auswahl()[0].value).toBe('11');
    expect(karte()?.textContent).toContain('11');
    fireEvent.click(uebernehmen()!);
    warte();
    expect(wizard.formData.numberOfTeams).toBe(11);
  });

  it('nach Wahl eines anderen Werts bleibt der eingestellte wählbar', () => {
    oeffne({ numberOfTeams: 11 });
    fireEvent.change(auswahl()[0], { target: { value: '12' } });
    expect(auswahl()[0].value).toBe('12');
    expect(werte(0)).toContain(11);
  });

  it('Gegenbeispiel: bei 8 Teams bleibt die Liste, wie sie ist', () => {
    oeffne();
    expect(werte(0)).toEqual([4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 24]);
  });
});

describe('@W4-058 / @W4-059 Felder und Pause in der Oberfläche', () => {
  it('Pause gekürzt: „Übernehmen“ setzt sie, Felder bleiben, nichts gilt als überholt', () => {
    oeffne({ numberOfTeams: 11, numberOfFields: 2, groupPhaseBreakDuration: 5 });
    zeit('3');
    berechne();
    fireEvent.click(uebernehmen()!);
    warte();
    expect(wizard.formData).toMatchObject({ numberOfTeams: 11, numberOfFields: 2 });
    expect(wizard.formData.groupPhaseBreakDuration).toBeLessThan(5);
    expect(hinweis()).toBeNull();
    expect(screen.getByTestId('smart-config-applied').textContent).toBe('Übernommen');
  });

  it('Hinweis „mit diesen Einschränkungen“ nennt die eingestellten Felder, für die die Mindestzeit gilt', () => {
    oeffne();
    sperre(0); sperre(2);
    zeit('0');
    berechne();
    expect(showWarning).toHaveBeenCalledWith(expect.stringContaining('(2 Felder, 10 Minuten Spieldauer)'));
  });
});
