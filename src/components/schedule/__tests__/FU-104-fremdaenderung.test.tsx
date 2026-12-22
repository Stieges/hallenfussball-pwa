/**
 * @FU-104 „Ändert ein anderes Gerät genau dieses Spiel, wird der angefangene Eintrag nicht still gespeichert“
 * (Befund C-SCHNELLEINGABE-FREMDAENDERUNG-STILL; Record plattform/2026-09-24_fundament-gemeinsamer-stand).
 *   Gegeben Olli hat im Spielplan im Feld für FC Nord von Spiel 9 „1“ getippt und noch nicht bestätigt
 *   Wenn Tom auf seinem Gerät für Spiel 9 das Ergebnis 3:1 einträgt
 *   Dann sieht Olli den Hinweis „Ergebnis wurde inzwischen von Tom geändert (jetzt 3:1)“
 *   Und Ollis angefangener Eintrag wird nicht gespeichert, solange er ihn nicht bewusst neu bestätigt
 * Zwei Ausgangslagen für „Tom trägt 3:1 ein“: Spiel 9 ist danach beendet (Felder weg) bzw. noch geplant mit Stand 3:1
 * (Befund: „0“ + Enter speicherte still 30:1). Ohne bekannten Namen: „von einem anderen Gerät“.
 * Gegenbeispiele: Änderung an Spiel 7 → kein Hinweis; Ollis eigenes Speichern → kein Hinweis.
 */
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.unmock('i18next');
vi.unmock('react-i18next');
import { initRealDeI18n } from '../../../test/realDeI18n';
await initRealDeI18n();

import type { ScheduledMatch } from '../../../core/generators';
import { teamSlot } from '../../../core/models/matchSlot';
import { testUuid } from '../../../test/testIds';
import { zeigeHandyAnsicht, entferneHandyAnsicht } from '../../../test/handyAnsicht';
import { FinalStageSchedule } from '../FinalStageSchedule';
import { MatchScoreCell } from '../MatchScoreCell';
import { matchOf, viewOf, type Cache } from './scheduleViewFixture';

vi.mock('../../../hooks/useLiveMatches', () => ({ useLiveMatches: () => ({ liveMatches: new Map() }) }));

const NORD = testUuid(1);
const SUED = testUuid(2);
const MITTE = testUuid(3);
const BERG = testUuid(4);
const SPIEL_9 = testUuid(109);
const SPIEL_7 = testUuid(107);
const teams = [{ id: NORD, name: 'FC Nord' }, { id: SUED, name: 'SV Süd' }, { id: MITTE, name: 'SG Mitte' }, { id: BERG, name: 'DJK Berg' }];
const HINWEIS_TOM = 'Ergebnis wurde inzwischen von Tom geändert (jetzt 3:1)';
const HINWEIS_OHNE_NAME = 'Ergebnis wurde inzwischen von einem anderen Gerät geändert (jetzt 3:1)';

function spiele(spiel9: Partial<ScheduledMatch> = {}, spiel7: Partial<ScheduledMatch> = {}): ScheduledMatch[] {
  const start = new Date('2026-11-14T14:20:00');
  const base = { field: 1, startTime: start, endTime: start, duration: 10, phase: 'semifinal' as const, isFinal: true };
  return [
    { ...base, id: SPIEL_9, matchNumber: 9, time: '14:20', homeTeam: 'FC Nord', awayTeam: 'SV Süd', originalTeamA: NORD, originalTeamB: SUED, slotA: teamSlot(NORD), slotB: teamSlot(SUED), label: '1. Halbfinale', scoreB: 2, ...spiel9 },
    { ...base, id: SPIEL_7, matchNumber: 7, time: '14:05', homeTeam: 'SG Mitte', awayTeam: 'DJK Berg', originalTeamA: MITTE, originalTeamB: BERG, slotA: teamSlot(MITTE), slotB: teamSlot(BERG), label: '2. Halbfinale', ...spiel7 },
  ];
}

const ansicht = (matches: ScheduledMatch[], spiel9: Cache = {}, spiel7: Cache = {}) =>
  ({ teams, view: viewOf([matchOf(matches[0], spiel9), matchOf(matches[1], spiel7)], teams) });

/** Tom trägt 3:1 ein: Spiel 9 ist danach beendet, oder es steht (z. B. bei einer Teil-Zeile) noch geplant mit 3:1. */
const tomTraegtEin = {
  beendet: () => {
    const neu = spiele({ scoreA: 3, scoreB: 1 });
    return { matches: neu, tournament: ansicht(neu, { matchStatus: 'finished', scoreA: 3, scoreB: 1 }) };
  },
  geplant: () => {
    const neu = spiele({ scoreA: 3, scoreB: 1 });
    return { matches: neu, tournament: ansicht(neu) };
  },
};

