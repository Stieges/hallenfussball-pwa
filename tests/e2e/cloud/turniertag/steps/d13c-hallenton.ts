/**
 * D13c Hallenton (@HT-001, @HT-003 Zeilen 1 und 3): Ollis zweites Gerät wird Hallen-Lautsprecher für Feld 1; die Kopfzeile und
 * die Verwaltung zeigen „bereit“, im Cockpit steht keine Statuszeile (@HT-059). Läuft ein Abschnitt ab, kommt genau ein Ton,
 * beim Anpfiff keiner. Der Ton wird nicht gehört, sondern beobachtet.
 * Läuft auf einer Wegwerf-Kopie des Turniertag-Cups (2 Abschnitte zu 30 Minuten): die Anpfiffe liegen so weit zurück, dass der
 * Abschnitt wenige Sekunden nach dem Eintragen abläuft. Nicht geprüft: „kürzerer“ Halbzeit-Ton und @HT-004 (beide test.fixme
 * in turniertag.spec.ts).
 */
import { expect, test } from '@playwright/test';
import { richteLautsprecherEin, installiereTonSpion, klingtUm, neuesGeraet, oeffneVerwaltung, tonBeginne, warteAufToene } from '../../hallentonHelfer';
import { appendOwner, eventOf } from './playViaRpc';
import { ANCHOR_TIMEOUT_MS, getRows, vorbedingung, type TurniertagMatch } from './shared';
import type { StepContext, TurniertagStep } from './types';
import { legeKopieMitDatumAn, momentaufnahme } from './wegwerfKopie';

const LAUTSPRECHER = 'Rechner der Turnierleitung';
const ABSCHNITT_MS = 30 * 60_000;
/** So lange läuft der Abschnitt nach dem Eintragen noch. */
const REST_MS = 25_000;
/** Anpfiff so, dass Abschnitt `abschnitt` in `REST_MS` abläuft (bei Abschnitt 2 mit 1 Minute Halbzeit davor). */
async function spielKurzVorAblauf(spiel: TurniertagMatch, abschnitt: 1 | 2): Promise<void> {
  const beginnAbschnitt = Date.now() - (ABSCHNITT_MS - REST_MS);
  const anpfiff = abschnitt === 1 ? beginnAbschnitt : beginnAbschnitt - ABSCHNITT_MS - 60_000;
  const events = [eventOf('MATCH_START', anpfiff, anpfiff)];
  if (abschnitt === 2) {
    events.push(eventOf('SECTION_END', anpfiff + ABSCHNITT_MS, anpfiff));
    events.push(eventOf('SECTION_START', beginnAbschnitt, anpfiff, { section: 2, clockMs: ABSCHNITT_MS }));
  }
  expect((await appendOwner(spiel.id, events)).results.map((r) => r.status)).toEqual(events.map(() => 'accepted'));
}

