/**
 * tests/e2e/cloud/verwerfen-konflikt.cloud.spec.ts -- T2-UI-Nachweis zu @FU-108, @FU-106 und @FU-109
 * (`plattform/2026-09-24_fundament-gemeinsamer-stand.md`), Muster wie `queue-failed.cloud.spec.ts`: ein Dead-Letter-Eintrag
 * `SAVE_TOURNAMENT` MIT Turnier wird direkt eingelegt (fünf echte Fehlversuche dauerten 2,5 Minuten). Der Inhalt dazu
 * entsteht echt: das Gerät ändert den Ort ohne Netz über die Oberfläche (lokale Kopie + wartender Eintrag), der wartende
 * Eintrag wird mit seinem Grund in den Dead-Letter gelegt.
 *
 * Fall 1 (@FU-108, @FU-106 Beispiel „nach Konflikt“): Maria (Co-Admin) ändert ohne Netz, Olli speichert inzwischen am
 * Server. Die Liste zeigt „Turnier wurde inzwischen auf einem anderen Gerät geändert“, kein „Erneut versuchen“, nur
 * „Verwerfen und aktuellen Stand laden“; danach trägt Marias Gerät Ollis Stand.
 * Fall 2 (@FU-109): Olli verwirft ohne Verbindung – nichts wird gelöscht, der Hinweis „Verworfen – …“ steht im Kopf; mit
 * Verbindung kommt der Stand des Servers.
 *
 * Jeder Fall legt eine eigene Kopie des Freigabe-Cup an und räumt sie im `finally` ab (wie CA-7). Nur cloud-desktop.
 * Bildschirmfotos (Handy 360, Desktop) nur, wenn `E2E_BILDER_DIR` gesetzt ist (Skill visuelle-pruefung), nie in der CI.
 */
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { fetchUserIdByEmail, newRoleContext } from './engineHelpers';
import { fetchQueuedMutationTypes, queueKeys, safeCleanup } from './helpers';
import { restAsRole } from './restAsRole';
import { E2E_USERS } from './testData';
import { cloneReleaseCup, cupRow, deleteCup, localCopy, type ClonedCup } from './coadminEinsatz';
import { neuLaden } from '../helpers/neuLaden';

const KONFLIKT_TEXT = 'Turnier wurde inzwischen auf einem anderen Gerät geändert';
const VERWERFEN_UND_LADEN = 'Verwerfen und aktuellen Stand laden';
const WARTE_HINWEIS = 'Verworfen – der Stand des Servers wird geladen, sobald die Verbindung steht';

/**
 * Bildbefund Fixrunde (Handy 360): das Element liegt ganz im Bild, nichts darin ragt seitlich heraus, die Seite scrollt nicht
 * waagerecht. Liefert das Rechteck für weitere Prüfungen.
 */
async function expectInsideViewport(page: Page, locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await locator.boundingBox();
  if (!box) { throw new Error('Element ohne Rechteck'); }
  const width = page.viewportSize()?.width ?? 0;
  expect(box.x, 'linker Rand im Bild').toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, 'rechter Rand im Bild').toBeLessThanOrEqual(width);
  const inner = await locator.evaluate((el) => {
    const outer = el.getBoundingClientRect();
    const outside = [...el.querySelectorAll('*')].filter((child) => {
      const r = child.getBoundingClientRect();
      return r.width > 0 && (r.left < outer.left - 0.5 || r.right > outer.right + 0.5);
    }).length;
    return { outside, clipped: el.scrollWidth > el.clientWidth + 1, pageScroll: document.documentElement.scrollWidth > window.innerWidth };
  });
  expect(inner, 'kein Überlauf').toEqual({ outside: 0, clipped: false, pageScroll: false });
  return box;
}

/**
 * Review Version-Fix R1: die Statuszeile verdeckt keinen Inhalt. Geprüft wird die erste sichtbare Überschrift außerhalb des
 * Kopfs (ohne Überschrift: das Element direkt nach der Zeile) – `elementFromPoint` in ihrer Mitte liefert sie selbst.
 */
