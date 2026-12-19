/**
 * D9 Halbfinale unentschieden -> Strafstoßschießen. Besitzer: B-09 (Bedienung) / A-14 (Regeln,
 * Pflichttest Elfmeter, 6 Teams in 2 Gruppen à 3 als Durchstich-Variante in A-24).
 * Besitzer: B-09/A-14 -- Soll: Halbfinale 1 (besetzt durch D8) endet 1:1, es geht in die eingestellte Entscheidung
 * (Strafstoßschießen), nach den Schüssen steht `decided_by = 'penalty'` mit Strafstoß-Tabelle.
 * Sichtbares Soll (B-15/B-21): die Zuschauer-Seite zeigt Halbfinale 1 mit 1:1 und Strafstoß-Vermerk.
 * Die Besetzung des Finales mit dem Sieger (@TM-052) prüft der eigene Schritt D9d weiter unten, die Besetzung nach dem Ende von Halbfinale 2
 * (Server, Gerät der Turnierleitung, Zuschauer-Seite; @TM-017, @TM-027) der Schritt D9e (B2, hf-xos.2: der Server besetzt die Folgespiele selbst).
 */
import { expect } from '@playwright/test';
import { E2E_TURNIERTAG_SHARE_CODE } from '../../testData';
import { expectPageAnchor, fetchTurniertagBracket, fetchTurniertagTeams, finalrundeLabelOf, findFinalByLabel, openSpielplanFinalrunde, SOLL_TIMEOUT_MS, vorbedingung } from './shared';
import { neuLaden } from '../../../helpers/neuLaden';
import { appendOwner, eventOf, regularResultEvents } from './playViaRpc';
import type { StepContext, TurniertagStep } from './types';

async function halbfinaleElfmeter({ anonPage }: StepContext): Promise<void> {
  const { finals } = await fetchTurniertagBracket();
  const hf1 = findFinalByLabel(finals, '1. Halbfinale');
  expect(hf1.team_a_id && hf1.team_b_id, 'Halbfinale 1 ist besetzt (hängt an D8)').toBeTruthy();
  const start = Date.now() - 600_000;
  const base = regularResultEvents(hf1, 1, 1, 600_000);
  await vorbedingung('Halbfinale 1 regulär 1:1 spielen', async () => {
    const regular = await appendOwner(hf1.id, base);
    expect(regular.results.map((r) => r.status)).toEqual(base.map(() => 'accepted'));
  });
  // @SL-053: das Halbfinale geht in die eingestellte Entscheidung (Strafstoßschießen direkt, ohne Wahl der Turnierleitung; eine
  // TIEBREAK_CHOICE lehnt der Server dort ab). Vorgabe fünf Schützen je Team (@W2A-012): nach A✓ B✗ A✓ B✗ A✓ B✗ steht 3:0 fest (B kann höchstens 2), ein weiterer Schuss wäre abgelehnt.
  const kicks = [[hf1.team_a_id, true], [hf1.team_b_id, false], [hf1.team_a_id, true], [hf1.team_b_id, false], [hf1.team_a_id, true], [hf1.team_b_id, false]] as const;
  const schuesse = kicks.map(([teamId, scored], i) => eventOf('SHOOTOUT_KICK', start + 110_000 + i * 1000, start, { teamId, payload: { scored } }));
  const shootout = await appendOwner(hf1.id, [...schuesse, eventOf('SHOOTOUT_END', start + 130_000, start)]);
  expect(shootout.results.map((r) => `${r.status}${r.code ? `:${r.code}` : ''}`), 'Strafstöße und Ende werden angenommen').toEqual(shootout.results.map(() => 'accepted'));
  await expect.poll(async () => findFinalByLabel((await fetchTurniertagBracket()).finals, '1. Halbfinale').decided_by, { timeout: SOLL_TIMEOUT_MS }).toBe('penalty');
  // Soll-Wirkung sichtbar (B-15/B-21): die Zuschauer-Seite zeigt das Halbfinale 1 als im
  // Strafstoßschießen entschieden (Ergebnis 1:1 plus Strafstoß-Vermerk in derselben Zeile).
  await anonPage.goto(`/#/live/${E2E_TURNIERTAG_SHARE_CODE}`);
  const zeile = anonPage.locator('tr', { hasText: 'Halbfinale 1' }).first();
  await expectPageAnchor(anonPage.getByRole('heading', { level: 1 }).first(), 'Zuschauer-Seite'); // h1 = Turniertitel, erst mit geladenen Daten
  await expect(zeile, 'Zeile von Halbfinale 1 auf der Zuschauer-Seite').toBeVisible({ timeout: SOLL_TIMEOUT_MS });
  await expect(zeile).toHaveText(/1\s*:\s*1/, { timeout: SOLL_TIMEOUT_MS });
  await expect(zeile, 'Strafstoß-Ergebnis in Klammern, z. B. (4:3)').toHaveText(/\(\s*\d+\s*:\s*\d+\s*(i\. E\.\s*)?\)|Strafstoß/i, { timeout: SOLL_TIMEOUT_MS });
}

