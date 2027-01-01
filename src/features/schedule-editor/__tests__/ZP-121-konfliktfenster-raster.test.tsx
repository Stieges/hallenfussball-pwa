/**
 * @ZP-121 Das Konfliktfenster der Rasteransicht erklärt die Konflikte und bietet nur an, was es kann.
 * Dazu die Rasteransicht mit der Warnung „falsche Reihenfolge“ (@ZP-120).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import i18next from 'i18next';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
// Echte Texte: das Szenario verlangt Sätze in der Sprache der App
vi.unmock('i18next');
vi.unmock('react-i18next');
vi.mock('../../../hooks/useActorRole', () => ({ useActorRole: () => 'leitung' }));

import type { Match } from '../../../types/tournament';
import type { SlotSource } from '../../../core/models/schemas/MatchSlotSchema';
import { createMockMatch, createMockTeams, createMockTournament } from '../../../test/factories';
import { pendingSlot, teamSlot } from '../../../core/models/matchSlot';
import { testUuid } from '../../../test/testIds';
import { initRealGlobalI18n } from '../../../test/realI18n';
import { ScheduleEditor } from '../ScheduleEditor';
import { cssVars } from '../../../design-tokens';

const teams = createMockTeams(4, 1);
const at = (hhmm: string): Date => new Date(`2030-01-01T${hhmm}:00`);
const [VF1, VF2, HF1] = [testUuid(1), testUuid(2), testUuid(3)];
const sieger = (matchId: string): SlotSource => ({ kind: 'matchResult', matchId, role: 'winner' });

const spiel = (id: string, nummer: number, label: string, time: string, field: number, over: Partial<Match> = {}): Match =>
  createMockMatch({
    id, label, matchNumber: nummer, phase: 'final', isFinal: true, field, scheduledTime: at(time), matchStatus: 'scheduled',
    slotA: teamSlot(teams[0].id), slotB: teamSlot(teams[1].id), ...over,
  });

/** Stand nach dem Tausch von Viertelfinale 1 mit Halbfinale 1: das Halbfinale liegt vor beiden Viertelfinale. */
const getauscht = (): Match[] => [
  spiel(VF1, 1, 'Viertelfinale 1', '14:20', 1),
  spiel(VF2, 2, 'Viertelfinale 2', '14:00', 2, { slotA: teamSlot(teams[2].id), slotB: teamSlot(teams[3].id) }),
  spiel(HF1, 3, '1. Halbfinale', '14:00', 1, {
    slotA: pendingSlot(sieger(VF1)), originA: sieger(VF1), slotB: pendingSlot(sieger(VF2)), originB: sieger(VF2),
  }),
];

/** Team, Schiedsrichter und Feld doppelt, dazu eine zu kurze Pause. */
const doppelt = (): Match[] => [
  spiel('s1', 1, '', '10:00', 1, { referee: 1, phase: 'groupStage', isFinal: false }),
  spiel('s2', 2, '', '10:00', 1, { referee: 1, phase: 'groupStage', isFinal: false }),
  spiel('s3', 3, '', '10:11', 2, { phase: 'groupStage', isFinal: false }),
];

const onUpdate = vi.fn();

function oeffne(matches: Match[]): HTMLElement {
  const tournament = createMockTournament({
    teams, matches, numberOfFields: 2, groupPhaseGameDuration: 10, finalRoundGameDuration: 10,
    groupPhaseBreakDuration: 2, refereeConfig: { mode: 'organizer', numberOfReferees: 2 },
  });
  render(<ScheduleEditor tournament={tournament} onTournamentUpdate={onUpdate} externalEditMode onBeforeChange={vi.fn()} hideToolbar />);
  fireEvent.click(screen.getByTestId('schedule-grid-conflicts'));
  return screen.getByTestId('conflict-dialog');
}

const tasten = (fenster: HTMLElement): string[] =>
  within(fenster).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent ?? '');
const saetze = (fenster: HTMLElement): string[] =>
  within(fenster).getAllByTestId('conflict-message').map((e) => e.textContent ?? '');
const EMOJI = /[\p{Extended_Pictographic}]/u;
/** Marken der betroffenen Spiele je Meldung, in der Reihenfolge der Anzeige. */
const marken = (fenster: HTMLElement): string[][] =>
  within(fenster).getAllByTestId('conflict-message').map((m) =>
    within(m.parentElement!).getAllByTestId('conflict-match').map((e) => e.textContent ?? ''));

