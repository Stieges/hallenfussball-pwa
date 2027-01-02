/**
 * @ZP-124 Liegen zwei Spiele zur selben Zeit auf demselben Feld, zeigt das Raster beide (Befund C-RASTER-VERDECKTES-SPIEL).
 * Gegenbeispiele: ein einfach belegter Platz trägt keine Marke und tauscht wie bisher.
 */
import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { useState } from 'react';
// Echte Texte: die Marke muss in der Sprache der App lesbar sein
vi.unmock('i18next');
vi.unmock('react-i18next');
vi.mock('../../../hooks/useActorRole', () => ({ useActorRole: () => 'leitung' }));

import type { Match, Tournament } from '../../../types/tournament';
import type { TimeSlot } from '../types';
import { createMockMatch, createMockTournament } from '../../../test/factories';
import { initRealGlobalI18n } from '../../../test/realI18n';

const captured = vi.hoisted(() => ({ opts: undefined as undefined | { onMoveMatch: (id: string, s: unknown) => void; validateDrop: (id: string, s: unknown) => boolean } }));
vi.mock('../hooks/useDragDrop', async (importOriginal) => {
  const original = await importOriginal<typeof import('../hooks/useDragDrop')>();
  return {
    ...original,
    useDragDrop: (opts: NonNullable<typeof captured.opts>) => {
      captured.opts = opts;
      return { sensors: [], activeId: null, overId: null, isDragging: false, handleDragStart: vi.fn(), handleDragEnd: vi.fn(), handleDragCancel: vi.fn() };
    },
  };
});

import { ScheduleEditor } from '../ScheduleEditor';

const um = (uhr: string) => new Date(`2026-10-23T${uhr}:00`);
const slot = (startTime: string, fieldId: number): TimeSlot => ({ id: `slot-${startTime}-${fieldId}`, startTime, fieldId, matchId: null, isDropTarget: true });
const spiel = (nr: number, uhr: string, field: number, status = 'scheduled') =>
  createMockMatch({ id: `s${nr}`, matchNumber: nr, field, scheduledTime: um(uhr), matchStatus: status as Match['matchStatus'] });

const cup = (status3 = 'scheduled', status4 = 'scheduled', extra: Match[] = []) => [
  spiel(1, '10:00', 1), spiel(3, '10:13', 1, status3), spiel(4, '10:13', 1, status4), spiel(5, '10:26', 2), ...extra,
];

function setup(matches: Match[]) {
  const onTournamentUpdate = vi.fn();
  const onRejectStarted = vi.fn();
  const onRejectDoubleBooked = vi.fn();
  function Probe() {
    const [tournament, setTournament] = useState<Tournament>(() => createMockTournament({ matches, numberOfFields: 2 }));
    return (
      <ScheduleEditor tournament={tournament} onTournamentUpdate={(next) => { onTournamentUpdate(next); setTournament(next); }}
        externalEditMode onBeforeChange={vi.fn()} hideToolbar onRejectStarted={onRejectStarted} onRejectDoubleBooked={onRejectDoubleBooked} />
    );
  }
  render(<Probe />);
  return { onTournamentUpdate, onRejectStarted, onRejectDoubleBooked };
}

/** Ablegen wie useDragDrop: erst prüfen, dann verschieben. */
const ablegen = (id: string, ziel: TimeSlot) => act(() => {
  if (captured.opts?.validateDrop(id, ziel)) { captured.opts.onMoveMatch(id, ziel); }
});

const marke = () => screen.queryByTestId('raster-doppelt');
const sichtbar = (nr: number) => screen.queryByText(`Spiel ${nr}`) !== null;

describe('@ZP-124 Raster: doppelt belegter Platz', () => {
  beforeAll(async () => { await initRealGlobalI18n('de'); });
  beforeEach(() => { captured.opts = undefined; });

  it('@ZP-124 beide Spiele stehen in der Zelle, der Platz ist mit Wort gekennzeichnet', () => {
    setup(cup());
    expect(sichtbar(3)).toBe(true);
    expect(sichtbar(4)).toBe(true);
    expect(marke()?.textContent).toBe('Doppelt belegt');
  });

  it('@ZP-124 Gegenbeispiel: ohne Doppelbelegung keine Marke', () => {
    setup([spiel(1, '10:00', 1), spiel(3, '10:13', 1), spiel(4, '10:13', 2)]);
    expect(marke()).toBeNull();
  });

  it('@ZP-124 mehr als zwei Spiele auf einem Platz verschwinden nicht', () => {
    setup(cup('scheduled', 'scheduled', [spiel(6, '10:13', 1)]));
    for (const nr of [3, 4, 6]) { expect(sichtbar(nr)).toBe(true); }
    expect(marke()?.textContent).toBe('3 Spiele auf einem Platz');
  });

  it.each([
    ['scheduled', 'scheduled'], ['running', 'scheduled'], ['scheduled', 'finished'], ['paused', 'finished'], ['skipped', 'scheduled'],
  ])('@ZP-124 (%s / %s): ein drittes Spiel ändert nichts und meldet „doppelt belegt“', (a, b) => {
    const { onTournamentUpdate, onRejectDoubleBooked, onRejectStarted } = setup(cup(a, b));
    expect(sichtbar(3)).toBe(true);
    expect(sichtbar(4)).toBe(true);
    ablegen('s5', slot('10:13', 1));
    expect(onRejectDoubleBooked).toHaveBeenCalledTimes(1);
    expect(onRejectStarted).not.toHaveBeenCalled();
    act(() => { captured.opts?.onMoveMatch('s5', slot('10:13', 1)); }); // auch direkt aufgerufen verschiebt nichts
    expect(onTournamentUpdate).not.toHaveBeenCalled();
  });

  it.each(['s3', 's4'])('@ZP-124 %s lässt sich einzeln auf einen freien Platz ziehen, die Marke ist weg', (id) => {
    const { onTournamentUpdate, onRejectDoubleBooked } = setup(cup());
    ablegen(id, slot('10:26', 1));
    expect(onTournamentUpdate).toHaveBeenCalledTimes(1);
    const platz = (m: Match) => `${new Date(m.scheduledTime ?? 0).toTimeString().slice(0, 5)}/${m.field}`;
    const nachher = (onTournamentUpdate.mock.calls[0][0] as Tournament).matches;
    const geaendert = nachher.filter((m) => platz(m) !== platz(cup().find((alt) => alt.id === m.id)!)).map((m) => m.id);
    expect(geaendert).toEqual([id]);
    expect(marke()).toBeNull();
    expect(onRejectDoubleBooked).not.toHaveBeenCalled();
  });

  it('@ZP-124 auf den eigenen Platz abgelegt: keine Änderung, keine Meldung (auch neben einem laufenden Spiel)', () => {
    const { onTournamentUpdate, onRejectDoubleBooked, onRejectStarted } = setup(cup('scheduled', 'running', [spiel(6, '10:13', 1)]));
    ablegen('s3', slot('10:13', 1));
    expect(onTournamentUpdate).not.toHaveBeenCalled();
    expect(onRejectDoubleBooked).not.toHaveBeenCalled();
    expect(onRejectStarted).not.toHaveBeenCalled();
  });
});
