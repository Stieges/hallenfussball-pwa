/**
 * tests/e2e/cloud/achtelfinale.cloud.spec.ts – @TM-187 gegen den lokalen Stack: 8 Gruppen zu je 3 Teams mit
 * Achtelfinale über den Assistenten festlegen (Speichern in der Datenbank, Runde `roundOf16`), neu laden,
 * Gruppen abschließen, Achtelfinale 1 und 2, Viertelfinale 1 und Halbfinale 1 mit Sieger abpfeifen und nach
 * erneutem Laden die Besetzung prüfen. Eigenes Wegwerf-Turnier, wird am Ende gelöscht.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { deleteCup, svc } from './coadminEinsatz';
import { newRoleContext } from './engineHelpers';
import { safeCleanup } from './helpers';
import { appendOwner, eventOf } from './turniertag/steps/playViaRpc';
import type { TurniertagMatch } from './turniertag/steps/shared';
import { neuLaden } from '../helpers/neuLaden';
import { localDateIso } from '../../../src/core/view/time';

const WARTEN = 30_000;
const GRUPPEN = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const wizard = JSON.parse(readFileSync('src/i18n/locales/de/wizard.json', 'utf8')) as {
  navigation: { next: string }; location: { placeholder: string }; step2: Record<string, string>;
};

type Spiel = TurniertagMatch & { label: string | null; phase: string; team_a_id: string | null; team_b_id: string | null; final_type: string | null };

const spiele = async (id: string): Promise<Spiel[]> =>
  (await svc('GET', `/rest/v1/matches?tournament_id=eq.${id}&select=id,slot,field,round,match_number,team_a_id,team_b_id,score_a,score_b,match_status,phase,final_type,label,group_letter&order=match_number.asc`)) as unknown as Spiel[];

const spiel = async (id: string, label: string): Promise<Spiel> => {
  const found = (await spiele(id)).find((m) => m.label === label);
  if (!found) { throw new Error(`Spiel „${label}“ fehlt`); }
  return found;
};

const weiter = async (page: Page, schritt: number): Promise<void> => {
  await page.getByRole('button', { name: wizard.navigation.next, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/tournament/new\\?step=${String(schritt)}`));
};

const stelle = async (page: Page, label: string, ziel: number): Promise<void> => {
  const feld = page.locator(`label:text-is("${label}")`).locator('..');
  const wert = async (): Promise<number> => Number((await feld.innerText()).replace(label, '').replace(/\D/g, ''));
  for (let ist = await wert(); ist !== ziel; ist = await wert()) {
    await feld.getByRole('button', { name: ist < ziel ? '+' : '−' }).click();
  }
};

async function festlegen(page: Page, titel: string): Promise<void> {
  await page.goto('/#/tournament/new');
  await page.locator('input[type="text"]').first().fill(titel);
  await page.getByPlaceholder(wizard.location.placeholder).first().fill('Sporthalle Nordheim');
  await page.locator('input[type="date"]').first().fill(localDateIso());
  await page.locator('input[type="time"]').first().fill('10:00');
  await weiter(page, 2);
  await page.getByTestId('wizard-type-classic').click();
  await weiter(page, 3);
  await page.locator('select').filter({ has: page.locator('option[value="groupsAndFinals"]') }).selectOption('groupsAndFinals');
  await stelle(page, wizard.step2.teamCount, 24);
  await stelle(page, wizard.step2.groupCount, 8);
  await stelle(page, wizard.step2.fieldCount, 2);
  const finalrunde = page.getByRole('button', { name: new RegExp(wizard.step2.finalsSection) })
    .and(page.locator('[aria-expanded]')).last();
  if (await finalrunde.getAttribute('aria-expanded') !== 'true') { await finalrunde.click(); }
  await page.getByTestId('finals-preset-top-16').click();
  await page.getByTestId('tiebreaker-all').selectOption('shootout');
  await weiter(page, 4);
  await weiter(page, 5);
  await page.getByTestId('wizard-generate-teams').click();
  await page.getByTestId('wizard-auto-assign-groups').first().click();
  await weiter(page, 6);
  await page.getByTestId('wizard-show-preview').click();
  await page.getByTestId('preview-publish').click();
  await expect(page).not.toHaveURL(/\/tournament\/new/, { timeout: 45_000 });
}

/** Ergebnis über die Oberfläche (Handy), Heim oder Gast gewinnt 2:1; wartet auf den Server. */
async function abpfeifen(page: Page, id: string, label: string, sieger: 'home' | 'away'): Promise<string> {
  await expect.poll(async () => (await spiel(id, label)).team_b_id, { message: `${label} besetzt`, timeout: WARTEN }).not.toBeNull();
  const vorher = await spiel(id, label);
  await page.getByTestId(`final-score-input-${vorher.id}-home`).fill(sieger === 'home' ? '2' : '1');
  await page.getByTestId(`final-score-input-${vorher.id}-away`).fill(sieger === 'home' ? '1' : '2');
  await page.getByTestId(`final-score-save-${vorher.id}`).click();
  await expect.poll(async () => (await spiel(id, label)).match_status, { message: `${label}: am Server`, timeout: WARTEN }).toBe('finished');
  return (sieger === 'home' ? vorher.team_a_id : vorher.team_b_id) ?? '';
}