/**
 * @TM-052 Teil 2 („Dann ist im Finale die Heimseite …“): Halbfinale 1 ist im Strafstoßschießen entschieden (D9). Dann gehört der Sieger auf die Heimseite des
 * Finales und der Verlierer auf die Heimseite des Spiels um Platz 3. Seit B2 (hf-xos.2) besetzt der SERVER die Folgespiele selbst, sobald ein Finalrunden-Spiel
 * beendet ist (Ausloeser matches_advance_knockout auf matches, Migration 20261130_001). D9 beendet Halbfinale 1 über die Server-Funktion (`appendOwner`), ohne
 * Client; der Schritt prüft deshalb genau die Besetzung am Server, ohne dass ein Gerät etwas auslöst.
 * Der Schritt steht vor D10, das Halbfinale 2 zu Ende bringt – davor ist nur die Heimseite des Finales (Sieger Halbfinale 1) besetzt.
 */
async function siegerRuecktNach(): Promise<void> {
  // Aufbau, den der Schritt nicht prüft: die Spiele sind lesbar, Halbfinale 1 ist entschieden, und die Herkunft der Seiten ist wie im Szenario
  // (Heimseite des Finales = Sieger, Heimseite des Spiels um Platz 3 = Verlierer von Halbfinale 1)
  const hf1 = await vorbedingung('Spiele lesen, Halbfinale 1 im Strafstoßschießen entschieden, Herkunft der Heimseiten laut @TM-052', async () => {
    const { finals } = await fetchTurniertagBracket();
    const halbfinale1 = findFinalByLabel(finals, '1. Halbfinale');
    const endspiel = findFinalByLabel(finals, 'Finale');
    const drittes = findFinalByLabel(finals, 'Spiel um Platz 3');
    expect(halbfinale1.decided_by, 'Halbfinale 1 ist im Strafstoßschießen entschieden (D9)').toBe('penalty');
    expect(endspiel.slot_a_source, 'Heimseite des Finales stammt aus dem Sieger von Halbfinale 1').toMatchObject({ kind: 'matchResult', role: 'winner', matchId: halbfinale1.id });
    expect(drittes.slot_a_source, 'Heimseite des Spiels um Platz 3 stammt aus dem Verlierer von Halbfinale 1').toMatchObject({ kind: 'matchResult', role: 'loser', matchId: halbfinale1.id });
    return halbfinale1;
  });
  // D9: Heim trifft dreimal, Gast einmal (A✓ B✓ A✓ B✗ A✓) – Sieger ist die Heimseite von Halbfinale 1, Verlierer die Gastseite.
  // Mit Zeitgrenze abgelesen (wie D9).
  await expect.poll(async () => {
    const { finals } = await fetchTurniertagBracket();
    return [findFinalByLabel(finals, 'Finale').team_a_id, findFinalByLabel(finals, 'Spiel um Platz 3').team_a_id];
  }, { message: 'Heimseite des Finales = Sieger, Heimseite von Platz 3 = Verlierer von Halbfinale 1', timeout: SOLL_TIMEOUT_MS }).toEqual([hf1.team_a_id, hf1.team_b_id]);
}