async function expectNothingCovered(line: Locator): Promise<void> {
  const result = await line.evaluate((el) => {
    const visible = (node: Element): boolean => {
      const r = node.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight;
    };
    const headings = [...document.querySelectorAll('h1, h2, h3, [role="heading"]')]
      .filter((h) => visible(h) && !el.contains(h) && !h.closest('header'));
    const target = headings[0] ?? el.nextElementSibling;
    if (!target || !visible(target)) { return { checked: 'nichts', covered: false }; }
    const r = target.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { checked: (target.textContent ?? '').trim().slice(0, 40), covered: !(hit === target || (hit !== null && target.contains(hit))) };
  });
  expect(result.covered, `nicht verdeckt: „${result.checked}“`).toBe(false);
}

async function bild(page: Page, name: string): Promise<void> {
  const dir = process.env.E2E_BILDER_DIR;
  if (!dir) { return; }
  await page.screenshot({ path: path.join(dir, `${name}.png`), fullPage: false });
}

/** Ort über die Oberfläche ändern, OHNE auf die Cloud zu warten (das Gerät ist ohne Netz). */
async function editLocationOffline(page: Page, cup: ClonedCup, name: string, userId: string): Promise<void> {
  await page.goto(`/#/tournament/${cup.id}/settings`);
  await page.getByText('Metadaten bearbeiten').click();
  await page.getByLabel(/^Veranstaltungsort/).fill(name);
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect.poll(() => fetchQueuedMutationTypes(page, userId), { timeout: 10000 }).toContain('SAVE_TOURNAMENT');
  await expect.poll(async () => (await localCopy(page, cup.id))?.locationName, { timeout: 10000 }).toBe(name);
}

/**
 * Den wartenden SAVE_TOURNAMENT des Turniers in den Dead-Letter legen (wie nach MAX_RETRIES), mit dem Grund.
 * Reihenfolge (Wackler hf-5g2, C-E2E-WACKLER-KONFLIKT-DOPPELTE-ZEILE): erst die App beenden (`about:blank`, ohne Netz lädt
 * nichts nach), dann die Umschreibung als einmaliges Init-Skript vor dem nächsten App-Start einspielen. So schreibt keine
 * noch laufende Seite den Eintrag zurück in die Warteschlange (sonst stand er beim Start zugleich wartend und abgelegt, wurde
 * erneut gesendet, scheiterte am Konflikt und stand zweimal in der Liste). Die Marke in `sessionStorage` sorgt dafür, dass
 * spätere Neuladen den Speicher nicht noch einmal umschreiben. Die echte App kennt diesen Doppelzustand nicht.
 * Frühere Fassung desselben Fehlers (Wackler verwerfen-konflikt:177, Traces Lauf 42420718980): PATCH tournaments …
 * version=eq.1 direkt nach setOffline(false), weil die laufende App den Eintrag noch in ihrer Warteschlange hielt.
 * Achtung: Das Init-Skript hängt am ganzen Kontext (`context.addInitScript`); öffnete der Test eine zweite Seite im selben
 * Kontext, würde auch sie den Speicher einmal umschreiben (eigene sessionStorage-Marke je Tab). Diese Spec nutzt eine Seite.
 */
async function intoDeadLetter(page: Page, userId: string, tournamentId: string, reason: { conflict: boolean; lastError: string }): Promise<string> {
  const keys = queueKeys(userId);
  const item = await page.evaluate(({ queueKey, id }) => {
    const queued = JSON.parse(window.localStorage.getItem(queueKey) ?? '[]') as Array<{ id: string; type: string; payload: { id?: string } }>;
    const found = queued.find((entry) => entry.type === 'SAVE_TOURNAMENT' && entry.payload.id === id);
    if (!found) { throw new Error('kein wartender SAVE_TOURNAMENT'); }
    return found;
  }, { queueKey: keys.queue, id: tournamentId });
  await page.goto('about:blank');
  const failed = { ...item, retryCount: 5, failedAt: Date.now(), lastError: reason.lastError, ...(reason.conflict ? { conflict: true } : {}) };
  await page.context().addInitScript(({ queueKey, failedKey, entry, markKey }) => {
    if (window.location.protocol === 'about:') { return; }
    if (window.sessionStorage.getItem(markKey)) { return; }
    window.sessionStorage.setItem(markKey, '1');
    const queued = JSON.parse(window.localStorage.getItem(queueKey) ?? '[]') as Array<{ id: string }>;
    window.localStorage.setItem(queueKey, JSON.stringify(queued.filter((q) => q.id !== entry.id)));
    window.localStorage.setItem(failedKey, JSON.stringify([entry]));
  }, { queueKey: keys.queue, failedKey: keys.failed, entry: failed, markKey: `e2e-dead-letter-${item.id}` });
  return item.id;
}

