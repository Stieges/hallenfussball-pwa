/**
 * tests/e2e/cloud/weiterkommen.cloud.spec.ts – „Weiterkommen festlegen“ mit Konto, der ganze Weg über die Oberfläche
 * gegen die echte Datenbankfunktion (@TM-062, @TM-231, @TM-236, @TM-241, @ET-006, @LZ-105, @LZ-106).
 * Jeder Fall arbeitet auf einer eigenen Kopie der Vorlage und räumt sie ab. Läuft in der CI auf `cloud-desktop`.
 * Bilder (390 px): `test-results/wk-bilder/` (die CI lädt den Ordner immer hoch).
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Browser, BrowserContext, Page, TestInfo } from '@playwright/test';
import { test, expect } from './fixtures';
import { addMember, deleteCup } from './coadminEinsatz';
import { fetchUserIdByEmail, newRoleContext } from './engineHelpers';
import { safeCleanup } from './helpers';
import { E2E_USERS } from './testData';
import { animationenFertig } from '../helpers/animationenFertig';
import { neuLaden } from '../helpers/neuLaden';
import { t } from '../helpers/i18n';
import {
  anpfeifen, beideNichtAngetreten, festlegenAmServer, gespeicherterEndstand, gruppenAbschliessen, gruppenSpielen, kopiere,
  korrigieren, lifecycle, oeffentlichMachen, sieg, spiel, zuruecknehmen, type Cup, type Finalrunde, type Oeffentlich,
} from './weiterkommenHilfen';

const BILDER = path.join(process.cwd(), 'test-results', 'wk-bilder');
const HANDY = { width: 390, height: 844 };
const LAPTOP = { width: 1280, height: 800 };
const WARTEN = 30_000;

interface Lage { cup: Cup; finals: Finalrunde; page: Page; geraet: (role?: 'owner' | 'helper') => Promise<Page> }

/** Eigene Kopie mit abgeschlossenen Gruppen; Geräte als eigene Kontexte; räumt alles wieder ab. */
async function mitCup(browser: Browser, fall: (lage: Lage) => Promise<void>): Promise<void> {
  const cup = await kopiere();
  const kontexte: BrowserContext[] = [];
  const geraet = async (role: 'owner' | 'helper' = 'owner'): Promise<Page> => {
    const { context, page } = await newRoleContext(browser, role);
    kontexte.push(context);
    await page.setViewportSize(LAPTOP);
    return page;
  };
  try {
    await gruppenSpielen(cup);
    const page = await geraet();
    const finals = await gruppenAbschliessen(page, cup);
    await fall({ cup, finals, page, geraet });
  } finally {
    for (const context of kontexte) {
      await context.close();
    }
    await safeCleanup('Kopie der Vorlage löschen', () => deleteCup(cup.id));
  }
}

async function bild(page: Page, name: string, testInfo: TestInfo): Promise<void> {
  mkdirSync(BILDER, { recursive: true });
  await animationenFertig(page);
  const datei = path.join(BILDER, `${name}-390.png`);
  await page.screenshot({ path: datei });
  await testInfo.attach(name, { path: datei, contentType: 'image/png' });
}

const dialog = (page: Page) => page.getByTestId('advancement-dialog');
const wahl = (page: Page, text: string) => page.locator('[data-testid^="advancement-choice-"]').filter({ hasText: text });

async function finalrundeOeffnen(page: Page, cup: Cup, query = ''): Promise<void> {
  await page.setViewportSize(HANDY);
  await page.goto(`/#/tournament/${cup.id}/schedule?p=finals${query}`);
  await expect(page.locator('[data-testid^="final-name-"]').first()).toBeVisible({ timeout: WARTEN });
}

async function blatt(page: Page, matchId: string): Promise<void> {
  await page.locator(`[data-testid="match-actions-open-${matchId}"]:visible`).first().click();
  await expect(page.getByTestId('match-action-menu')).toBeVisible();
}