/**
 * @TM-017, @TM-052, @TM-027 (B2): Das Halbfinale 2 wird über die Server-Funktion `append_match_events` beendet (Ereignisse wie vom Cockpit: Anpfiff, Tore, Abpfiff;
 * geschrieben als Eigentümer, kein Cockpit-Gerät und kein Helfer). Die Turnierleitung (zweites Gerät, Spielplan der Finalrunde schon offen) gibt NICHTS ein; trotzdem ist das Finale mit dem Sieger
 * beider Halbfinale besetzt und das Spiel um Platz 3 mit beiden Verlierern, am Server, auf dem Gerät der Turnierleitung (nach erneutem Öffnen des Spielplans, das
 * Gerät hat dafür nichts eingegeben) und auf der Zuschauer-Seite.
 * Grenze: Im Turniertag-Cup ist ein Helfer kein Mitglied (D3b); darum schreibt dieser Schritt als Eigentümer, ohne das Gerät der Turnierleitung zu bedienen. Dass
 * auch ein Helfer-Gerät die Besetzung auslöst (kein Recht auf die Paarung nötig), belegt scripts/ko-weiterrueck-check.sh (P-1 @TM-017, Tom im Cockpit).
 * Danach ist Halbfinale 2 beendet (2:1 für die Heimseite); D10 trägt es nicht mehr im Spielplan ein, sondern überspringt diese Vorbedingung.
 */
