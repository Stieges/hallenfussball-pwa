/**
 * Ist-Aufnahme zum Befund C-WERTUNG-AENDERN-IM-LAUFENDEN-TURNIER (hf-xos.18), Ebene App (Assistent Schritt 2 bei einem
 * laufenden Turnier; CLAUDE.md „Häufig vergessen“: der Assistent hat eigene Instanzen von `PointSystemPicker` und
 * `PlacementLogicEditor`). Aus dem Gherkin abgeleitet, nicht am Code abgelesen:
 *   @W2A-006 (Eintrag mit Zeit und Person im Verlauf), @TM-106 (Dialog mit der neuen Besetzung), @TM-107 (vor dem
 *   ersten Abschluss kein Dialog). Rot gegen die Anforderung = `it.fails` mit Befund-Verweis. Kein Produktivcode.
 * Annahme zum Ort: der Test wartet den Dialog bzw. den Verlaufseintrag im Schritt 2 selbst ab; wohin der Bau sie legt
 * (z. B. Speichern-Schritt), entscheidet die Hauptsitzung – der Test ist dann umzuhängen, nicht abzuschwächen.
 */
import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { screen, fireEvent, within } from '@testing-library/react';
import { ToastProvider } from '../../../components/ui/Toast/ToastContext';
import { renderInRouter, oeffneAlleAbschnitte } from '../../../__tests__/helpers/b03PlatzhalterHarness';
import { Step2_ModeAndSystem } from '../Step2_ModeAndSystem';
import { createMockTournament } from '../../../test/factories';
import { resolveSlot } from '../../../core/models/matchSlot';
import { groupRank, testUuid, vs } from '../../../test/matchSlotFixtures';
import { BFV_ORDER, POINTS_310 } from '../../../core/standings/__tests__/fixtures';
import type { Match, Team, Tournament } from '../../../types/tournament';

vi.mock('../../auth/hooks/useAuth', () => ({
  useAuth: () => ({ isAuthenticated: true, user: { id: 'user-1', name: 'Olli' } }),
}));

const NORD = testUuid(200);
const SUED = testUuid(201);
const teams: Team[] = ['FC Nord', 'SV Süd', 'TSV West', 'SC Ost'].map((name, i) => ({ id: testUuid(200 + i), name, group: 'A' }));
/** FC Nord und SV Süd je 6 Punkte; Nord gewann das direkte Spiel, Süd hat die bessere Tordifferenz (siehe Core-Datei). */
const ERGEBNISSE: ReadonlyArray<readonly [number, number, number, number]> = [
  [0, 1, 1, 0], [0, 2, 1, 0], [0, 3, 0, 1], [1, 2, 5, 0], [1, 3, 5, 0], [2, 3, 2, 0],
];
const gruppenspiele = (): Match[] => ERGEBNISSE.map(([h, g, a, b], i): Match => ({
  id: `A-${i + 1}`, round: i + 1, field: 1, ...vs(teams[h].id, teams[g].id), matchStatus: 'finished', scoreA: a, scoreB: b, decidedBy: 'regular', group: 'A',
}));
const halbfinale = (nord: boolean): Match[] => [
  { id: 'hf1', round: 1, field: 1, slotA: nord ? resolveSlot({ kind: 'groupRank', group: 'A', rank: 1 }, NORD) : groupRank('A', 1), slotB: groupRank('B', 2), isFinal: true, label: '1. Halbfinale', matchStatus: 'scheduled' },
  { id: 'hf2', round: 2, field: 1, slotA: groupRank('B', 1), slotB: nord ? resolveSlot({ kind: 'groupRank', group: 'A', rank: 2 }, SUED) : groupRank('A', 2), isFinal: true, label: '2. Halbfinale', matchStatus: 'scheduled' },
];

/** Laufendes Turnier mit beendeten Gruppenspielen; `abgeschlossen`: Gruppe A ist abgeschlossen (1. FC Nord, 2. SV Süd). */
const laufendes = (abgeschlossen: boolean): Partial<Tournament> => createMockTournament({
  status: 'published', groupSystem: 'groupsAndFinals', pointSystem: POINTS_310, placementLogic: BFV_ORDER,
  teams, matches: [...gruppenspiele(), ...halbfinale(abgeschlossen)],
  ...(abgeschlossen ? { groupCompletions: [{ groupId: 'A', ranking: teams.map((t) => t.id), openRanks: [], stale: false, completedAt: '2026-11-28T11:00:00Z' }] } : {}),
});

function zeige(start: Partial<Tournament>) {
  const stand: { formData: Partial<Tournament> } = { formData: start };
  function Harness() {
    const [formData, setFormData] = useState<Partial<Tournament>>(start);
    stand.formData = formData;
    const verschiebe = (index: number, richtung: number): void => setFormData((f) => {
      const liste = [...(f.placementLogic ?? [])];
      const [bewegt] = liste.splice(index, 1);
      liste.splice(index + richtung, 0, bewegt);
      return { ...f, placementLogic: liste };
    });
    return (
      <Step2_ModeAndSystem
        formData={formData}
        onUpdate={(field, value) => setFormData((f) => ({ ...f, [field]: value }))}
        onMovePlacementLogic={verschiebe}
        onTogglePlacementLogic={vi.fn()}
        hasResults
      />
    );
  }
  const { container } = renderInRouter(<ToastProvider><Harness /></ToastProvider>);
  oeffneAlleAbschnitte(container);
  return stand;
}