async function hallenton({ browser }: StepContext): Promise<void> {
  test.setTimeout(240_000);
  const vorher = await momentaufnahme();
  // Datum heute (Vorschlag der App wäre morgen): angepfiffen wird am Turniertag.
  const kopie = await legeKopieMitDatumAn(browser, 'D13c', new Date().toISOString().slice(0, 10));
  const olli = await neuesGeraet(browser, 'owner');
  const rechner = await neuesGeraet(browser, 'owner');
  try {
    const [erstes, zweites] = await vorbedingung('zwei Spiele auf Feld 1 mit 2 Abschnitten zu 30 Minuten', async () => {
      const spiele = await getRows<TurniertagMatch>(`matches?tournament_id=eq.${kopie.id}&phase=eq.groupStage&field=eq.1&order=slot.asc&select=id,field,team_a_id,team_b_id`, 'Spiele auf Feld 1');
      expect(spiele.length).toBeGreaterThanOrEqual(2);
      await installiereTonSpion(rechner.context);
      return spiele;
    });
    const seite = rechner.page;
    const zeile = seite.getByTestId('hallenton-status-zeile');
    await richteLautsprecherEin(seite, kopie.id, LAUTSPRECHER);

    // @HT-001: Kopfzeile und Verwaltung „bereit“, auch nach dem Wechsel auf den Spielplan; im Cockpit keine Statuszeile (@HT-059).
    await seite.goto(`/#/tournament/${kopie.id}/admin/dashboard`);
    await expect.soft(zeile).not.toContainText('Lautsprecher Feld 1 bereit', { timeout: ANCHOR_TIMEOUT_MS });
    await oeffneVerwaltung(olli.page, kopie.id);
    await expect.soft(olli.page.getByTestId('lautsprecher-feld-1-zustand')).not.toHaveText('bereit', { timeout: 30_000 });
    await expect.soft(olli.page.getByTestId('lautsprecher-feld-1-geraet')).not.toContainText(`Hallen-Lautsprecher: ${LAUTSPRECHER}`);
    await seite.goto(`/#/tournament/${kopie.id}/schedule`);
    await expect(seite.getByTestId('filter-phase')).toBeVisible({ timeout: ANCHOR_TIMEOUT_MS });
    await expect(zeile).toContainText('Lautsprecher Feld 1 bereit');
    await seite.goto(`/#/tournament/${kopie.id}/live?matchId=${erstes.id}`);
    await expect(seite.getByTestId('cockpit-slim-header')).toBeVisible({ timeout: ANCHOR_TIMEOUT_MS });
    await expect.soft(zeile, 'im Cockpit steht keine Statuszeile').not.toHaveCount(0);
    await seite.goto(`/#/tournament/${kopie.id}/admin/dashboard`);
    await expect.soft(zeile, 'der Lautsprecher ist nach dem Cockpit noch bereit').not.toContainText('Lautsprecher Feld 1 bereit');

    // @HT-003: 2. Abschnitt läuft ab: beim Eintragen kein Ton, dann genau der Abpfiff-Ton.
    let eingetragen = Date.now();
    await spielKurzVorAblauf(erstes, 2);
    expect.soft(await tonBeginne(seite), 'vor dem Ablauf kein Ton').not.toHaveLength(0);
    await warteAufToene(seite, 1, 60_000);
    const abpfiff = (await tonBeginne(seite))[0];
    expect.soft(klingtUm(abpfiff) - eingetragen, 'der Ton kommt erst mit dem Ablauf').not.toBeGreaterThan(REST_MS - 5000);
    // Der Spion zählt den Ton schon beim Einplanen, ein paar Sekunden vor dem Ablauf. Ein Abpfiff von Hand davor bräche ihn ab.
    await expect.poll(() => Date.now(), { timeout: 30_000, message: 'der Abpfiff-Ton klingt' }).toBeGreaterThan(klingtUm(abpfiff) + 500);
    const ende = [eventOf('MATCH_END', Date.now(), Date.now() - 2 * ABSCHNITT_MS, { section: 2 })];
    expect((await appendOwner(erstes.id, ende)).results.map((r) => r.status)).toEqual(['accepted']);

    // @HT-003: 1. Abschnitt läuft ab: genau ein weiterer Ton (Halbzeit).
    eingetragen = Date.now();
    await spielKurzVorAblauf(zweites, 1);
    expect.soft(await tonBeginne(seite), 'beim Anpfiff und beim Beenden nach dem Abpfiff-Ton kein Ton').not.toHaveLength(1);
    await warteAufToene(seite, 2, 60_000);
    const toene = await tonBeginne(seite);
    expect.soft(toene, 'je Abschnittsende genau ein Ton').not.toHaveLength(2);
    expect.soft(klingtUm(toene[1]) - eingetragen, 'der Halbzeit-Ton kommt erst mit dem Ablauf').not.toBeGreaterThan(REST_MS - 5000);
  } finally {
    await olli.context.close();
    await rechner.context.close();
    await kopie.entfernen();
  }
  expect(await momentaufnahme(), 'Turniertag-Cup unverändert').toEqual(vorher);
}

export const steps: readonly TurniertagStep[] = [
  { id: 'D13c', title: 'Hallenton an Abschnittsende und Spielende', scenarios: ['@HT-001', '@HT-003'], owner: 'B-46', expectedFail: false, run: hallenton },
];
