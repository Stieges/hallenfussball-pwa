/**
 * D1 Turnier anlegen (8 Teams, 2 Gruppen + Top 4). Besitzer: B-04 (Wizard) / A-12 (HF-Nummerierung).
 *
 * Heute geht: das Turnier steht (vom Seed über dieselben Generatoren wie der Wizard angelegt) mit
 * 8 Teams in 2 Gruppen, 12 Gruppenspielen und der Finalrunde Halbfinale über Kreuz / Platz 3 /
 * Finale; der Veranstalter sieht es im Dashboard und im Spielplan.
 * "@TM-015 Ein unbesetzter Platz zeigt seine Herkunft": Halbfinale 1 heißt in jeder Ansicht "Erster Gruppe A gegen
 * Zweiter Gruppe B". Die Tabellen und Kästen werden seitenweise gelesen (Heim, dann Gast), nicht als Fließtext.
 */
import { expect } from '@playwright/test';
import { fetchEngineRows } from '../../engineHelpers';
import { E2E_TURNIERTAG_MONITOR_ID, E2E_TURNIERTAG_SHARE_CODE } from '../../testData';
import { berlinZeit, stelleMonitorUhr } from './monitorUhr';
import { appendOwner, finishingEvents, regularResultEvents } from './playViaRpc';
import { expectPageAnchor, fetchTurniertagBracket, fetchTurniertagMatches, fetchTurniertagTeams, finalMatchLabel, finalrundeLabelOf, findFinalByLabel, finalrundeLabels, getRows, openSpielplanFinalrunde, TURNIERTAG_ID, vorbedingung } from './shared';
import type { StepContext, TurniertagStep } from './types';

async function anlegen({ asRole }: StepContext): Promise<void> {
  const teams = await fetchTurniertagTeams();
  expect(teams).toHaveLength(8);
  expect(teams.filter((team) => team.group_letter === 'A')).toHaveLength(4);
  expect(teams.filter((team) => team.group_letter === 'B')).toHaveLength(4);
  const { groupMatches, finals } = await fetchTurniertagBracket();
  expect(groupMatches).toHaveLength(12);
  expect(finals).toHaveLength(4);

  const ownerPage = await asRole('owner');
  await ownerPage.goto('/#/');
  await expect(ownerPage.locator(`[data-testid="tournament-card-${TURNIERTAG_ID}"]`)).toBeVisible({ timeout: 15000 });
  // Der Spielplan der Turnierleitung zeigt Halbfinale über Kreuz, Platz 3 und Finale.
  await openSpielplanFinalrunde(ownerPage);
  expect([...(await finalrundeLabels(ownerPage))].sort()).toEqual(finals.map((match) => finalMatchLabel(match, finals)).sort());
}

/** Ansichten, in denen Halbfinale 1 seine Herkunft zeigt (Beispielzeilen von @TM-015). */
const TM015_VIEWS = ['Spielplan der Turnierleitung', 'Toms Cockpit', 'Hallen-Monitor', 'Zuschaueransicht'] as const;