async function wertungBeide(page: Page, matchId: string): Promise<void> {
  await blatt(page, matchId);
  await page.getByTestId('match-action-forfeit').click();
  await page.getByTestId('forfeit-choice-both').click();
  await page.getByTestId('forfeit-confirm').click();
  await expect(dialog(page)).toBeVisible({ timeout: WARTEN });
}

async function waehlen(page: Page, text: string): Promise<void> {
  await wahl(page, text).click();
  await page.getByTestId('advancement-reason').fill('Los');
}

async function festlegen(page: Page, text: string): Promise<void> {
  await waehlen(page, text);
  await page.getByTestId('advancement-confirm').click();
  await expect(dialog(page)).toHaveCount(0, { timeout: WARTEN });
}

/** Ergebnis über die Oberfläche: `sieger` gewinnt 2:1; wartet, bis der Server das Spiel beendet hat. */
async function ergebnisEintragen(page: Page, cup: Cup, matchId: string, sieger: string): Promise<void> {
  await expect.poll(async () => (await spiel(cup, matchId)).team_b_id, { timeout: WARTEN }).not.toBeNull();
  const heim = (await spiel(cup, matchId)).team_a_id === cup.teamId(sieger);
  await page.getByTestId(`final-score-input-${matchId}-home`).fill(heim ? '2' : '1');
  await page.getByTestId(`final-score-input-${matchId}-away`).fill(heim ? '1' : '2');
  await page.getByTestId(`final-score-save-${matchId}`).click();
  await expect.poll(async () => (await spiel(cup, matchId)).match_status, { message: `${sieger}: Ergebnis am Server`, timeout: WARTEN }).toBe('finished');
}

/** Team in einem Folgespiel: am Server und auf dem Bildschirm dieses Geräts auf derselben Seite. */
async function folgespielHat(page: Page, cup: Cup, matchId: string, name: string): Promise<void> {
  await expect.poll(async () => {
    const m = await spiel(cup, matchId);
    return [cup.teamName(m.team_a_id), cup.teamName(m.team_b_id)];
  }, { message: `Folgespiel bekommt ${name}`, timeout: WARTEN }).toContain(name);
  const seite = (await spiel(cup, matchId)).team_a_id === cup.teamId(name) ? 'home' : 'away';
  await expect(page.getByTestId(`final-name-${matchId}-${seite}`)).toHaveText(name, { timeout: WARTEN });
}

const SATZ = 'Turnierleitung hat entschieden';
/** Grund mit eigenem Wortlaut, damit „steht nirgends öffentlich“ prüfbar ist. */
const GRUND = 'Münzwurf-wk5';

/** Zuschauer ohne Konto: Zuschauer-Seite und Monitor derselben Kopie. */
async function publikum(browser: Browser, cup: Cup, ziel: Oeffentlich): Promise<{ seite: Page; monitor: Page; schliessen: () => Promise<void> }> {
  const context = await browser.newContext({ viewport: LAPTOP, locale: 'de-DE' });
  const seite = await context.newPage();
  await seite.goto(`/#/live/${ziel.code}`);
  const monitor = await context.newPage();
  await monitor.setViewportSize({ width: 1920, height: 1080 });
  await monitor.goto(`/#/display/${cup.id}/${ziel.monitorId}`);
  return { seite, monitor, schliessen: () => context.close() };
}

async function ohneGeheimes(page: Page): Promise<void> {
  await expect(page.locator('body')).not.toContainText(GRUND);
  await expect(page.locator('body')).not.toContainText('Sieger Finale');
}

async function abschlussOeffnen(page: Page, cup: Cup): Promise<void> {
  await page.setViewportSize(LAPTOP);
  await page.goto(`/#/tournament/${cup.id}/admin/dashboard`);
  await page.getByTestId('tournament-finish-open').click({ timeout: WARTEN });
  await expect(page.getByTestId('finish-dialog')).toBeVisible({ timeout: WARTEN });
}