describe('@ZP-121 Rasteransicht mit falscher Reihenfolge (Deutsch)', () => {
  beforeAll(() => initRealGlobalI18n('de'));

  it('die Anzeige nennt Fehler und Warnungen', () => {
    oeffne(getauscht());
    expect(screen.getByTestId('schedule-grid-conflicts').textContent).toBe('0 Fehler / 2 Warnungen');
  });

  it('nennt jeden Konflikt in einem ganzen Satz und ohne Fachwort', () => {
    const fenster = oeffne(getauscht());
    expect(saetze(fenster)).toEqual([
      'Halbfinale 1 beginnt vor dem Ende von Viertelfinale 1.',
      'Halbfinale 1 beginnt vor dem Ende von Viertelfinale 2.',
    ]);
    expect(fenster.textContent).toContain('Falsche Reihenfolge');
    expect(fenster.textContent).toContain('2 Warnungen');
    expect(fenster.textContent).not.toMatch(/Abhängigkeit|Verletzung/);
    expect(fenster.textContent).not.toMatch(EMOJI);
  });

  it('jede Marke nennt ihr Spiel, in der Reihenfolge des Satzes', () => {
    expect(marken(oeffne(getauscht()))).toEqual([
      ['Halbfinale 1 · 14:00 · Feld 1', 'Viertelfinale 1 · 14:20 · Feld 1'],
      ['Halbfinale 1 · 14:00 · Feld 1', 'Viertelfinale 2 · 14:00 · Feld 2'],
    ]);
  });

  it('Gruppenspiele heißen „Spiel N“: gleiche Uhrzeit und gleiches Feld bleiben unterscheidbar', () => {
    expect(marken(oeffne(doppelt()))).toContainEqual(['Spiel 1 · 10:00 · Feld 1', 'Spiel 2 · 10:00 · Feld 1']);
  });

  it('der Satz ist größer als der Vorschlag und die Überschrift nicht kleiner als der Satz', () => {
    const fenster = oeffne(getauscht());
    const satz = within(fenster).getAllByTestId('conflict-message')[0];
    expect(satz.style.fontSize).toBe(cssVars.fontSizes.md);
    expect((satz.nextElementSibling as HTMLElement).style.fontSize).toBe(cssVars.fontSizes.sm);
    const ueberschrift = within(fenster).getByText('Falsche Reihenfolge').parentElement!;
    expect(ueberschrift.style.fontSize).toBe(cssVars.fontSizes.md);
  });

  it('bietet kein Speichern an, sondern nur das Schließen', () => {
    const fenster = oeffne(getauscht());
    expect(tasten(fenster)).toEqual(['Schließen', 'Schließen']);
    expect(fenster.textContent).not.toMatch(/speichern/i);
  });

  it('Schließen lässt den Entwurf, wie er ist', () => {
    onUpdate.mockClear();
    oeffne(getauscht());
    fireEvent.click(screen.getByTestId('conflict-close'));
    expect(screen.queryByTestId('conflict-dialog')).toBeNull();
    expect(onUpdate).not.toHaveBeenCalled();
    expect(screen.getByTestId('schedule-grid-conflicts').textContent).toBe('0 Fehler / 2 Warnungen');
  });

  it('auch die übrigen Arten sind ganze Sätze', () => {
    const fenster = oeffne(doppelt());
    const alle = saetze(fenster);
    expect(alle.length).toBeGreaterThanOrEqual(4);
    for (const satz of alle) { expect(satz).toMatch(/\.$/); }
    for (const titel of ['Team doppelt eingeteilt', 'Schiedsrichter doppelt eingeteilt', 'Feld doppelt belegt', 'Pause zu kurz']) {
      expect(fenster.textContent).toContain(titel);
    }
    expect(fenster.textContent).not.toMatch(EMOJI);
  });
});

describe('@ZP-121 in der Sprache der App (Englisch)', () => {
  beforeAll(() => initRealGlobalI18n('en'));
  afterAll(() => { cleanup(); return initRealGlobalI18n('de'); });

  it('Titel, Zähler, Sätze und Tasten sind englisch', () => {
    const fenster = oeffne(getauscht());
    expect(screen.getByTestId('schedule-grid-conflicts').textContent).toBe('0 errors / 2 warnings');
    expect(fenster.textContent).toContain('Conflicts in the schedule');
    expect(fenster.textContent).toContain('Wrong order');
    expect(saetze(fenster)[0]).toBe('Semifinal 1 starts before Quarterfinal 1 ends.');
    expect(marken(fenster)[0]).toEqual(['Semifinal 1 · 14:00 · Field 1', 'Quarterfinal 1 · 14:20 · Field 1']);
    expect(tasten(fenster)).toEqual(['Close', 'Close']);
    expect(fenster.textContent).not.toMatch(/Fehler|Warnung|Feld|Schließen|Konflikt/);
  });

  it('die übrigen Arten sind englisch', () => {
    const fenster = oeffne(doppelt());
    for (const satz of saetze(fenster)) { expect(satz).toMatch(/\.$/); }
    expect(fenster.textContent).not.toMatch(/Feld|Schiedsrichter|Spiel|Pause/);
    expect(marken(fenster)).toContainEqual(['Match 1 · 10:00 · Field 1', 'Match 2 · 10:00 · Field 1']);
  });

  it('die Meldung „Feld nicht geändert“ nennt das Feld mit einem Wort', () => {
    const satz = i18next.t('tournament:scheduleEditor.conflictMessage.field', { field: 1 });
    expect(i18next.t('tournament:schedule.fieldConflict', { message: satz })).toBe('Field not changed: Field 1 has two overlapping matches.');
  });
});
