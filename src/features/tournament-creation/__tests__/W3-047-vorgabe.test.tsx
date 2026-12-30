/**
 * @W3-047: Die Vorgabe für die Zahl der Schiedsrichter folgt der Zahl der Felder (mindestens 2), solange Olli die Zahl
 * nicht geändert hat. Echter Bedienweg: `updateForm` des Assistenten und der Block „Schiedsrichter“.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, renderHook, screen, fireEvent, act } from '@testing-library/react';
import { useTournamentWizard } from '../../../hooks/useTournamentWizard';
import { RefereeSettings } from '../components/RefereeSettings';
import type { RefereeConfig, Tournament } from '../../../types/tournament';

vi.mock('../../../hooks/useRepository', () => ({
  useRepository: () => ({
    get: vi.fn(() => Promise.resolve(null)),
    getAll: vi.fn(() => Promise.resolve([])),
    save: vi.fn(() => Promise.resolve()),
    delete: vi.fn(() => Promise.resolve()),
  }),
}));

/** Der Wert, den der Block beim Wählen von „Veranstalter stellt“ einträgt. */
function waehleVeranstalter(felder: number, vorher?: RefereeConfig): RefereeConfig {
  const onUpdate = vi.fn();
  const view = render(<RefereeSettings formData={{ numberOfFields: felder, refereeConfig: vorher }} onUpdate={onUpdate} />);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'organizer' } });
  view.unmount();
  return onUpdate.mock.calls[0][1] as RefereeConfig;
}

const organizer = (numberOfReferees: number, mehr: Partial<RefereeConfig> = {}): RefereeConfig =>
  ({ mode: 'organizer', numberOfReferees, maxConsecutiveMatches: 1, ...mehr });

function wizard(numberOfFields: number, refereeConfig: RefereeConfig | undefined, mehr: Partial<Tournament> = {}) {
  const draft = { id: 't1', title: 'Cup', status: 'draft', teams: [], matches: [], numberOfFields, refereeConfig, ...mehr } as unknown as Tournament;
  const hook = renderHook(() => useTournamentWizard(draft, () => Promise.resolve(false)));
  return {
    felder: (n: number): void => { act(() => hook.result.current.updateForm('numberOfFields', n)); },
    config: (): RefereeConfig | undefined => hook.result.current.formData.refereeConfig,
  };
}

describe('@W3-047 Vorgabe beim Wählen von „Veranstalter stellt“', () => {
  it.each([[1, 2], [2, 2], [3, 3], [5, 5]])('%i Felder → %i Schiedsrichter', (felder, anzahl) => {
    expect(waehleVeranstalter(felder).numberOfReferees).toBe(anzahl);
  });

  it('Gegenbeispiel: eine schon gesetzte Zahl bleibt', () => {
    expect(waehleVeranstalter(3, { mode: 'none', numberOfReferees: 6 }).numberOfReferees).toBe(6);
  });
});

describe('@W3-047 Feldzahl danach geändert', () => {
  it('die unveränderte Vorgabe zieht nach, in beide Richtungen', () => {
    const w = wizard(1, organizer(2));
    w.felder(3);
    expect(w.config()?.numberOfReferees).toBe(3);
    w.felder(5);
    expect(w.config()?.numberOfReferees).toBe(5);
    w.felder(1);
    expect(w.config()?.numberOfReferees).toBe(2);
  });

  it('Gegenbeispiel: eine geänderte Zahl bleibt', () => {
    const w = wizard(2, organizer(5));
    w.felder(3);
    expect(w.config()?.numberOfReferees).toBe(5);
  });

  it('eingetragene Namen bleiben, neue Plätze sind leer', () => {
    const w = wizard(2, organizer(2, { refereeNames: { 1: 'Alex', 2: 'Sam' } }));
    w.felder(3);
    expect(w.config()).toMatchObject({ numberOfReferees: 3, refereeNames: { 1: 'Alex', 2: 'Sam', 3: '' } });
    w.felder(2);
    expect(w.config()?.refereeNames).toEqual({ 1: 'Alex', 2: 'Sam' });
  });

  it('ginge beim Verkleinern ein Name verloren, zieht die Zahl nicht nach', () => {
    const w = wizard(3, organizer(3, { refereeNames: { 1: '', 2: '', 3: 'Kim' } }));
    w.felder(2);
    expect(w.config()).toMatchObject({ numberOfReferees: 3, refereeNames: { 3: 'Kim' } });
  });

  it('ein festgelegtes Turnier ändert sich nicht von selbst', () => {
    const w = wizard(2, organizer(2), { status: 'published' });
    w.felder(3);
    expect(w.config()?.numberOfReferees).toBe(2);
  });

  it('bloßes Öffnen ändert nichts: 3 Felder mit 2 Schiedsrichtern bleiben, auch beim weiteren Ändern', () => {
    const w = wizard(3, organizer(2));
    expect(w.config()?.numberOfReferees).toBe(2);
    w.felder(4);
    expect(w.config()?.numberOfReferees).toBe(2);
  });

  it('ohne Schiedsrichter-Angabe entsteht keine', () => {
    const w = wizard(2, undefined);
    w.felder(3);
    expect(w.config()).toBeUndefined();
  });
});