/**
 * Ergebnis für ein Spiel mit nur einem Abschnitt (Voreinstellung Fußball): Anpfiff, Tore, Abpfiff -- in der Vergangenheit.
 * `regularResultEvents` des Turniertag-Cups spielt zwei Abschnitte, den zweiten lehnt der Server hier ab.
 */
function ergebnis(match: Spiel | TurniertagMatch, toreA: number, toreB: number): ReturnType<typeof eventOf>[] {
  const start = Date.now() - 600_000;
  const tore = [...Array<string | null>(toreA).fill(match.team_a_id), ...Array<string | null>(toreB).fill(match.team_b_id)];
  return [
    eventOf('MATCH_START', start, start),
    ...tore.map((teamId, i) => eventOf('GOAL', start + (i + 1) * 1000, start, { teamId })),
    eventOf('MATCH_END', start + (tore.length + 1) * 1000, start),
  ];
}

/** Vorbedingung am Server: `label` mit Sieg der Heimseite (2:1). */
async function heimsiegAmServer(id: string, label: string): Promise<string> {
  await expect.poll(async () => (await spiel(id, label)).team_b_id, { timeout: WARTEN }).not.toBeNull();
  const match = await spiel(id, label);
  const events = ergebnis(match, 2, 1);
  const result = await appendOwner(match.id, events);
  expect(result.results.map((r) => r.status), label).toEqual(events.map(() => 'accepted'));
  return match.team_a_id ?? '';
}