describe.each([
  ['Finalrunden-Tabelle (Laptop)', 'match', 'score-changed'],
  ['Finalrunden-Karte (Handy)', 'final', 'final-score-changed'],
] as const)('@FU-104 C-SCHNELLEINGABE-FREMDAENDERUNG-STILL %s: Änderung genau dieses Spiels von außen', (_ansicht, prefix, hinweisId) => {
  const feld = (seite: 'home' | 'away') => screen.getByTestId<HTMLInputElement>(`${prefix}-score-input-${SPIEL_9}-${seite}`);
  if (prefix === 'final') { beforeEach(zeigeHandyAnsicht); afterEach(entferneHandyAnsicht); } // jsdom zeigt die Karte nicht von selbst (Medienabfrage)
  const hinweis = () => screen.queryByTestId(`${hinweisId}-${SPIEL_9}`);
  const speichern = () => screen.getByTestId<HTMLButtonElement>(`${prefix}-score-save-${SPIEL_9}`);

  async function olliTipptEins(changeAuthorOf: ((id: string) => Promise<string | null>) | undefined = async () => 'Tom') {
    const user = userEvent.setup();
    const onScoreChange = vi.fn();
    const erst = spiele();
    const utils = render(<FinalStageSchedule matches={erst} tournament={ansicht(erst)} editable onScoreChange={onScoreChange} changeAuthorOf={changeAuthorOf} />);
    await user.click(feld('home'));
    await user.keyboard('1');
    const neu = (stand: { matches: ScheduledMatch[]; tournament: ReturnType<typeof ansicht> }) =>
      utils.rerender(<FinalStageSchedule matches={stand.matches} tournament={stand.tournament} editable onScoreChange={onScoreChange} changeAuthorOf={changeAuthorOf} />);
    return { user, onScoreChange, neu };
  }

  it('@FU-104 Tom trägt 3:1 ein, Spiel 9 ist beendet: Olli sieht „… von Tom geändert (jetzt 3:1)“, nichts von Olli gespeichert', async () => {
    const { onScoreChange, neu } = await olliTipptEins();
    neu(tomTraegtEin.beendet());

    expect(await screen.findByText(HINWEIS_TOM)).toBeTruthy();
    expect(hinweis()?.textContent).toContain(HINWEIS_TOM);
    expect(onScoreChange).not.toHaveBeenCalled();
  });

  it('@FU-104 Spiel 9 steht noch geplant mit 3:1: Hinweis, „0“ + „Ergebnis speichern“ speichert nichts (nicht still 30:1), Ollis „10“ bleibt sichtbar', async () => {
    const { user, onScoreChange, neu } = await olliTipptEins();
    neu(tomTraegtEin.geplant());

    expect(await screen.findByText(HINWEIS_TOM)).toBeTruthy();
    await user.keyboard('0');
    await user.tab();
    expect(speichern().disabled).toBe(true); // solange der Hinweis steht, lässt sich nichts senden
    await user.click(speichern());
    expect(onScoreChange).not.toHaveBeenCalled();
    expect(feld('home').value).toBe('10');
  });

  it('@FU-104 bewusst neu bestätigt („Meine Eingabe behalten“, dann „Ergebnis speichern“): erst dann wird Ollis 10:2 gesendet', async () => {
    const { user, onScoreChange, neu } = await olliTipptEins();
    neu(tomTraegtEin.geplant());
    await user.keyboard('0');
    await user.click(await screen.findByTestId(`${hinweisId}-keep-${SPIEL_9}`));
    expect(onScoreChange).not.toHaveBeenCalled();
    expect(hinweis()).toBeNull();

    await user.click(speichern());
    expect(onScoreChange).toHaveBeenCalledTimes(1);
    expect(onScoreChange).toHaveBeenCalledWith(SPIEL_9, 10, 2);
  });

  it('@FU-104 Spiel 9 ist beendet: der Hinweis steht ohne Knopf „Meine Eingabe behalten“ (eintragen geht nur noch über Korrigieren)', async () => {
    const { neu } = await olliTipptEins();
    neu(tomTraegtEin.beendet());
    expect(await screen.findByText(HINWEIS_TOM)).toBeTruthy();
    expect(screen.queryByTestId(`${hinweisId}-keep-${SPIEL_9}`)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Meine Eingabe behalten' })).toBeNull();
  });

  it('@FU-104 Escape verwirft Ollis Eintrag: die Felder zeigen 3:1, der Hinweis ist weg, danach speichert „4“ + „Ergebnis speichern“ normal 4:1', async () => {
    const { user, onScoreChange, neu } = await olliTipptEins();
    neu(tomTraegtEin.geplant());
    expect(await screen.findByText(HINWEIS_TOM)).toBeTruthy();

    await user.keyboard('{Escape}');
    expect([feld('home').value, feld('away').value]).toEqual(['3', '1']);
    expect(hinweis()).toBeNull();

    await user.click(feld('home'));
    await user.keyboard('{Backspace}4');
    await user.click(speichern());
    expect(onScoreChange).toHaveBeenCalledTimes(1);
    expect(onScoreChange).toHaveBeenCalledWith(SPIEL_9, 4, 1);
  });

  it('@FU-104 ohne bekannten Namen: „… von einem anderen Gerät geändert (jetzt 3:1)“', async () => {
    const { neu } = await olliTipptEins(async () => null);
    neu(tomTraegtEin.beendet());
    expect(await screen.findByText(HINWEIS_OHNE_NAME)).toBeTruthy();
  });

  it('@FU-104 Gegenbeispiel: Spiel 7 bekommt 3:1 – kein Hinweis, Ollis „1“ bleibt', async () => {
    const { onScoreChange, neu } = await olliTipptEins();
    const anders = spiele({}, { scoreA: 3, scoreB: 1 });
    neu({ matches: anders, tournament: ansicht(anders, {}, { matchStatus: 'finished', scoreA: 3, scoreB: 1 }) });
    await Promise.resolve();

    expect(hinweis()).toBeNull();
    expect(screen.queryByText(HINWEIS_TOM)).toBeNull();
    expect(feld('home').value).toBe('1');
    expect(onScoreChange).not.toHaveBeenCalled();
  });

  it('@FU-104 Gegenbeispiel: Ollis eigenes Speichern (10:2 kommt zurück) zeigt keinen Hinweis', async () => {
    const { user, onScoreChange, neu } = await olliTipptEins();
    await user.keyboard('0');
    await user.click(speichern());
    expect(onScoreChange).toHaveBeenCalledWith(SPIEL_9, 10, 2);
    const eigen = spiele({ scoreA: 10, scoreB: 2 });
    neu({ matches: eigen, tournament: ansicht(eigen, { matchStatus: 'finished', scoreA: 10, scoreB: 2 }) });
    await Promise.resolve();

    expect(hinweis()).toBeNull();
    expect(screen.queryByText(/inzwischen/)).toBeNull();
  });
});

/**
 * Echo des eigenen Speicherns (Review Kurzblick Fixrunde 1, K3): Ollis eigener Stand ist keine Änderung von außen, auch wenn
 * er in Schritten ankommt (P3) oder nach einer fremden Änderung (P5); nach „Nein“/Ablehnung gilt ein später gleicher Stand
 * eines anderen Geräts aber wieder als fremd (P9).
 */
describe('@FU-104 C-SCHNELLEINGABE-FREMDAENDERUNG-STILL eigenes Speichern gegen Änderung von außen (Zelle)', () => {
  const ID = 'spiel-9';
  function zelle(scoreA: number | undefined, scoreB: number | undefined, onScoreChange: (a: number, b: number) => Promise<boolean> | undefined = vi.fn()) {
    const props = { matchId: ID, editable: true, isFinished: false, onScoreChange, changeAuthorOf: async () => 'Tom' };
    const utils = render(<MatchScoreCell {...props} scoreA={scoreA} scoreB={scoreB} />);
    const stand = (a: number | undefined, b: number | undefined) => utils.rerender(<MatchScoreCell {...props} scoreA={a} scoreB={b} />);
    const [fcNord, svSued] = utils.getAllByRole('textbox') as HTMLInputElement[];
    return { stand, fcNord, svSued };
  }
  const hinweis = () => screen.queryByTestId(`score-changed-${ID}`);
  const speichern = () => screen.getByTestId(`match-score-save-${ID}`);

  it('@FU-104 Gegenbeispiel P3: Ollis 3:1 kommt in zwei Schritten zurück (erst 3, dann 1) – kein Hinweis, die Felder zeigen 3:1', async () => {
    const user = userEvent.setup();
    const { stand, fcNord, svSued } = zelle(undefined, undefined);
    await user.click(fcNord);
    await user.keyboard('3');
    await user.click(svSued);
    await user.keyboard('1');
    await user.click(speichern());

    stand(3, undefined);
    expect(hinweis()).toBeNull();
    expect([fcNord.value, svSued.value]).toEqual(['3', '1']);
    stand(3, 1);
    expect(hinweis()).toBeNull();
    expect([fcNord.value, svSued.value]).toEqual(['3', '1']);
  });

  it('@FU-104 Gegenbeispiel P5: erst Toms 3:1, danach kommt Ollis gesendetes 10:2 an – am Ende kein Hinweis, die Felder zeigen 10:2', async () => {
    const user = userEvent.setup();
    const { stand, fcNord, svSued } = zelle(undefined, 2);
    await user.click(fcNord);
    await user.keyboard('10');
    await user.click(speichern());

    stand(3, 1);
    expect(await screen.findByText(HINWEIS_TOM)).toBeTruthy();
    stand(10, 2);
    expect(hinweis()).toBeNull();
    expect([fcNord.value, svSued.value]).toEqual(['10', '2']);
  });

  it('@FU-104 P9: nach „Nein“ tippt Olli erneut 10, Tom trägt genau 10:2 ein – Hinweis statt stillem Ersetzen', async () => {
    const user = userEvent.setup();
    const { stand, fcNord } = zelle(undefined, 2, vi.fn().mockResolvedValue(false));
    await user.click(fcNord);
    await user.keyboard('10');
    await user.click(speichern());
    await waitFor(() => expect(fcNord.value).toBe(''));
    await user.click(fcNord);
    await user.keyboard('10');

    stand(10, 2);
    expect(await screen.findByText('Ergebnis wurde inzwischen von Tom geändert (jetzt 10:2)')).toBeTruthy();
  });
});
