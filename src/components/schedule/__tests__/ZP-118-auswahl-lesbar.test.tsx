/**
 * @ZP-118 „Im Bearbeiten-Modus am PC sind Feld und Schiedsrichter jedes Spiels lesbar“: in jeder Zeile steht der gewählte
 * Wert ganz da, und ein Vorlesegerät nennt bei jeder Auswahl, wofür sie ist und zu welchem Spiel sie gehört.
 * Ob der Wert samt Pfeil in die Breite passt, misst `tests/e2e/spielplan-bearbeiten-lesbar-zp118.spec.ts`.
 */
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import type { ScheduledMatch } from '../../../core/generators';
import { teamSlot } from '../../../core/models/matchSlot';
import { testUuid } from '../../../test/testIds';
import { createRealI18n, type RealLanguage } from '../../../test/realI18n';
import { FinalStageSchedule } from '../FinalStageSchedule';

vi.unmock('i18next');
vi.unmock('react-i18next');
vi.mock('../../../hooks/useLiveMatches', () => ({ useLiveMatches: () => ({ liveMatches: new Map() }) }));

const NORD = testUuid(1);
const MITTE = testUuid(2);
const teams = [{ id: NORD, name: 'FC Nord' }, { id: MITTE, name: 'SG Mitte' }];
const start = new Date('2026-11-14T14:20:00');
const finale: ScheduledMatch = {
  id: testUuid(101), matchNumber: 12, time: '14:20', field: 11, referee: 2, homeTeam: 'ALT', awayTeam: 'ALT', originalTeamA: NORD, originalTeamB: MITTE,
  slotA: teamSlot(NORD), slotB: teamSlot(MITTE), label: 'Finale', phase: 'final', isFinal: true, startTime: start, endTime: start, duration: 10,
};
const LANG = 'Spielleitung Weißenberger-Unterholzner Nachwuchs';

async function zeige(lng: RealLanguage, spiel: ScheduledMatch = finale) {
  const onFieldChange = vi.fn();
  const onRefereeChange = vi.fn();
  const i18n = await createRealI18n(lng);
  const { container } = render(
    <I18nextProvider i18n={i18n}>
      <FinalStageSchedule
        matches={[spiel]} tournament={{ teams }} editingSchedule onFieldChange={onFieldChange} onRefereeChange={onRefereeChange}
        numberOfFields={11}
        refereeConfig={{ mode: 'organizer', numberOfReferees: 2, refereeNames: { 2: LANG } }}
      />
    </I18nextProvider>,
  );
  return { tabelle: within(container.querySelector<HTMLElement>('.desktop-view')!), karten: within(container.querySelector<HTMLElement>('.mobile-view')!), onFieldChange, onRefereeChange };
}

describe('@ZP-118 Finalrunde im Bearbeiten-Modus', () => {
  it.each([['de', 'Feld, Spiel 12', 'Schiedsrichter, Spiel 12'], ['en', 'Field, match 12', 'Referee, match 12']] as const)('@ZP-118 %s: Tabelle und Karte nennen Zweck und Spiel', async (lng, feld, sr) => {
    const { tabelle, karten } = await zeige(lng);
    // Die Karten blendet erst die Handybreite ein (CSS), deshalb `hidden: true`
    for (const ansicht of [tabelle, karten]) {
      expect(ansicht.getByRole('combobox', { name: feld, hidden: true })).toHaveValue('11');
      expect(ansicht.getByRole('combobox', { name: sr, hidden: true })).toHaveValue('2');
    }
  });

  it('@ZP-118 der gewählte Wert steht als eigener Text da, auch ein langer Name ungekürzt', async () => {
    const { tabelle } = await zeige('de');
    const wert = (name: string) => tabelle.getByRole('combobox', { name }).parentElement?.querySelector('[data-select-value]')?.textContent?.replace(/\u00a0/g, ' ');
    expect(wert('Feld, Spiel 12')).toBe('11');
    expect(wert('Schiedsrichter, Spiel 12')).toBe(`Schiedsrichter 2 (${LANG})`);
  });

  it('@ZP-118 die Auswahl ändert weiterhin Feld und Schiedsrichter', async () => {
    const { tabelle, onFieldChange, onRefereeChange } = await zeige('de');
    fireEvent.change(tabelle.getByRole('combobox', { name: 'Feld, Spiel 12' }), { target: { value: '1' } });
    fireEvent.change(tabelle.getByRole('combobox', { name: 'Schiedsrichter, Spiel 12' }), { target: { value: '' } });
    expect(onFieldChange).toHaveBeenCalledWith(finale.id, 1);
    expect(onRefereeChange).toHaveBeenCalledWith(finale.id, null);
    expect(screen.queryAllByRole('combobox', { name: 'Feld' })).toHaveLength(0);
  });

  it('@ZP-118 steht der gespeicherte Wert nicht mehr zur Auswahl, ist der Kasten nicht leer und nichts wird still geändert', async () => {
    const { tabelle, onFieldChange, onRefereeChange } = await zeige('de', { ...finale, referee: 7, field: 14 });
    for (const [name, wert] of [['Schiedsrichter, Spiel 12', '7'], ['Feld, Spiel 12', '14']] as const) {
      const auswahl = tabelle.getByRole<HTMLSelectElement>('combobox', { name });
      expect(auswahl.value).toBe(wert);
      expect(auswahl.selectedOptions[0]).toHaveTextContent('-');
      expect(auswahl.selectedOptions[0]).toBeDisabled();
      expect(auswahl.parentElement?.querySelector('[data-select-value]')?.textContent).toBe('-');
    }
    expect(onFieldChange).not.toHaveBeenCalled();
    expect(onRefereeChange).not.toHaveBeenCalled();
  });
});