test('@TM-187 Achtelfinale speichern, neu laden, Sieger rücken über drei Runden weiter', async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'cloud-desktop', 'ein Lauf genügt; eigenes Wegwerf-Turnier');
  test.setTimeout(300_000);
  const titel = `Achtelfinale ${randomUUID().slice(0, 6)}`;
  let { context, page } = await newRoleContext(browser, 'owner');
  let id: string | undefined;
  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await festlegen(page, titel);
    await expect.poll(async () => {
      const [row] = await svc('GET', `/rest/v1/tournaments?title=eq.${encodeURIComponent(titel)}&select=id`);
      id = row ? String(row.id) : undefined;
      return id === undefined ? 0 : (await spiele(id)).length;
    }, { message: '24 Gruppenspiele und 16 Finalrundenspiele am Server', timeout: WARTEN }).toBe(40);
    const cupId = id ?? '';
    const alle = await spiele(cupId);
    const achtel = alle.filter((m) => m.phase === 'roundOf16');
    expect(achtel).toHaveLength(8);
    expect(achtel.map((m) => m.final_type)).toEqual(Array(8).fill(null));

    const teams = await svc('GET', `/rest/v1/teams?tournament_id=eq.${cupId}&select=id,name,group_letter`);
    const nummer = (teamId: string | null): number => Number(String(teams.find((t) => t.id === teamId)?.name).replace(/\D/g, ''));
    const platz = (rang: number, gruppe: string): string => String(teams.filter((t) => t.group_letter === gruppe)
      .sort((a, b) => nummer(String(a.id)) - nummer(String(b.id)))[rang - 1].id);
    for (const match of alle.filter((m) => m.phase === 'groupStage')) {
      const heim = nummer(match.team_a_id) < nummer(match.team_b_id);
      const events = ergebnis(match, heim ? 2 : 0, heim ? 0 : 2);
      const result = await appendOwner(match.id, events);
      expect(result.results.map((r) => r.status)).toEqual(events.map(() => 'accepted'));
    }

    // Neu geladen auf einem zweiten Gerät der Turnierleitung: alles kommt aus der Datenbank.
    await context.close();
    ({ context, page } = await newRoleContext(browser, 'owner'));
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`/#/tournament/${cupId}/schedule`);
    for (const gruppe of GRUPPEN) {
      await page.getByTestId(`group-close-button-${gruppe}`).click({ timeout: WARTEN });
      const dialog = page.getByTestId('group-close-dialog');
      await expect(dialog).toBeVisible();
      await dialog.getByTestId('group-close-confirm').click();
      await expect(dialog, `Gruppe ${gruppe} abgeschlossen`).toHaveCount(0, { timeout: WARTEN });
    }
    await expect.poll(async () => (await spiele(cupId)).filter((m) => m.phase === 'roundOf16' && m.team_a_id && m.team_b_id).length,
      { message: 'alle Achtelfinals besetzt', timeout: WARTEN }).toBe(8);
    const af1 = await spiel(cupId, 'Achtelfinale 1');
    const af2 = await spiel(cupId, 'Achtelfinale 2');
    expect([af1.team_a_id, af1.team_b_id, af2.team_a_id, af2.team_b_id])
      .toEqual([platz(1, 'A'), platz(2, 'B'), platz(1, 'C'), platz(2, 'D')]);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/#/tournament/${cupId}/schedule?p=finals`);
    await neuLaden(page);
    const sieger1 = await abpfeifen(page, cupId, 'Achtelfinale 1', 'home');
    const sieger2 = await abpfeifen(page, cupId, 'Achtelfinale 2', 'away');
    await expect.poll(async () => {
      const vf = await spiel(cupId, 'Viertelfinale 1');
      return [vf.team_a_id, vf.team_b_id];
    }, { message: 'Sieger AF1 und AF2 im Viertelfinale 1', timeout: WARTEN }).toEqual([sieger1, sieger2]);
    const sieger3 = await abpfeifen(page, cupId, 'Viertelfinale 1', 'away');
    expect(sieger3).toBe(sieger2);

    // Für das Halbfinale 1 braucht es auch den Sieger von Viertelfinale 2.
    await heimsiegAmServer(cupId, 'Achtelfinale 3');
    await heimsiegAmServer(cupId, 'Achtelfinale 4');
    const sieger4 = await heimsiegAmServer(cupId, 'Viertelfinale 2');
    await neuLaden(page);
    await expect.poll(async () => {
      const hf = await spiel(cupId, '1. Halbfinale');
      return [hf.team_a_id, hf.team_b_id];
    }, { message: 'Sieger VF1 und VF2 im Halbfinale 1', timeout: WARTEN }).toEqual([sieger3, sieger4]);
    const sieger5 = await abpfeifen(page, cupId, '1. Halbfinale', 'home');
    await expect.poll(async () => (await spiel(cupId, 'Finale')).team_a_id, { timeout: WARTEN }).toBe(sieger5);

    // Nach erneutem Laden stehen alle Besetzungen unverändert da.
    const stand = (await spiele(cupId)).map((m) => [m.label, m.team_a_id, m.team_b_id]);
    await neuLaden(page);
    const name = (teamId: string | null): string => String(teams.find((t) => t.id === teamId)?.name);
    const finale = await spiel(cupId, 'Finale');
    await expect(page.getByTestId(`final-name-${finale.id}-home`)).toHaveText(name(sieger5), { timeout: WARTEN });
    await expect(page.getByTestId(`final-name-${(await spiel(cupId, 'Viertelfinale 1')).id}-away`)).toHaveText(name(sieger2));
    expect((await spiele(cupId)).map((m) => [m.label, m.team_a_id, m.team_b_id])).toEqual(stand);
  } finally {
    await context.close();
    if (id !== undefined) {
      const cupId = id;
      await safeCleanup('Achtelfinal-Turnier löschen', () => deleteCup(cupId));
    }
  }
});