const waehlePunkteschema210 = (): void => {
  fireEvent.click(screen.getByText('2-1-0'));
};

/** Auslöser @TM-106: „Tordifferenz“ (dritter Eintrag) rückt vor den direkten Vergleich. Nur diese Hilfe kennt den Auslöser. */
const aendereWertungsreihenfolge = (stand: { formData: Partial<Tournament> }): void => {
  fireEvent.click(screen.getAllByLabelText(/Nach oben verschieben|placementLogic\.moveUp/)[2]);
  expect(stand.formData.placementLogic?.map((c) => c.id)).toEqual(['points', 'goalDifference', 'directComparison', 'goalsFor']);
};

/** Bestätigen des Dialogs mit den Folgen; nur diese Hilfe kennt die Bedienung. */
const bestaetigeFolgen = (dialog: HTMLElement): void => {
  fireEvent.click(within(dialog).getByRole('button', { name: /bestätigen|übernehmen|confirm/i }));
};

describe('Befund C-WERTUNG-AENDERN-IM-LAUFENDEN-TURNIER, Ebene App: Wertung im laufenden Turnier ändern (Assistent Schritt 2)', () => {
  it('@TM-107 [App] vor dem ersten Gruppenabschluss: Punkteschema auf 2/1/0 ändern übernimmt den Wert, es erscheint (auch nach einem Tick) kein Dialog mit Folgen für die Finalrunde', async () => {
    const stand = zeige(laufendes(false));
    waehlePunkteschema210();
    expect(stand.formData.pointSystem).toEqual({ win: 2, draw: 1, loss: 0 });
    await expect(screen.findByRole('dialog', {}, { timeout: 300 })).rejects.toThrow();
  });

  // Befund C-WERTUNG-AENDERN-IM-LAUFENDEN-TURNIER (hf-xos.18): @TM-106 nicht gebaut – die Änderung der Wertungsreihenfolge
  // bei abgeschlossener Gruppe öffnet keinen Dialog; Schritt 2 kennt die Gruppenabschlüsse nicht.
  it.fails('@TM-106 [App] Gruppe A abgeschlossen (1. FC Nord, 2. SV Süd), „Tordifferenz“ vor den direkten Vergleich: Dialog zeigt SV Süd statt FC Nord im Halbfinale 1 und FC Nord statt SV Süd im Halbfinale 2; nach dem Bestätigen beide neu besetzt und markiert, Gruppe A bleibt abgeschlossen', async () => {
    const stand = zeige(laufendes(true));
    aendereWertungsreihenfolge(stand);
    const dialog = await screen.findByRole('dialog');
    const zeileOf = (halbfinale: string): HTMLElement => {
      const zeile = within(dialog).getByText(new RegExp(halbfinale)).closest('li, tr, [role="row"], [role="listitem"]');
      expect(zeile).not.toBeNull();
      return zeile as HTMLElement;
    };
    expect(zeileOf('1\\. Halbfinale').textContent).toMatch(/SV Süd.*FC Nord/); // neu vor bisher
    expect(zeileOf('2\\. Halbfinale').textContent).toMatch(/FC Nord.*SV Süd/);
    bestaetigeFolgen(dialog);
    const seiteOf = (id: string, side: 'slotA' | 'slotB') => stand.formData.matches?.find((m) => m.id === id)?.[side];
    expect(seiteOf('hf1', 'slotA')).toMatchObject({ kind: 'team', teamId: SUED });
    expect(seiteOf('hf2', 'slotB')).toMatchObject({ kind: 'team', teamId: NORD });
    expect(screen.getAllByText(/neu besetzt/i).length).toBeGreaterThanOrEqual(2); // beide Seiten sichtbar markiert
    expect(stand.formData.groupCompletions?.some((c) => c.groupId === 'A' && c.reopenedAt === undefined)).toBe(true); // Gruppe A bleibt abgeschlossen
  });

  // Befund C-WERTUNG-AENDERN-IM-LAUFENDEN-TURNIER (hf-xos.18): @W2A-006 Verlauf nicht gebaut – kein Verlauf für Regeländerungen
  // (`BracketLogKind` kennt nur Gleichstand und Besetzung, es gibt keine Anzeige). Der Test prüft nur Sichtbares nach der Änderung;
  // wo der Verlauf sitzt (Server, Anzeige), entscheidet der Bau, dann ist der Zugriff in diesem Test umzuhängen, nicht abzuschwächen.
  it.fails('@W2A-006 [App] laufendes Turnier, Punkteschema 3/1/0 → 2/1/0: der sichtbare Verlauf zeigt den Eintrag „3/1/0 → 2/1/0“ mit Zeit und Person', async () => {
    zeige(laufendes(false));
    waehlePunkteschema210();
    const eintrag = (await screen.findByRole('list', { name: /Verlauf/i })).querySelector('li');
    expect(eintrag?.textContent).toMatch(/3\/1\/0\s*(→|->)\s*2\/1\/0/);
    expect(eintrag?.querySelector('time')).not.toBeNull(); // Zeit
    expect(eintrag?.textContent).toContain('Olli'); // Person (angemeldete Leitung im Test)
  });
});