/** Vorbedingung nach dem Neuladen: Warteschlange leer, genau ein abgelegter Eintrag mit der erwarteten ID. */
async function expectOnlyDeadLetter(page: Page, userId: string, entryId: string): Promise<void> {
  const keys = queueKeys(userId);
  const state = await page.evaluate(({ queueKey, failedKey }) => ({
    queue: (JSON.parse(window.localStorage.getItem(queueKey) ?? '[]') as Array<{ id: string }>).map((e) => e.id),
    failed: (JSON.parse(window.localStorage.getItem(failedKey) ?? '[]') as Array<{ id: string }>).map((e) => e.id),
  }), { queueKey: keys.queue, failedKey: keys.failed });
  expect(state, 'Vorbedingung: Warteschlange leer, genau ein abgelegter Eintrag').toEqual({ queue: [], failed: [entryId] });
}

async function openSchedule(page: Page, cup: ClonedCup): Promise<void> {
  await page.goto(`/#/tournament/${cup.id}/schedule`);
  await page.waitForLoadState('networkidle');
}

/** Admin Center des Turniers: dort steht die Übertragungs-Anzeige im Kopf (`AdminHeader` → `SyncStatusIndicator`). */
async function openAdmin(page: Page, cup: ClonedCup): Promise<void> {
  await page.goto(`/#/tournament/${cup.id}/admin/visibility`);
  await page.waitForLoadState('networkidle');
  // Admin Center und Kategorie „Sichtbarkeit“ stehen (ihre Code-Teile sind geladen). Ein Hash-Wechsel im selben Dokument
  // wartet bei networkidle nicht – ging der Test danach sofort offline, fehlte der Code-Teil („Lazy import failed:
  // TournamentAdminCenter“, Traces Diagnose-Lauf 42423568245, 4 von 25).
  await expect(page.locator('[data-testid="sync-status"]')).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId('spectator-display-section')).toBeVisible({ timeout: 15000 });
}

