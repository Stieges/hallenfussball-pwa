/**
 * N1, N2, N5: der Spielplan des Nikolaus-Turniers (Meilenstein M-S, Prüfschritt 1). Der Plan stammt aus dem echten Generator (Runden-Spielplan,
 * Eröffnung „guest-opening“); die Schritte lesen ihn aus der Cloud und aus der Oberfläche der Turnierleitung. Alle Schritte hier rühren das
 * Hauptturnier nicht an. N5 (Zeitplan vor dem ersten Anpfiff vorziehen) läuft auf dem Zwilling des Turniers: das Hauptturnier braucht Spiel 1 für N3/N4.
 *
 * Ohne Szenario bleibt „Spielplan zeigt Runden“ (M-S Schritt 1): die Oberfläche kennt keine Runden, die Szenarien @W4-029 bis @W4-031 beschreiben
 * nur die Eigenschaften des Plans (Gleichstand nach jeder Runde, Heim/Gast, Abstand).
 */
import { expect, type Page } from '@playwright/test';
import { E2E_NIKOLAUS_CUPS, E2E_NIKOLAUS_HOST_TEAM_NAMES } from '../../testData';
import { mitEigenenKontexten } from './eigeneKontexte';
import { berlinZeit, stelleMonitorUhr, stelleServerZeit } from './monitorUhr';
import { expectPageAnchor, expectSollMarker, getRows, vorbedingung } from './shared';
import { openCockpit } from '../../engineHelpers';
import { ZUSCHAUER_FRIST_MS } from '../../helpers';
import { fetchNikolausSpiele, handyKontext, ladeSpielplan, NIKOLAUS, openNikolausPath, paarung, spielnummer, type NikolausMatch } from './nikolaus-shared';
import type { StepContext, TurniertagStep } from './types';

const ZWILLING = E2E_NIKOLAUS_CUPS.zeitplan;

/** Spiele je Team nach Spiel `bis` (nach der gespeicherten Spielnummer, nicht nach dem Listenplatz). */
function spieleJeTeam(spiele: readonly NikolausMatch[], bis: number): Map<string, number> {
  const zaehler = new Map<string, number>();
  for (const spiel of spiele.filter((s) => spielnummer(s) <= bis)) {
    for (const id of [spiel.team_a_id, spiel.team_b_id]) {
      zaehler.set(id, (zaehler.get(id) ?? 0) + 1);
    }
  }
  return zaehler;
}

/** N1a: nach Spiel 3, 6, 9, 12 und 15 haben alle Teams gleich viele Spiele, nie hat eines mehr als ein Spiel mehr als ein anderes (@W4-029). */
async function rundenGleichstand(): Promise<void> {
  const { spiele } = await ladeSpielplan();
  for (const bis of [3, 6, 9, 12, 15]) {
    const zaehler = spieleJeTeam(spiele, bis);
    expect(zaehler.size, `nach Spiel ${bis} haben alle sechs Teams gespielt`).toBe(6);
    expect(new Set(zaehler.values()).size, `nach Spiel ${bis} haben alle gleich viele Spiele`).toBe(1);
  }
  for (let bis = 1; bis <= 15; bis++) {
    const werte = [...spieleJeTeam(spiele, bis).values()];
    expect(werte.length === 6 ? Math.max(...werte) - Math.min(...werte) : 1, `nach Spiel ${bis} höchstens 1 Spiel Unterschied`).toBeLessThanOrEqual(1);
  }
}

/** N1b: jedes Team hat 2 oder 3 Heimspiele und ist nie dreimal hintereinander Heim- oder Gastmannschaft (@W4-030). */
async function heimGastWechsel(): Promise<void> {
  const { spiele: geladen, namen } = await ladeSpielplan();
  const spiele = [...geladen].sort((a, b) => spielnummer(a) - spielnummer(b));
  for (const [teamId, name] of namen) {
    const seiten = spiele
      .filter((s) => s.team_a_id === teamId || s.team_b_id === teamId)
      .map((s) => (s.team_a_id === teamId ? 'H' : 'G'))
      .join('');
    const heim = [...seiten].filter((seite) => seite === 'H').length;
    expect([2, 3], `${name}: ${seiten}`).toContain(heim);
    expect(seiten, name).not.toMatch(/HHH|GGG/);
  }
}

/** N1c: zwischen zwei Spielen desselben Teams liegt mindestens ein Spiel, so wie der DFB-Schlüssel für 6 Teams es verlangt (@W4-031). */
async function abstand(): Promise<void> {
  const { spiele, namen } = await ladeSpielplan();
  for (const [teamId, name] of namen) {
    const nummern = spiele.filter((s) => s.team_a_id === teamId || s.team_b_id === teamId).map(spielnummer);
    expect(nummern, `${name} spielt fünfmal`).toHaveLength(5);
    for (let i = 1; i < nummern.length; i++) {
      expect(nummern[i] - nummern[i - 1] - 1, `${name}: Spiele zwischen Spiel ${nummern[i - 1]} und ${nummern[i]}`).toBeGreaterThanOrEqual(1);
    }
  }
}