async function abschliessen(page: Page, cup: Cup): Promise<void> {
  await expect(page.getByTestId('finish-ready'), 'nichts mehr offen').toBeVisible({ timeout: WARTEN });
  await page.getByTestId('tournament-finish-confirm').click();
  await expect(page.getByTestId('tournament-ended')).toBeVisible({ timeout: WARTEN });
  expect(await lifecycle(cup)).toBe('finished');
}

test.describe('Weiterkommen festlegen mit Konto (@TM-231, @LZ-105)', () => {
  test.describe.configure({ timeout: 180_000 });

  // eslint-disable-next-line no-empty-pattern
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'cloud-desktop', 'eigene Turnierkopien, Fenstergrößen setzt der Test selbst');
  });

  test('Weg 1: Halbfinale „beide“ → später → Abschluss nennt es → festlegen → Folgespiele → abgeschlossen', async ({ browser }, testInfo) => {
    await mitCup(browser, async ({ cup, finals, page, geraet }) => {
      await finalrundeOeffnen(page, cup);
      await wertungBeide(page, finals.hf1);
      await expect(page.getByRole('heading', { name: 'Halbfinale 1: Weiterkommen festlegen' })).toBeVisible();
      await page.getByTestId('advancement-later').click();
      await expect(dialog(page)).toHaveCount(0);
      await expect(page).not.toHaveURL(/weiterkommen=/);

      await abschlussOeffnen(page, cup);
      const eintrag = page.getByTestId('finish-open-item').filter({ hasText: 'Halbfinale 1: Weiterkommen festlegen' });
      await expect(eintrag).toBeVisible({ timeout: WARTEN });
      await eintrag.click();
      await expect(dialog(page)).toBeVisible({ timeout: WARTEN });
      await page.setViewportSize(HANDY);
      await waehlen(page, 'DJK Berg');
      await bild(page, 'weg1-dialog-gewaehlt', testInfo);
      await page.getByTestId('advancement-confirm').click();
      await expect(dialog(page)).toHaveCount(0, { timeout: WARTEN });
      await expect.poll(async () => cup.teamName((await spiel(cup, finals.hf1)).advance_team_id), { timeout: WARTEN }).toBe('DJK Berg');

      await finalrundeOeffnen(page, cup);
      await folgespielHat(page, cup, finals.finale, 'DJK Berg');
      await folgespielHat(page, cup, finals.platz3, 'FC Nord');
      await neuLaden(page);
      await folgespielHat(page, cup, finals.finale, 'DJK Berg');
      const zweites = await geraet();
      await finalrundeOeffnen(zweites, cup);
      await folgespielHat(zweites, cup, finals.finale, 'DJK Berg');
      await folgespielHat(zweites, cup, finals.platz3, 'FC Nord');

      await ergebnisEintragen(page, cup, finals.hf2, 'SV Süd');
      await ergebnisEintragen(page, cup, finals.platz3, 'FC Nord');
      await ergebnisEintragen(page, cup, finals.finale, 'DJK Berg');

      await abschlussOeffnen(page, cup);
      await abschliessen(page, cup);
      const endstand = await gespeicherterEndstand(cup);
      expect(endstand).toHaveLength(8);
      expect(endstand.slice(0, 4)).toEqual([
        { platz: 1, team: 'DJK Berg' }, { platz: 2, team: 'SV Süd' }, { platz: 3, team: 'FC Nord' }, { platz: 4, team: 'TSV West' },
      ]);
    });
  });

  test('Weg 2: Finale und Spiel um Platz 3 „beide“, Platz 3 geteilt → abgeschlossen mit 1, 2, 3, 3, 5 (@ET-006)', async ({ browser }, testInfo) => {
    await mitCup(browser, async ({ cup, finals, page }) => {
      await sieg(cup, finals.hf1, 'FC Nord');
      await sieg(cup, finals.hf2, 'SV Süd');
      await finalrundeOeffnen(page, cup);
      await expect(page.getByTestId(`final-name-${finals.finale}-home`)).toHaveText(/FC Nord|SV Süd/, { timeout: WARTEN });

      await wertungBeide(page, finals.platz3);
      await page.getByTestId('advancement-choice-shared').click();
      await page.getByTestId('advancement-reason').fill('Los');
      await bild(page, 'weg2-platz3-geteilt', testInfo);
      await page.getByTestId('advancement-confirm').click();
      await expect(dialog(page)).toHaveCount(0, { timeout: WARTEN });
      await expect.poll(async () => (await spiel(cup, finals.platz3)).advance_shared, { timeout: WARTEN }).toBe(true);

      await wertungBeide(page, finals.finale);
      await expect(page.getByRole('heading', { name: 'Finale: Plätze festlegen' })).toBeVisible();
      await festlegen(page, 'SV Süd');

      await abschlussOeffnen(page, cup);
      await abschliessen(page, cup);
      const endstand = await gespeicherterEndstand(cup);
      expect(endstand.slice(0, 5).map((z) => z.platz)).toEqual([1, 2, 3, 3, 5]);
      expect(endstand.slice(0, 2).map((z) => z.team)).toEqual(['SV Süd', 'FC Nord']);
      expect(endstand.slice(2, 4).map((z) => z.team).sort()).toEqual(['DJK Berg', 'TSV West']);

      await page.setViewportSize(HANDY);
      await page.goto(`/#/tournament/${cup.id}/standings`);
      await page.getByTestId('tabellen-view-final').click({ timeout: WARTEN });
      const zeilen = page.getByTestId('final-standing-row');
      await expect(zeilen).toHaveCount(8, { timeout: WARTEN });
      await expect.poll(async () => (await zeilen.evaluateAll((rows) => rows.map((r) => r.getAttribute('data-place')))).slice(0, 5)).toEqual(['1', '2', '3', '3', '5']);
      await bild(page, 'weg2-endstand', testInfo);
    });
  });

  test('Weg 3: zweites Gerät ändert die Plätze zwischen Prüfen und Bestätigen → Meldung, Stand neu laden, abschließen (@LZ-106)', async ({ browser }) => {
    await mitCup(browser, async ({ cup, finals, page, geraet }) => {
      await sieg(cup, finals.hf1, 'FC Nord');
      await sieg(cup, finals.hf2, 'SV Süd');
      await sieg(cup, finals.platz3, 'DJK Berg');
      await beideNichtAngetreten(cup, finals.finale);
      await festlegenAmServer(finals.finale, cup.teamId('FC Nord'));

      await abschlussOeffnen(page, cup);
      await expect(page.getByTestId('finish-ready')).toBeVisible({ timeout: WARTEN });

      const zweites = await geraet();
      await finalrundeOeffnen(zweites, cup);
      await blatt(zweites, finals.finale);
      await zweites.getByTestId('match-action-advancement').click({ timeout: WARTEN });
      await expect(dialog(zweites)).toBeVisible();
      await festlegen(zweites, 'SV Süd');
      await expect.poll(async () => cup.teamName((await spiel(cup, finals.finale)).advance_team_id), { timeout: WARTEN }).toBe('SV Süd');

      await page.getByTestId('tournament-finish-confirm').click();
      await expect(page.getByTestId('finish-dialog')).toContainText(t('tournament:finish.error.stale'), { timeout: WARTEN });
      expect(await lifecycle(cup)).not.toBe('finished');
      await page.getByTestId('tournament-finish-retry').click();
      await abschliessen(page, cup);
      expect((await gespeicherterEndstand(cup)).slice(0, 2)).toEqual([{ platz: 1, team: 'SV Süd' }, { platz: 2, team: 'FC Nord' }]);
    });
  });

  test('Wertung zurück und erneut „beide“, Spiel um Platz 3 läuft: nur DJK Berg geht, das Finale wird besetzt (@TM-234, @TM-079)', async ({ browser }, testInfo) => {
    await mitCup(browser, async ({ cup, finals, geraet }) => {
      await sieg(cup, finals.hf2, 'SV Süd');
      await beideNichtAngetreten(cup, finals.hf1);
      await festlegenAmServer(finals.hf1, cup.teamId('DJK Berg'));
      await anpfeifen(finals.platz3);
      await zuruecknehmen(finals.hf1);
      await beideNichtAngetreten(cup, finals.hf1);
      expect((await spiel(cup, finals.hf1)).advance_team_id, 'die frühere Festlegung ist verfallen').toBeNull();

      const page = await geraet();
      await finalrundeOeffnen(page, cup, `&weiterkommen=${finals.hf1}`);
      await expect(dialog(page)).toBeVisible({ timeout: WARTEN });
      await expect(wahl(page, 'FC Nord')).toBeDisabled({ timeout: WARTEN });
      await expect(dialog(page)).toContainText(t('tournament:advancement.msg.blockedThirdPlace'));
      await waehlen(page, 'DJK Berg');
      await bild(page, 'wahl-blockiert', testInfo);
      await page.getByTestId('advancement-confirm').click();
      await expect(dialog(page)).toHaveCount(0, { timeout: WARTEN });
      await folgespielHat(page, cup, finals.finale, 'DJK Berg');
    });
  });

  test('Dialog offen: ein zweites Gerät hat anders entschieden → Meldung, nichts wird still getauscht (@TM-236)', async ({ browser }, testInfo) => {
    await mitCup(browser, async ({ cup, finals, geraet }) => {
      await beideNichtAngetreten(cup, finals.hf1);
      const page = await geraet();
      await finalrundeOeffnen(page, cup, `&weiterkommen=${finals.hf1}`);
      await expect(dialog(page)).toBeVisible({ timeout: WARTEN });
      await waehlen(page, 'DJK Berg');
      await expect(page.getByTestId('advancement-confirm')).toBeEnabled({ timeout: WARTEN });

      const zweites = await geraet();
      await finalrundeOeffnen(zweites, cup, `&weiterkommen=${finals.hf1}`);
      await expect(dialog(zweites)).toBeVisible({ timeout: WARTEN });
      await festlegen(zweites, 'FC Nord');

      await page.getByTestId('advancement-confirm').click();
      await expect(page.getByTestId('advancement-message')).toHaveText(t('tournament:advancement.msg.decidedTeam', { team: 'FC Nord' }), { timeout: WARTEN });
      await expect(page.getByTestId('advancement-confirm')).toBeDisabled();
      await bild(page, '07a-anders-entschieden', testInfo);
      expect(cup.teamName((await spiel(cup, finals.hf1)).advance_team_id)).toBe('FC Nord');
      const finale = await spiel(cup, finals.finale);
      expect([cup.teamName(finale.team_a_id), cup.teamName(finale.team_b_id)], 'im Finale steht das Team des zweiten Geräts').toContain('FC Nord');
    });
  });

  test('Dialog ohne Netz: „Dafür brauchst du Netz“, Festlegen gesperrt; mit Netz wird gespeichert (@TM-241)', async ({ browser }, testInfo) => {
    await mitCup(browser, async ({ cup, finals, geraet }) => {
      await beideNichtAngetreten(cup, finals.hf1);
      const page = await geraet();
      await finalrundeOeffnen(page, cup, `&weiterkommen=${finals.hf1}`);
      await expect(dialog(page)).toBeVisible({ timeout: WARTEN });
      await waehlen(page, 'DJK Berg');
      const knopf = page.getByTestId('advancement-confirm');
      await expect(knopf).toBeEnabled({ timeout: WARTEN });

      await page.context().setOffline(true);
      await expect(page.getByTestId('advancement-offline')).toContainText(t('tournament:advancement.msg.offline'));
      await expect(knopf).toBeDisabled();
      await bild(page, '07b-ohne-netz', testInfo);
      expect((await spiel(cup, finals.hf1)).advance_team_id).toBeNull();

      await page.context().setOffline(false);
      await expect(page.getByTestId('advancement-offline')).toHaveCount(0);
      await knopf.click();
      await expect(dialog(page)).toHaveCount(0, { timeout: WARTEN });
      await expect.poll(async () => cup.teamName((await spiel(cup, finals.hf1)).advance_team_id), { timeout: WARTEN }).toBe('DJK Berg');
    });
  });

  test('ein Helfer sieht keinen Weg zum Festlegen (@TM-083)', async ({ browser }) => {
    await mitCup(browser, async ({ cup, finals, geraet }) => {
      await beideNichtAngetreten(cup, finals.hf1);
      await addMember(cup.id, await fetchUserIdByEmail(E2E_USERS.helper.email), 'collaborator', cup.ownerId);
      const eintrag = `offene-punkte-festlegen-${finals.hf1}`;

      // Gegenprobe: die Turnierleitung sieht ihn an derselben Adresse
      const page = await geraet();
      await finalrundeOeffnen(page, cup, '&offen=1&abschnitt=festlegen');
      await expect(page.getByTestId(eintrag)).toBeVisible({ timeout: WARTEN });

      const helfer = await geraet('helper');
      await finalrundeOeffnen(helfer, cup, '&offen=1&abschnitt=festlegen');
      await expect(helfer.getByTestId(eintrag)).toHaveCount(0);
      await finalrundeOeffnen(helfer, cup, `&weiterkommen=${finals.hf1}`);
      await expect(helfer, 'die Adresse verliert den Parameter, sobald die Rolle bekannt ist').not.toHaveURL(/weiterkommen=/, { timeout: WARTEN });
      await expect(dialog(helfer)).toHaveCount(0);
      const ausloeser = helfer.locator(`[data-testid="match-actions-open-${finals.hf1}"]:visible`);
      if (await ausloeser.count() > 0) {
        await ausloeser.first().click();
        await animationenFertig(helfer);
        await expect(helfer.getByTestId('match-action-advancement')).toHaveCount(0);
      }
    });
  });

  test('D1: Halbfinale festgelegt → Hinweis bei Zuschauern und am Monitor → Finale und Platz 3 „beide“ → abgeschlossen (@TM-239, @ET-070, @ET-071)', async ({ browser }) => {
    await mitCup(browser, async ({ cup, finals, page }) => {
      const ziel = await oeffentlichMachen(cup);
      await finalrundeOeffnen(page, cup);
      await wertungBeide(page, finals.hf1);
      await wahl(page, 'DJK Berg').click();
      await page.getByTestId('advancement-reason').fill(GRUND);
      await page.getByTestId('advancement-confirm').click();
      await expect(dialog(page)).toHaveCount(0, { timeout: WARTEN });
      await expect.poll(async () => (await spiel(cup, finals.finale)).team_a_id ?? (await spiel(cup, finals.finale)).team_b_id, { timeout: WARTEN }).not.toBeNull();

      const vorher = await publikum(browser, cup, ziel);
      try {
        for (const id of [finals.finale, finals.platz3]) {
          await expect(vorher.seite.locator(`[data-testid="match-lead-decided-${id}"]:visible`)).toHaveText(SATZ, { timeout: WARTEN });
        }
        await expect(vorher.monitor.getByTestId('monitor-match-label').filter({ hasText: SATZ })).toHaveCount(2, { timeout: WARTEN });
        await ohneGeheimes(vorher.seite);
        await ohneGeheimes(vorher.monitor);
      } finally {
        await vorher.schliessen();
      }

      await sieg(cup, finals.hf2, 'SV Süd');
      await finalrundeOeffnen(page, cup);
      await folgespielHat(page, cup, finals.finale, 'SV Süd');
      await wertungBeide(page, finals.finale);
      await wahl(page, 'DJK Berg').click();
      await page.getByTestId('advancement-reason').fill(GRUND);
      await page.getByTestId('advancement-confirm').click();
      await expect(dialog(page)).toHaveCount(0, { timeout: WARTEN });
      await wertungBeide(page, finals.platz3);
      await page.getByTestId('advancement-choice-shared').click();
      await page.getByTestId('advancement-reason').fill(GRUND);
      await page.getByTestId('advancement-confirm').click();
      await expect(dialog(page)).toHaveCount(0, { timeout: WARTEN });
      await expect.poll(async () => (await spiel(cup, finals.platz3)).advance_shared, { timeout: WARTEN }).toBe(true);

      await abschlussOeffnen(page, cup);
      await abschliessen(page, cup);
      const endstand = await gespeicherterEndstand(cup);
      expect(endstand.slice(0, 5).map((z) => z.platz)).toEqual([1, 2, 3, 3, 5]);
      expect(endstand[0].team).toBe('DJK Berg');
      await page.goto(`/#/tournament/${cup.id}/standings`);
      await page.getByTestId('tabellen-view-final').click({ timeout: WARTEN });
      await expect(page.getByText('Finale, Platz festgelegt')).toHaveCount(2, { timeout: WARTEN });
      await expect(page.getByText('Spiel um Platz 3, Platz geteilt')).toHaveCount(2);

      const nachher = await publikum(browser, cup, ziel);
      try {
        await expect(nachher.seite.getByTestId('final-standings-winner-decided')).toBeVisible({ timeout: WARTEN });
        await ohneGeheimes(nachher.seite);
        // erst sichtbarer Inhalt, dann „steht nicht da“: sonst bestünde auch eine noch leere Seite
        await expect(nachher.monitor.getByTestId('monitor-final-standings')).toContainText('DJK Berg', { timeout: WARTEN });
        await ohneGeheimes(nachher.monitor);
      } finally {
        await nachher.schliessen();
      }
    });
  });

  test('D2: Halbfinale nach der Festlegung im Spiel um Platz 3 korrigieren → „FC Nord gegen SV Süd“, neu werten, abschließen (@ET-072)', async ({ browser }) => {
    await mitCup(browser, async ({ cup, finals, page }) => {
      await sieg(cup, finals.hf1, 'FC Nord');
      await sieg(cup, finals.hf2, 'TSV West');
      await finalrundeOeffnen(page, cup);
      await folgespielHat(page, cup, finals.platz3, 'SV Süd');
      await wertungBeide(page, finals.platz3);
      await festlegen(page, 'DJK Berg');

      await zuruecknehmen(finals.platz3);
      await korrigieren(cup, finals.hf1, 'DJK Berg');
      await finalrundeOeffnen(page, cup);
      await folgespielHat(page, cup, finals.platz3, 'FC Nord');
      await folgespielHat(page, cup, finals.platz3, 'SV Süd');
      const offen = await spiel(cup, finals.platz3);
      expect(offen.forfeit_absent, 'nicht gewertet').toBeNull();
      expect(offen.advance_team_id).toBeNull();

      await wertungBeide(page, finals.platz3);
      await festlegen(page, 'FC Nord');
      await sieg(cup, finals.finale, 'DJK Berg');
      await abschlussOeffnen(page, cup);
      await abschliessen(page, cup);
      expect((await gespeicherterEndstand(cup)).slice(0, 4)).toEqual([
        { platz: 1, team: 'DJK Berg' }, { platz: 2, team: 'TSV West' }, { platz: 3, team: 'FC Nord' }, { platz: 4, team: 'SV Süd' },
      ]);
    });
  });

  test('D3: Gerät mit altem Stand öffnet den Link zum Festlegen → der Dialog erscheint (@TM-242)', async ({ browser }) => {
    await mitCup(browser, async ({ cup, finals, geraet }) => {
      const alt = await geraet();
      await finalrundeOeffnen(alt, cup);
      const context = alt.context();
      await alt.close();

      await beideNichtAngetreten(cup, finals.hf1);
      const neu = await context.newPage();
      await finalrundeOeffnen(neu, cup, `&weiterkommen=${finals.hf1}`);
      await expect(dialog(neu)).toBeVisible({ timeout: WARTEN });
      await expect(wahl(neu, 'DJK Berg')).toBeEnabled({ timeout: WARTEN });
    });
  });
});