async function finaleBesetztNachHalbfinale2({ anonPage, asRole }: StepContext): Promise<void> {
  const { hf1, hf2 } = await vorbedingung('Halbfinale 1 entschieden (D9), Halbfinale 2 besetzt und nicht gespielt, die Heimseite des Finales ist besetzt', async () => {
    const { finals } = await fetchTurniertagBracket();
    const halbfinale1 = findFinalByLabel(finals, '1. Halbfinale');
    const halbfinale2 = findFinalByLabel(finals, '2. Halbfinale');
    expect(halbfinale2.team_a_id && halbfinale2.team_b_id, 'Halbfinale 2 ist besetzt (hängt an D8)').toBeTruthy();
    expect(halbfinale2.match_status, 'Halbfinale 2 ist noch nicht gespielt').not.toBe('finished');
    expect(findFinalByLabel(finals, 'Finale').team_b_id, 'die Gastseite des Finales (Sieger Halbfinale 2) ist noch leer').toBeNull();
    return { hf1: halbfinale1, hf2: halbfinale2 };
  });
  // Gerät der Turnierleitung: Spielplan der Finalrunde ist offen, bevor das Cockpit abpfeift; die Turnierleitung gibt danach nichts ein.
  const olli = await asRole('owner');
  await openSpielplanFinalrunde(olli);
  const cockpit = await appendOwner(hf2.id, regularResultEvents(hf2, 2, 1));
  expect(cockpit.results.map((r) => r.status), 'Anpfiff, Tore und Abpfiff werden angenommen').toEqual(cockpit.results.map(() => 'accepted'));
  // Heimseite des Halbfinales 2 gewinnt 2:1: Finale = Sieger Halbfinale 1 gegen Sieger Halbfinale 2, Platz 3 = Verlierer gegen Verlierer.
  await expect.poll(async () => {
    const { finals } = await fetchTurniertagBracket();
    const finale = findFinalByLabel(finals, 'Finale');
    const platz3 = findFinalByLabel(finals, 'Spiel um Platz 3');
    return [finale.team_a_id, finale.team_b_id, platz3.team_a_id, platz3.team_b_id];
  }, { message: 'Finale = Sieger beider Halbfinale, Spiel um Platz 3 = beide Verlierer, ohne Eingabe der Turnierleitung', timeout: SOLL_TIMEOUT_MS * 3 })
    .toEqual([hf1.team_a_id, hf2.team_a_id, hf1.team_b_id, hf2.team_b_id]);
  const { finals } = await fetchTurniertagBracket();
  const teams = new Map((await fetchTurniertagTeams()).map((t) => [t.id, t.name]));
  const name = (id: string | null): string => teams.get(id ?? '') ?? '?';
  const finale = findFinalByLabel(finals, 'Finale');
  const erwartet = `${name(finale.team_a_id)} gegen ${name(finale.team_b_id)}`;
  // Gerät der Turnierleitung: nach erneutem Öffnen steht das Finale besetzt im Spielplan (nichts eingegeben).
  await openSpielplanFinalrunde(olli);
  await expect.poll(() => finalrundeLabelOf(olli, finale, finals), { message: 'Finale im Spielplan der Turnierleitung', timeout: SOLL_TIMEOUT_MS * 5 }).toBe(erwartet);
  // Zuschauer-Seite: das Finale zeigt beide Teams. Ursache des roten Laufs 46435063161 (Screenshot: die Seite zeigte die Paarungen schon besetzt, die Daten waren frisch):
  // die Liste rendert nur Zeilen im Umfeld des sichtbaren Bereichs (siehe finalrundeLabels in shared.ts), die Finale-Zeile stand nicht im Dokument. Darum neu laden und
  // beim Warten über die Seite scrollen; „Halbfinale“ wird ausgeschlossen (\bFinale\b trifft es nicht, die Prüfung nennt es trotzdem ausdrücklich).
  await anonPage.goto(`/#/live/${E2E_TURNIERTAG_SHARE_CODE}`);
  await neuLaden(anonPage);
  await expect.poll(async () => {
    for (const fraction of [0, 0.4, 0.7, 1]) {
      await anonPage.evaluate((f) => window.scrollTo(0, document.body.scrollHeight * f), fraction);
      await anonPage.waitForTimeout(250);
      const zeilen = await anonPage.locator('tr').evaluateAll((els) => els.map((tr) => (tr as HTMLElement).innerText.replace(/\s+/g, ' ').trim()));
      const treffer = zeilen.find((text) => /\bFinale\b/.test(text) && !text.includes('Halbfinale'));
      if (treffer !== undefined) {
        return treffer;
      }
    }
    return '';
  }, { message: 'Zeile des Finales auf der Zuschauer-Seite zeigt beide Teams', timeout: SOLL_TIMEOUT_MS * 5 })
    .toEqual(expect.stringMatching(new RegExp(`${name(finale.team_a_id)}.*${name(finale.team_b_id)}`)));
}

export const steps: readonly TurniertagStep[] = [
  { id: 'D9', title: 'Halbfinale unentschieden: Strafstoßschießen entscheidet', scenarios: ['@SL-053', '@W2A-007'], owner: 'B-09/A-14', expectedFail: false, run: halbfinaleElfmeter },
  { id: 'D9d', title: 'Nach dem Strafstoßschießen von Halbfinale 1 steht dessen Sieger im Finale auf der Heimseite', scenarios: ['@TM-052'], owner: 'B2 (hf-xos.2): der Server besetzt die Folgespiele beim Spielende (Migration 20261130_001)', expectedFail: false, run: siegerRuecktNach },
  { id: 'D9e', title: 'Halbfinale 2 wird über die Server-Funktion beendet: das Finale ist besetzt, ohne Eingabe der Turnierleitung (Server, Spielplan der Turnierleitung nach erneutem Öffnen, Zuschauer-Seite)', scenarios: ['@TM-017', '@TM-052', '@TM-027'], owner: 'B2 (hf-xos.2): der Server besetzt die Folgespiele beim Spielende (Migration 20261130_001)', expectedFail: false, run: finaleBesetztNachHalbfinale2 },
];