/** Spielnummer, Uhrzeit und „<Heim> gegen <Gast>“ der Zeilen im Spielplan als „<Nr> <HH:MM> <Heim> gegen <Gast>“, nach Spielnummer sortiert (Beschriftung „Spiel <Nr>: …“, @SL-049). */
async function zeilenImSpielplan(seite: Page): Promise<string[]> {
  const gesehen = new Map<number, string>();
  await expect(async () => {
    for (const bruchteil of [0, 0.5, 1]) {
      await seite.evaluate((f) => window.scrollTo(0, document.body.scrollHeight * f), bruchteil);
      await seite.waitForTimeout(200);
      const zeilen = await seite.getByRole('article').or(seite.getByRole('row')).evaluateAll((els) =>
        els.map((el) => ({ label: el.getAttribute('aria-label') ?? '', text: (el as HTMLElement).innerText.trim() }))
      );
      for (const { label, text } of zeilen) {
        const treffer = /^Spiel (\d+): (.+)$/.exec(label);
        const zeit = /^(\d{2}:\d{2})/.exec(text)?.[1];
        if (treffer && zeit) {
          gesehen.set(Number(treffer[1]), `${treffer[1]} ${zeit} ${treffer[2]}`);
        }
      }
    }
    expect(gesehen.size).toBe(15);
  }).toPass({ timeout: 20000 });
  return [...gesehen.entries()].sort(([a], [b]) => a - b).map(([, zeile]) => zeile);
}

/** N2a: Spiel 1 ist eine Waging-Mannschaft als Heimmannschaft gegen einen Gast, das Vereinsduell liegt in Runde 2 (Spiel 4 bis 6); die Oberfläche zeigt denselben Plan (@W4-027, @W4-033). Hinweis: @W4-027 ist hier nicht trennscharf (Waging 1 steht an erster Stelle der Teamliste, der Rundenplan eröffnet ohnehin mit Team 1 als Heim); belegt ist es durch die Generator-Tests aus #290, @W4-033 trennt. */
async function eroeffnungWaging({ asRole }: StepContext): Promise<void> {
  const { spiele, namen } = await ladeSpielplan();
  const [waging1, waging2] = E2E_NIKOLAUS_HOST_TEAM_NAMES;
  const heim = namen.get(spiele[0].team_a_id) ?? '';
  const gast = namen.get(spiele[0].team_b_id) ?? '';
  expect([waging1, waging2], `Spiel 1: ${heim} gegen ${gast}`).toContain(heim);
  expect([waging1, waging2], 'Spiel 1 ist gegen einen Gast').not.toContain(gast);
  const duell = spiele.flatMap((s) => ([waging1, waging2].includes(namen.get(s.team_a_id) as never) && [waging1, waging2].includes(namen.get(s.team_b_id) as never) ? [spielnummer(s)] : []));
  expect(duell, 'das Vereinsduell liegt in Runde 2 (Spiel 4 bis 6)').toHaveLength(1);
  expect(duell[0]).toBeGreaterThanOrEqual(4);
  expect(duell[0]).toBeLessThanOrEqual(6);

  const ownerPage = await asRole('owner');
  await openNikolausPath(ownerPage, '/schedule');
  await expectPageAnchor(ownerPage.getByRole('button', { name: 'Spielplan bearbeiten' }), 'Spielplan der Turnierleitung');
  expect(await zeilenImSpielplan(ownerPage), 'der Spielplan der Turnierleitung zeigt den Plan der Cloud mit denselben Spielnummern (@SL-049)').toEqual(spiele.map((s) => `${spielnummer(s)} ${(s.scheduled_start ?? '').slice(0, 5)} ${paarung(s, namen)}`));
}

/**
 * N2b: im Assistenten (Turnier bearbeiten, Schritt „Teams“) stehen „TSV Waging 1“ und „TSV Waging 2“ als Mannschaften des Veranstalters markiert,
 * alle anderen nicht; bei zwei Markierten erscheint die Wahl der Eröffnung mit der Voreinstellung „Ein Team eröffnet als Heim“, und die Übersicht
 * nennt beide (@W4-034, @W4-033). Es wird nichts geändert und nichts gespeichert (nur Lesen im Assistenten).
 */