async function halbfinaleHerkunft(view: (typeof TM015_VIEWS)[number], { asRole, anonPage }: StepContext): Promise<void> {
  const { finals } = await fetchTurniertagBracket();
  if (view === 'Spielplan der Turnierleitung') {
    const ownerPage = await asRole('owner');
    await openSpielplanFinalrunde(ownerPage);
    // Halbfinale 1: Match-ID über seine Bezeichnung ("1. Halbfinale"), dann gezielt seine
    // Karte/Zeile -- nicht die Position in der Anzeige (Reihenfolge der Halbfinale kippt je
    // Seed, eigener Befund für A-12). Die Aussage bleibt: HF1 zeigt "Erster Gruppe A gegen
    // Zweiter Gruppe B".
    const hf = findFinalByLabel(finals, '1. Halbfinale');
    expect(
      await finalrundeLabelOf(ownerPage, hf, finals),
      `Halbfinale 1 (${hf.id}) zeigt "Erster Gruppe A gegen Zweiter Gruppe B"`
    ).toBe('Erster Gruppe A gegen Zweiter Gruppe B');
  } else if (view === 'Toms Cockpit') {
    // Das Cockpit öffnet hier die Turnierleitung; den Helfer-Beitritt prüfen `helfer-beitritt.cloud.spec.ts` und `helfer-team.cloud.spec.ts`.
    // @TM-015: Toms Cockpit zeigt beim Halbfinale 1 die Herkunft beider Plätze, „Erster Gruppe A“ und „Zweiter Gruppe B“, solange die Teams noch offen sind.
    // Die Spielauswahl gibt es im Cockpit nicht mehr (C-COCKPIT-SPIELAUSWAHL); das Spiel steht in der Adresse (`?matchId=`), die Herkunft in der Tafel
    // (Titel „<Seite A> – <Seite B>“, Untertitel „Spiel <Nr> · Feld <n>“). Die Reihenfolge der Spielnummern des Felds (C-SPIELNUMMER-FEHLT,
    // C-FINALRUNDE-REIHENFOLGE, @SL-049, @TM-142: nach den 12 Gruppenspielen ist Halbfinale 1 das Spiel 13) prüft die Datenbank.
    const { groupMatches } = await fetchTurniertagBracket();
    const hf1 = finals.find((match) => match.match_number === groupMatches.length + 1);
    if (!hf1) {
      throw new Error(`Kein Spiel mit der Nummer ${groupMatches.length + 1} in der Finalrunde (Spielnummern: ${finals.map((m) => m.match_number).join(', ')})`);
    }
    expect(hf1.label, `Spiel ${groupMatches.length + 1} der Datenbank ist das 1. Halbfinale`).toBe('1. Halbfinale');
    const nummernDesFelds = (await fetchTurniertagMatches()).filter((match) => match.field === hf1.field).map((match) => match.match_number);
    expect(nummernDesFelds, 'Spielnummern des Felds: aufsteigend in Spielplan-Reihenfolge, kein „13, 14, …, 1, 2“').toEqual([...nummernDesFelds].sort((x, y) => (x ?? 0) - (y ?? 0)));
    const cockpitPage = await asRole('owner');
    await cockpitPage.goto(`/#/tournament/${TURNIERTAG_ID}/live?matchId=${hf1.id}`);
    await cockpitPage.waitForLoadState('networkidle');
    await expectPageAnchor(cockpitPage.getByTestId('cockpit-slim-header'), 'Kopf des Live-Bereichs der Turnierleitung');
    const tafel = cockpitPage.getByTestId('scoreboard');
    await expect(tafel, 'Toms Cockpit zeigt beim Halbfinale 1 „Erster Gruppe A“').toContainText('Erster Gruppe A', { timeout: 5000 });
    await expect(tafel, 'Toms Cockpit zeigt beim Halbfinale 1 „Zweiter Gruppe B“').toContainText('Zweiter Gruppe B');
    await expect(tafel, `die Tafel nennt das Spiel mit seiner Nummer (Spiel ${groupMatches.length + 1})`).toContainText(`Spiel ${groupMatches.length + 1}`);
  } else if (view === 'Hallen-Monitor') {
    // Vorbereitung (E1): nur die Gruppenspiele auf Feld 1 beenden, Feld 2 bleibt offen.
    await vorbedingung('Gruppenspiele auf Feld 1 beenden', async () => {
      const { groupMatches } = await fetchTurniertagBracket();
      for (const match of groupMatches.filter((m) => m.field === 1)) {
        const batch = finishingEvents(await fetchEngineRows(match.id), regularResultEvents(match, 1, 0));
        expect((await appendOwner(match.id, batch)).results.map((r) => r.status), `Feld-1-Vorbereitung ${match.id}`).toEqual(batch.map(() => 'accepted'));
      }
    });
    // Der Monitor zeigt das nächste Spiel erst kurz vor dem Anpfiff (@ZM-138): seine Uhr steht 2 Minuten vor Halbfinale 1.
    const anpfiff = await vorbedingung('Anpfiffzeit von Halbfinale 1', async () => {
      const hf = findFinalByLabel(finals, '1. Halbfinale');
      expect(hf.field, 'Halbfinale 1 liegt auf Feld 1, dem Feld der Live-Folie').toBe(1);
      const [turnier] = await getRows<{ date: string }>(`tournaments?id=eq.${TURNIERTAG_ID}&select=date`, 'Turniertag');
      const [spiel] = await getRows<{ scheduled_start: string }>(`matches?id=eq.${hf.id}&select=scheduled_start`, 'Anpfiff Halbfinale 1');
      return berlinZeit(turnier.date, spiel.scheduled_start);
    });
    await stelleMonitorUhr(anonPage, anpfiff - 2 * 60_000);
    await anonPage.goto(`/#/display/${TURNIERTAG_ID}/${E2E_TURNIERTAG_MONITOR_ID}`);
    const naechstes = anonPage.getByTestId('next-slide-area');
    await expectPageAnchor(naechstes, 'Hallen-Monitor: nächstes Spiel');
    // Heim links, Gast rechts: beide Seiten einzeln, damit eine vertauschte Reihenfolge rot wird.
    await expect(naechstes.getByTestId('live-name-home'), 'Halbfinale 1, erste Seite').toHaveText('Erster Gruppe A', { timeout: 5000 });
    await expect(naechstes.getByTestId('live-name-away'), 'Halbfinale 1, zweite Seite').toHaveText('Zweiter Gruppe B', { timeout: 5000 });
    // Der Monitor fragt weiter ab: die Uhr-Route lösen (wartet auf die laufende Abfrage), bevor der Test die Seite schließt.
    await anonPage.unrouteAll({ behavior: 'wait' });
  } else {
    await anonPage.goto(`/#/live/${E2E_TURNIERTAG_SHARE_CODE}`);
    await anonPage.waitForLoadState('networkidle');
    await expectPageAnchor(anonPage.getByRole('heading', { level: 1 }).first(), 'Zuschaueransicht');
    // Zellenweise (Spalten Heim und Gast der Zeile „Halbfinale 1“), wie beim Spielplan der Turnierleitung.
    const hf = findFinalByLabel(finals, '1. Halbfinale');
    expect(await finalrundeLabelOf(anonPage, hf, finals), `Halbfinale 1 (${hf.id}) in der Zuschaueransicht`).toBe('Erster Gruppe A gegen Zweiter Gruppe B');
  }
}

