/**
 * D13c/D13d Hallenton (@HT-001, @HT-003 Zeilen 1 und 3): Ollis zweites Gerät wird Hallen-Lautsprecher für Feld 1; die Kopfzeile und
 * die Verwaltung zeigen „bereit“, im Cockpit steht keine Statuszeile (@HT-059). Läuft ein Abschnitt ab, kommt genau ein Ton,
 * beim Anpfiff keiner. Der Ton wird nicht gehört, sondern beobachtet. D13d vergleicht die in D13c gemessenen Längen: bei der
 * Halbzeit soll der Ton kürzer sein als der Abpfiff-Ton (heute gleich: Vorbelegung „Hupe 1“ für beide).
 * Läuft auf einer Wegwerf-Kopie des Turniertag-Cups (2 Abschnitte zu 30 Minuten): die Anpfiffe liegen so weit zurück, dass der
 * Abschnitt wenige Sekunden nach dem Eintragen abläuft. Nicht geprüft: @HT-004 (höchstens 1 s neben Cockpit und Monitor).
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
/** Die in D13c gemessenen Tonlängen (Sekunden) für D13d. */
let laengen: { abpfiff: number; halbzeit: number } | undefined;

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
    await expect(zeile).toContainText('Lautsprecher Feld 1 bereit', { timeout: ANCHOR_TIMEOUT_MS });
    await oeffneVerwaltung(olli.page, kopie.id);
    await expect(olli.page.getByTestId('lautsprecher-feld-1-zustand')).toHaveText('bereit', { timeout: 30_000 });
    await expect(olli.page.getByTestId('lautsprecher-feld-1-geraet')).toContainText(`Hallen-Lautsprecher: ${LAUTSPRECHER}`);
    await seite.goto(`/#/tournament/${kopie.id}/schedule`);
    await expect(seite.getByTestId('filter-phase')).toBeVisible({ timeout: ANCHOR_TIMEOUT_MS });
    await expect(zeile).toContainText('Lautsprecher Feld 1 bereit');
    await seite.goto(`/#/tournament/${kopie.id}/live?matchId=${erstes.id}`);
    await expect(seite.getByTestId('cockpit-slim-header')).toBeVisible({ timeout: ANCHOR_TIMEOUT_MS });
    await expect(zeile, 'im Cockpit steht keine Statuszeile').toHaveCount(0);
    await seite.goto(`/#/tournament/${kopie.id}/admin/dashboard`);
    await expect(zeile, 'der Lautsprecher ist nach dem Cockpit noch bereit').toContainText('Lautsprecher Feld 1 bereit');

    // @HT-003: 2. Abschnitt läuft ab: beim Eintragen kein Ton, dann genau der Abpfiff-Ton.
    let eingetragen = Date.now();
    await spielKurzVorAblauf(erstes, 2);
    expect(await tonBeginne(seite), 'vor dem Ablauf kein Ton').toHaveLength(0);
    await warteAufToene(seite, 1, 60_000);
    const abpfiff = (await tonBeginne(seite))[0];
    expect(klingtUm(abpfiff) - eingetragen, 'der Ton kommt erst mit dem Ablauf').toBeGreaterThan(REST_MS - 5000);
    const ende = [eventOf('MATCH_END', Date.now(), Date.now() - 2 * ABSCHNITT_MS, { section: 2 })];
    expect((await appendOwner(erstes.id, ende)).results.map((r) => r.status)).toEqual(['accepted']);

    // @HT-003: 1. Abschnitt läuft ab: genau ein weiterer, kürzerer Halbzeit-Ton.
    eingetragen = Date.now();
    await spielKurzVorAblauf(zweites, 1);
    expect(await tonBeginne(seite), 'beim Anpfiff und beim Beenden nach dem Abpfiff-Ton kein Ton').toHaveLength(1);
    await warteAufToene(seite, 2, 60_000);
    const toene = await tonBeginne(seite);
    expect(toene, 'je Abschnittsende genau ein Ton').toHaveLength(2);
    expect(klingtUm(toene[1]) - eingetragen, 'der Halbzeit-Ton kommt erst mit dem Ablauf').toBeGreaterThan(REST_MS - 5000);
    laengen = { abpfiff: abpfiff.dauer, halbzeit: toene[1].dauer };
  } finally {
    await olli.context.close();
    await rechner.context.close();
    await kopie.entfernen();
  }
  expect(await momentaufnahme(), 'Turniertag-Cup unverändert').toEqual(vorher);
}

/** D13d (@HT-003): „ertönt einmal der kürzere Halbzeit-Ton“. */
async function halbzeitKuerzer(): Promise<void> {
  const { abpfiff, halbzeit } = await vorbedingung('D13c hat beide Tonlängen gemessen', () => {
    expect(laengen, 'Tonlängen aus D13c').toBeDefined();
    return Promise.resolve(laengen ?? { abpfiff: 0, halbzeit: 0 });
  });
  expect(halbzeit, 'der Halbzeit-Ton ist kürzer als der Abpfiff-Ton (Sekunden)').toBeLessThan(abpfiff);
}

export const steps: readonly TurniertagStep[] = [
  { id: 'D13c', title: 'Hallenton an Abschnittsende und Spielende', scenarios: ['@HT-001', '@HT-003'], owner: 'B-46', expectedFail: false, run: hallenton },
  { id: 'D13d', title: 'Halbzeit-Ton kürzer als der Abpfiff-Ton', scenarios: ['@HT-003'], befunde: ['C-HALLENTON-HALBZEIT-GLEICH-LANG'], owner: 'B-46', expectedFail: true, run: halbzeitKuerzer },
];