async function markierungImAssistenten({ asRole }: StepContext): Promise<void> {
  const ownerPage = await asRole('owner');
  await openNikolausPath(ownerPage, '/edit?step=5');
  await expectPageAnchor(ownerPage.getByTestId('wizard-add-team'), 'Assistent, Schritt Teams');
  const feld = (name: (typeof E2E_NIKOLAUS_HOST_TEAM_NAMES)[number] | 'DJK Kammer') => ownerPage.getByTestId(`wizard-host-team-${NIKOLAUS.teamId(name)}`);
  for (const name of E2E_NIKOLAUS_HOST_TEAM_NAMES) {
    await expect(feld(name), `${name} ist als Mannschaft des Veranstalters markiert`).toBeChecked();
  }
  await expect(feld('DJK Kammer'), 'DJK Kammer ist nicht markiert').not.toBeChecked();
  await expect(ownerPage.getByTestId('wizard-host-choice'), 'bei zwei Markierten erscheint die Wahl der Eröffnung').toBeVisible();
  await expect(ownerPage.getByTestId('wizard-opening-guest-opening'), 'Voreinstellung „Ein Team eröffnet als Heim“').toHaveAttribute('aria-checked', 'true');
  await ownerPage.getByTestId('wizard-footer-bar').getByRole('button', { name: 'Weiter' }).click();
  await expect(ownerPage.getByTestId('host-summary-teams'), 'die Übersicht nennt beide Mannschaften des Veranstalters').toHaveText('TSV Waging 1, TSV Waging 2');
}

/**
 * N5: vor dem ersten Anpfiff (Zwilling des Turniers, kein Spiel angepfiffen) zieht die Turnierleitung den ganzen Zeitplan um 15 Minuten vor.
 * Zuschauer-Seite, Hallenmonitor und Toms Helfer-Handy liegen offen: die Zuschauer-Seite zeigt es ohne Neuladen innerhalb von 12 Sekunden (`ZUSCHAUER_FRIST_MS`), Spiel 1 mit „(war 16:30)“,
 * Spiel 2 um 16:25; Toms Helfer-Handy zeigt Spiel 1 um 16:15 und lässt es anpfeifen (@ZP-089, @ZP-090).
 * Uhrzeit: Turnierleitung und Monitor rechnen mit der Serverzeit; sie wird auf den Turniertag gestellt (Turnierleitung kurz nach
 * 16:09, damit „in 5 Minuten“ gilt; Monitor 16:12, damit 16:15 innerhalb seiner Vorlaufzeit liegt).
 */
