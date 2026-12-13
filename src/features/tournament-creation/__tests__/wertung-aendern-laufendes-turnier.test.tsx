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
import { screen, fireEvent, within, waitFor } from '@testing-library/react';
import { ToastProvider } from '../../../components/ui/Toast/ToastContext';
import { renderInRouter, oeffneAlleAbschnitte } from '../../../__tests__/helpers/b03PlatzhalterHarness';
import { Step2_ModeAndSystem } from '../Step2_ModeAndSystem';
import { createMockTournament } from '../../../test/factories';
import { resolveSlot } from '../../../core/models/matchSlot';
import { groupRank, testUuid, vs } from '../../../test/matchSlotFixtures';
import { groupState } from '../../../core/services/GroupCompletionService';
import { BFV_ORDER, POINTS_310 } from '../../../core/standings/__tests__/fixtures';
import type { Match, Team, Tournament } from '../../../types/tournament';

const { ANGEMELDET } = vi.hoisted(() => ({ ANGEMELDET: 'Olli' }));
vi.mock('../../auth/hooks/useAuth', () => ({
  useAuth: () => ({ isAuthenticated: true, user: { id: 'user-1', name: ANGEMELDET } }),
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

/** Primärknopf des Dialogs (`data-primary`, wie die Projekt-Dialoge); nur diese Hilfe kennt die Bedienung. */
const bestaetigeFolgen = (dialog: HTMLElement): void => {
  const knopf = within(dialog).getAllByRole('button').find((b) => b.hasAttribute('data-primary'));
  expect(knopf).toBeDefined();
  fireEvent.click(knopf!);
};

/**
 * Text der Folge für ein Halbfinale im Dialog (Zeile oder Satzteil – der Bau legt die Form fest): nur der Abschnitt vom
 * eigenen Halbfinale bis zum nächsten anderen, damit ein Satz für beide Halbfinals nicht beide erfüllt; leer, wenn nicht gefunden.
 */
const folgenZeile = (dialog: HTMLElement, halbfinale: string): string => {
  const andere = ['1. Halbfinale', '2. Halbfinale'].filter((h) => h !== halbfinale);
  const element = Array.from(dialog.querySelectorAll<HTMLElement>('li, tr, [role="row"], [role="listitem"], span, p'))
    .filter((e) => (e.textContent ?? '').includes(halbfinale))
    .sort((x, y) => (x.textContent ?? '').length - (y.textContent ?? '').length)[0];
  if (element === undefined) {
    return '';
  }
  const text = element.textContent ?? '';
  const rest = text.slice(text.indexOf(halbfinale) + halbfinale.length);
  const ende = Math.min(rest.length, ...andere.map((h) => rest.indexOf(h)).filter((i) => i >= 0));
  return rest.slice(0, ende);
};

/** Ist die Seite des Spiels als neu besetzt markiert? Der Bau legt den Ort fest (Spielplan, Cockpit, Daten, @TM-071); hier: Text auf dem Schirm nach Schließen des Dialogs. */
const istNeuBesetztMarkiert = (halbfinale: string): boolean =>
  screen.queryAllByText(new RegExp(`${halbfinale}.*neu besetzt|neu besetzt.*${halbfinale}`, 'is')).length > 0
  || screen.queryAllByText(/neu besetzt/i).length >= 2;

/** Einträge des sichtbaren Verlaufs; der Bau legt Ort und Form fest. */
const verlaufseintraege = async (): Promise<HTMLElement[]> => {
  const liste = await screen.findByRole('list', { name: /Verlauf/i });
  return Array.from(liste.querySelectorAll<HTMLElement>('li'));
};

/** Enthält der Eintrag eine Zeitangabe (Zeitelement oder Uhrzeit/Datum im Text)? */
const hatZeit = (eintrag: HTMLElement): boolean =>
  eintrag.querySelector('time') !== null || /\d{1,2}[:.]\d{2}|\d{1,2}\.\d{1,2}\.\d{2,4}|\d{4}-\d{2}-\d{2}/.test(eintrag.textContent ?? '');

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
    for (const halbfinale of ['1. Halbfinale', '2. Halbfinale']) {
      expect(folgenZeile(dialog, halbfinale)).toMatch(/SV Süd/);
      expect(folgenZeile(dialog, halbfinale)).toMatch(/FC Nord/); // beide Namen; die Richtung beweist die Besetzung danach
    }
    bestaetigeFolgen(dialog);
    await waitFor(() => { expect(screen.queryByRole('dialog')).toBeNull(); }); // Marke erst prüfen, wenn der Dialog zu ist
    const seiteOf = (id: string, side: 'slotA' | 'slotB') => stand.formData.matches?.find((m) => m.id === id)?.[side];
    expect(seiteOf('hf1', 'slotA')).toMatchObject({ kind: 'team', teamId: SUED });
    expect(seiteOf('hf2', 'slotB')).toMatchObject({ kind: 'team', teamId: NORD });
    expect(istNeuBesetztMarkiert('1. Halbfinale')).toBe(true);
    expect(istNeuBesetztMarkiert('2. Halbfinale')).toBe(true);
    expect(groupState(stand.formData as Tournament, 'A')).toBe('completed'); // abgeschlossen, nicht „Besetzung prüfen“
  });

  // Befund C-WERTUNG-AENDERN-IM-LAUFENDEN-TURNIER (hf-xos.18): @W2A-006 Verlauf nicht gebaut – kein Verlauf für Regeländerungen
  // (`BracketLogKind` kennt nur Gleichstand und Besetzung, es gibt keine Anzeige). Der Test prüft nur Sichtbares nach der Änderung;
  // wo der Verlauf sitzt (Server, Anzeige), entscheidet der Bau, dann ist der Zugriff in diesem Test umzuhängen, nicht abzuschwächen.
  it.fails('@W2A-006 [App] laufendes Turnier, Punkteschema 3/1/0 → 2/1/0: der sichtbare Verlauf zeigt den Eintrag „3/1/0 → 2/1/0“ mit Zeit und Person', async () => {
    zeige(laufendes(false));
    waehlePunkteschema210();
    const eintraege = await verlaufseintraege();
    // ein Eintrag mit alt → neu, Zeit und der angemeldeten Person (eine Quelle mit dem Mock)
    expect(eintraege.some((e) => /3\D1\D0.*2\D1\D0/.test(e.textContent ?? '') && hatZeit(e) && (e.textContent ?? '').includes(ANGEMELDET))).toBe(true);
  });
});