test.describe('Verwerfen und Konflikt in der Liste gestörter Übertragungen (T2-UI)', () => {
  // eslint-disable-next-line no-empty-pattern
  test.beforeEach(async ({}, testInfo) => {
    test.skip(!testInfo.project.name.includes('desktop'), 'Eigene Turnierkopien je Fall, nur auf cloud-desktop.');
  });

  test('@FU-108 @FU-106 Konflikt: Hinweis „anderes Gerät“, kein „Erneut versuchen“, „Verwerfen und aktuellen Stand laden“ – danach Ollis Stand', async ({ browser }) => {
    test.setTimeout(180_000);
    const cup = await cloneReleaseCup('verwerfen-konflikt');
    const maria = await newRoleContext(browser, 'coadmin');
    try {
      const mariaId = await fetchUserIdByEmail(E2E_USERS.coadmin.email);
      await openSchedule(maria.page, cup);
      await expect.poll(() => localCopy(maria.page, cup.id), { timeout: 30000 }).not.toBeNull();

      await maria.context.setOffline(true);
      await editLocationOffline(maria.page, cup, 'Marias Halle', mariaId);
      // Olli speichert inzwischen am Server (Ort + Versionszählung mit Versionsprüfung wie SupabaseRepository.save)
      const version = (await cupRow(cup.id)).version ?? 1;
      const olli = await restAsRole('owner', 'PATCH', `tournaments?id=eq.${cup.id}&version=eq.${version}`, { location_name: 'Ollis Halle', version: version + 1 });
      expect(olli.status, olli.text).toBeLessThan(300);
      const entryId = await intoDeadLetter(maria.page, mariaId, cup.id, { conflict: true, lastError: 'Turnier wurde zwischenzeitlich verändert. Bitte neu laden.' });
      await maria.context.setOffline(false);
      await openAdmin(maria.page, cup);
      await neuLaden(maria.page);
      await maria.page.waitForLoadState('networkidle');
      await expectOnlyDeadLetter(maria.page, mariaId, entryId);
      expect((await localCopy(maria.page, cup.id))?.locationName, 'Regel Q: der Eintrag schützt die Kopie').toBe('Marias Halle');

      const syncStatus = maria.page.locator('[data-testid="sync-status"]');
      await expect(syncStatus).toHaveAttribute('data-state', 'error', { timeout: 10000 });
      await syncStatus.click();
      const list = maria.page.locator('[data-testid="sync-failed-list"]');
      await expect(list).toBeVisible({ timeout: 5000 });
      await expect(maria.page.getByTestId(`sync-failed-reason-${entryId}`)).toHaveText(KONFLIKT_TEXT);
      await expect(maria.page.getByTestId(`sync-retry-${entryId}`)).toHaveCount(0);
      await expect(list.getByText('Erneut versuchen')).toHaveCount(0);
      const discard = maria.page.getByTestId(`sync-discard-${entryId}`);
      await expect(discard).toHaveText(VERWERFEN_UND_LADEN);
      await bild(maria.page, 'konflikt-liste-desktop-v2');
      // Handy: der Kopf baut sich beim Größenwechsel neu auf (Liste zu) – dort erneut öffnen, prüfen und verwerfen
      await maria.page.setViewportSize({ width: 360, height: 780 });
      await expect(list).toHaveCount(0, { timeout: 5000 });
      await syncStatus.click();
      await expect(list).toBeVisible({ timeout: 5000 });
      await expect(maria.page.getByTestId(`sync-failed-reason-${entryId}`)).toHaveText(KONFLIKT_TEXT);
      await expect(maria.page.getByTestId(`sync-retry-${entryId}`)).toHaveCount(0);
      await expect(discard).toHaveText(VERWERFEN_UND_LADEN);
      await expectInsideViewport(maria.page, list); // Bildbefund: das Popover lief links aus dem Bild
      await expectInsideViewport(maria.page, maria.page.getByTestId(`sync-failed-reason-${entryId}`));
      await bild(maria.page, 'konflikt-liste-handy-360-v2');

      await discard.click();
      await maria.page.locator('[data-testid="confirm-dialog-confirm"]').click();

      await expect.poll(async () => (await localCopy(maria.page, cup.id))?.locationName, { message: '@FU-106: Ollis Stand', timeout: 10000 }).toBe('Ollis Halle');
      await expect(syncStatus).not.toHaveAttribute('data-state', 'error', { timeout: 10000 });
      expect((await cupRow(cup.id)).location_name, 'Ollis Änderung bleibt').toBe('Ollis Halle');
    } finally {
      await safeCleanup('Kopie löschen', () => deleteCup(cup.id));
      await maria.context.close();
    }
  });

  test('@FU-109 ohne Verbindung verworfen: nichts gelöscht, Statuszeile unter dem Kopf (Admin Center, Cockpit) verdeckt nichts; mit Verbindung kommt der Stand des Servers', async ({ browser }) => {
    test.setTimeout(180_000);
    const cup = await cloneReleaseCup('verwerfen-offline', { withCoAdmin: false });
    const olli = await newRoleContext(browser, 'owner');
    try {
      const olliId = await fetchUserIdByEmail(E2E_USERS.owner.email);
      const serverOrt = (await cupRow(cup.id)).location_name;
      await openSchedule(olli.page, cup);
      await expect.poll(() => localCopy(olli.page, cup.id), { timeout: 30000 }).not.toBeNull();

      await olli.context.setOffline(true);
      await editLocationOffline(olli.page, cup, 'Verworfene Halle', olliId);
      const entryId = await intoDeadLetter(olli.page, olliId, cup.id, { conflict: false, lastError: 'Spiel zeigt noch auf ein Team, das gelöscht würde' });
      await olli.context.setOffline(false);
      await openAdmin(olli.page, cup);
      await neuLaden(olli.page);
      await olli.page.waitForLoadState('networkidle');
      await expectOnlyDeadLetter(olli.page, olliId, entryId);
      expect((await cupRow(cup.id)).location_name, 'nichts ging zum Server (auch kein erneuter Versand nach dem Start)').toBe(serverOrt);
      // Cockpit einmal mit Verbindung öffnen (ohne Neuladen danach): sein Code-Teil wird verzögert geladen und fehlte
      // später ohne Netz („Lade…“)
      await olli.page.goto(`/#/tournament/${cup.id}/live?matchId=${cup.matchId}`);
      await expect(olli.page.getByTestId('live-cockpit')).toBeVisible({ timeout: 20000 });
      await openAdmin(olli.page, cup);

      await olli.context.setOffline(true); // Hallen-WLAN weg
      const syncStatus = olli.page.locator('[data-testid="sync-status"]');
      await expect(syncStatus).toHaveAttribute('data-state', 'error', { timeout: 10000 });
      await syncStatus.click();
      await expect(olli.page.getByTestId(`sync-retry-${entryId}`)).toHaveCount(1); // ohne Konflikt bleibt „Erneut versuchen“
      await olli.page.getByTestId(`sync-discard-${entryId}`).click();
      await olli.page.locator('[data-testid="confirm-dialog-confirm"]').click();

      const hinweis = olli.page.getByTestId('sync-awaiting-server-copy');
      await expect(hinweis).toHaveText(WARTE_HINWEIS, { timeout: 10000 });
      expect((await localCopy(olli.page, cup.id))?.locationName, 'nichts gelöscht').toBe('Verworfene Halle');
      // Admin Center, Desktop: Zeile unter dem Kopf, Inhalt rückt nach (R1)
      await expectNothingCovered(hinweis);
      await bild(olli.page, 'warte-hinweis-admin-desktop-v3');
      // Handy 360: volle Breite, im Bild, deckend, unter dem Kopf, über dem Offline-Banner, nichts verdeckt
      await olli.page.setViewportSize({ width: 360, height: 780 });
      await expect.poll(async () => (await hinweis.boundingBox())?.width ?? 0, { message: 'Statuszeile über die volle Breite', timeout: 5000 }).toBeGreaterThanOrEqual(359);
      const zeile = await expectInsideViewport(olli.page, hinweis);
      expect(await hinweis.evaluate((el) => getComputedStyle(el).backgroundColor), 'deckend').toMatch(/^rgb\(/);
      const kopf = await olli.page.locator('header').first().boundingBox();
      if (kopf) { expect(zeile.y, 'unter dem Kopf').toBeGreaterThanOrEqual(kopf.y + kopf.height - 1); }
      const banner = olli.page.getByTestId('offline-banner');
      if (await banner.isVisible()) {
        const unten = await banner.boundingBox();
        expect(unten && zeile.y + zeile.height <= unten.y, 'verdeckt das Offline-Banner nicht').toBe(true);
      }
      await expectNothingCovered(hinweis);
      await bild(olli.page, 'warte-hinweis-admin-handy-360-v3');

      // Cockpit (weiter ohne Verbindung): Zeile unter der Anzeigetafel, im Bild, nichts verdeckt
      await olli.page.goto(`/#/tournament/${cup.id}/live?matchId=${cup.matchId}`);
      await expect(olli.page.getByTestId('live-cockpit')).toBeVisible({ timeout: 20000 });
      await expect(hinweis).toHaveText(WARTE_HINWEIS, { timeout: 10000 });
      await expectInsideViewport(olli.page, hinweis);
      await expectNothingCovered(hinweis);
      await bild(olli.page, 'warte-hinweis-cockpit-handy-360-v3');
      await olli.page.setViewportSize({ width: 1280, height: 800 });
      await expect(hinweis).toBeVisible();
      await expectNothingCovered(hinweis);
      await bild(olli.page, 'warte-hinweis-cockpit-desktop-v3');

      await olli.context.setOffline(false);
      await expect.poll(async () => (await localCopy(olli.page, cup.id))?.locationName, { message: '@FU-109: Stand des Servers spätestens 10 s nach Rückkehr der Verbindung', timeout: 10000 }).toBe(serverOrt);
      await expect(hinweis).toHaveCount(0, { timeout: 10000 });
      expect((await cupRow(cup.id)).location_name, 'nichts ging zum Server').toBe(serverOrt);
    } finally {
      await safeCleanup('Kopie löschen', () => deleteCup(cup.id));
      await olli.context.close();
    }
  });
});