async function zeitplanVorziehen({ asRole, browser }: StepContext): Promise<void> {
  const spiele = await vorbedingung('Zwilling laden, kein Spiel angepfiffen', async () => {
    const { spiele: geladen } = await ladeSpielplan(ZWILLING);
    expect(geladen.map((s) => s.actual_start), 'im Zwilling ist noch kein Spiel angepfiffen').toEqual(geladen.map(() => null));
    return geladen;
  });
  const [turnier] = await getRows<{ date: string }>(`tournaments?id=eq.${ZWILLING.tournamentId}&select=date`, 'Turniertag des Zwillings');
  const zuschauerKontext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const zuschauer = await zuschauerKontext.newPage();
  await zuschauer.goto(`/#/live/${ZWILLING.shareCode}`);
  await expectPageAnchor(zuschauer.getByRole('heading', { level: 1 }).first(), 'Zuschauer-Seite des Zwillings');
  const monitor = await (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
  await stelleMonitorUhr(monitor, berlinZeit(turnier.date, '16:12'));
  await monitor.goto(`/#/display/${ZWILLING.tournamentId}/${ZWILLING.monitorId}`);
  const { page: tom } = await handyKontext(browser, 'helper');
  await openCockpit(tom, ZWILLING.tournamentId, spiele[0].id);
  await expectPageAnchor(tom.getByTestId('team-name-home'), 'Cockpit von Spiel 1 auf Toms Helfer-Handy');

  const ownerPage = await asRole('owner');
  await stelleServerZeit(ownerPage, berlinZeit(turnier.date, '16:09') + 5000);
  await openNikolausPath(ownerPage, '/schedule', ZWILLING);
  await expectPageAnchor(ownerPage.getByRole('button', { name: 'Spielplan bearbeiten' }), 'Spielplan der Turnierleitung');
  await expectSollMarker(ownerPage, 'schedule-shift-button');
  await ownerPage.getByTestId('schedule-shift-button').click();
  // B-26: „ab Spiel 1“, „Vorziehen“, „15 Minuten“ (ein Feld: kein Feldwahl-Schritt, Mockup E4)
  await ownerPage.getByTestId('time-shift-mode-match').click();
  await ownerPage.getByTestId('time-shift-from-match').selectOption(spiele[0].id);
  await ownerPage.getByTestId('time-shift-direction-earlier').click();
  await ownerPage.getByTestId('time-shift-quick-15').click();
  await expect(ownerPage.getByTestId('time-shift-summary')).toContainText('Spiel 1 beginnt um 16:15 statt 16:30 · 15 Spiele rücken 15 Minuten vor · neues Ende 18:45', { timeout: 5000 });
  await expect(ownerPage.getByTestId('time-shift-warning').filter({ hasText: 'beginnt in' }), 'Warnung, ohne zu sperren').toContainText('Spiel 1 beginnt in 5 Minuten – Teams wissen es evtl. noch nicht');
  await ownerPage.getByRole('button', { name: 'Übernehmen' }).click();
  await expect.poll(async () => (await fetchNikolausSpiele(ZWILLING)).map((s) => s.scheduled_start), { timeout: 10000 }).toEqual(
    spiele.map((_, i) => `${String(16 + Math.floor((15 + i * 10) / 60)).padStart(2, '0')}:${String((15 + i * 10) % 60).padStart(2, '0')}:00`)
  );
  await expect(ownerPage.getByTestId('time-shift-strip'), 'Hinweis nach dem Übernehmen').toContainText('Ausdrucke sind veraltet');
  await expect(ownerPage.getByTestId('time-shift-reprint')).toHaveText('Neu drucken');
  // ohne Neuladen (@ZP-090): Zuschauer-Seite innerhalb von 12 Sekunden, Monitor und Helfer-Handy unverändert innerhalb von 10 Sekunden
  const zeile1 = zuschauer.locator('[aria-label="Spiel 1: TSV Waging 1 gegen TSV 1921 Fridolfing"]:visible');
  const zeile2 = zuschauer.locator('[aria-label="Spiel 2: DJK Otting gegen TSV Petting"]:visible');
  await expect(zeile1, 'Zuschauer-Seite: Spiel 1 um 16:15, (war 16:30)').toContainText(/16:15[\s\S]*\(war 16:30\)/, { timeout: ZUSCHAUER_FRIST_MS });
  await expect(zeile2, 'Zuschauer-Seite: Spiel 2 um 16:25').toContainText('16:25', { timeout: ZUSCHAUER_FRIST_MS });
  const naechstes = monitor.getByTestId('next-slide-area');
  await expect(naechstes, 'Hallenmonitor: Nächstes Spiel').toContainText('Nächstes Spiel', { timeout: 10000 });
  await expect(naechstes, 'Hallenmonitor: 16:15').toContainText('16:15');
  await expect(tom.getByTestId('scoreboard'), 'Toms Helfer-Handy: Spiel 1 um 16:15').toContainText('16:15', { timeout: 10000 });
  await expect(tom.getByTestId('match-start-button'), 'Spiel 1 lässt sich anpfeifen').toBeEnabled();
  // Die offenen Seiten fragen weiter ab: die Uhr-Route des Monitors erst lösen (wartet auf die laufende Abfrage), dann schließen.
  await monitor.unrouteAll({ behavior: 'wait' });
  await monitor.context().close();
  await zuschauerKontext.close();
}

export const steps: readonly TurniertagStep[] = [
  { id: 'N1a', title: 'Spielplan in Runden: nach jeder Runde gleich viele Spiele', scenarios: ['@W4-029'], owner: 'Runden-Spielplan (gebaut, #290)', expectedFail: false, run: rundenGleichstand },
  { id: 'N1b', title: 'Spielplan: kein Team dreimal hintereinander Heim oder Gast', scenarios: ['@W4-030'], owner: 'Runden-Spielplan (gebaut, #290)', expectedFail: false, run: heimGastWechsel },
  { id: 'N1c', title: 'Spielplan: Abstand zwischen zwei Spielen eines Teams wie im DFB-Schlüssel', scenarios: ['@W4-031'], owner: 'Runden-Spielplan (gebaut, #290)', expectedFail: false, run: abstand },
  { id: 'N2a', title: 'Eröffnung: Waging als Heim gegen Gast, Vereinsduell in Runde 2', scenarios: ['@W4-027', '@W4-033'], owner: 'Runden-Spielplan (gebaut, #290)', expectedFail: false, run: eroeffnungWaging },
  { id: 'N2b', title: 'Assistent: Mannschaft des Veranstalters markieren', scenarios: ['@W4-034', '@W4-033'], owner: 'Assistent Veranstalter-Markierung (gebaut, #547)', expectedFail: false, run: markierungImAssistenten },
  { id: 'N5', title: 'Zeitplan vor dem ersten Anpfiff um 15 Minuten vorziehen, Zuschauer und Monitor ohne Neuladen', scenarios: ['@ZP-089', '@ZP-090'], befunde: ['C-MONITOR-OHNE-NAECHSTES-SPIEL'], owner: 'B-26 / B-27', expectedFail: false, run: mitEigenenKontexten(zeitplanVorziehen) },
];