function tm015Step(view: (typeof TM015_VIEWS)[number]): TurniertagStep {
  return {
    id: `D1 @TM-015 ${view}`,
    title: `Halbfinale 1 zeigt "Erster Gruppe A gegen Zweiter Gruppe B" (${view})`,
    scenarios: view === 'Toms Cockpit' ? ['@TM-015', '@SL-049', '@TM-142'] : ['@TM-015'],
    owner: view === 'Hallen-Monitor' || view === 'Zuschaueransicht' ? 'A-12 (+ B-35 Adapter)' : 'A-12',
    expectedFail: false,
    run: (ctx) => halbfinaleHerkunft(view, ctx),
  };
}

export const steps: readonly TurniertagStep[] = [
  { id: 'D1', title: 'Turnier steht: 8 Teams, 2 Gruppen, Top 4', scenarios: ['@OB-029'], owner: 'B-04/A-12 (Anlegen im Wizard)', expectedFail: false, run: anlegen },
  ...TM015_VIEWS.filter((view) => view !== 'Hallen-Monitor').map(tm015Step),
];

/**
 * @TM-015 "Hallen-Monitor" läuft vor D8: die Vorbereitung beendet nur die Gruppenspiele auf
 * Feld 1, auf Feld 2 laufen Gruppe A und B noch (Szenario-Vorbedingung). HF1 ist dann das
 * nächste Spiel auf Feld 1 und die LiveSlide zeigt kurz vor dem Anpfiff "Erster Gruppe A gegen Zweiter Gruppe B".
 */
export const stepsNachGruppenabschluss: readonly TurniertagStep[] = [tm015Step('Hallen-Monitor')];
