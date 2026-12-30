/**
 * tests/e2e/cloud/folgenhinweise.cloud.spec.ts — B2b (hf-xos.14): ein offener Folgen-Hinweis sperrt den Turnierabschluss, die Liste der
 * Folgen-Hinweise führt dorthin, „So belassen“ erledigt ihn am Server, danach nennt der Abschluss ihn nicht mehr (@TM-077, @TM-076, @LZ-029,
 * @TM-075). Der Hinweis entsteht im echten Betrieb durch eine Korrektur (match_engine.apply_follow_up, Skript ko-weiterrueck-check.sh);
 * hier legt der Test ihn für den Engine-Cup FOLGENHINWEIS per Service-Role an (lokaler Stack, `getLocalServiceRoleClient` sperrt Produktion)
 * und räumt ihn am Ende weg. Lokal nicht lauffähig ohne den Stack auf den Ports 54321/54322 (für diesen Auftrag tabu): läuft in der CI auf
 * `cloud-desktop`; lokal nur bauen und `--list`.
 * Der Cup hat nur ein Gruppenspiel: der Abschluss bleibt wegen „Gruppe nicht abgeschlossen“ gesperrt, belegt wird deshalb der Punkt
 * „Folgen-Hinweis“ in der Liste „noch offen“ (verschwindet nach „So belassen“), nicht das fertige Abschließen (das belegt D11 im Turniertag).
 */
import path from 'node:path';
import { test, expect, AUTH_DIR } from './fixtures';
import { getLocalServiceRoleClient, safeCleanup } from './helpers';
import { engineCupIds, E2E_USERS } from './testData';
import { fetchUserIdByEmail } from './engineHelpers';

async function legeHinweisAn(ids: ReturnType<typeof engineCupIds>): Promise<number> {
  const { url, headers } = getLocalServiceRoleClient();
  const res = await fetch(`${url}/rest/v1/bracket_notices`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({ tournament_id: ids.tournamentId, match_id: ids.matchId, side: 'A', kind: 'manual_kept', origin_team_id: ids.awayTeamId, current_team_id: ids.homeTeamId }),
  });
  if (!res.ok) {
    throw new Error(`Folgen-Hinweis anlegen fehlgeschlagen: ${res.status} ${await res.text()}`);
  }
  return ((await res.json()) as Array<{ id: number }>)[0].id;
}

interface VerlaufZeile { actor: string | null; created_at: string | null; detail: { noticeId?: number } }

/** Verlaufszeilen `notice_kept` zu einem Hinweis (@TM-076 Z.2: „der Verlauf zeigt, wer ihn wann belassen hat“; Server schreibt Person und Zeit). */
async function ladeVerlauf(tournamentId: string, noticeId: number): Promise<VerlaufZeile[]> {
  const { url, headers } = getLocalServiceRoleClient();
  const res = await fetch(`${url}/rest/v1/bracket_log?tournament_id=eq.${tournamentId}&kind=eq.notice_kept&select=id,actor,created_at,detail`, { headers });
  const zeilen = (await res.json()) as Array<VerlaufZeile>;
  return zeilen.filter((z) => z.detail.noticeId === noticeId);
}

async function loescheVerlauf(tournamentId: string, noticeId: number): Promise<void> {
  const { url, headers } = getLocalServiceRoleClient();
  await fetch(`${url}/rest/v1/bracket_log?tournament_id=eq.${tournamentId}&kind=eq.notice_kept&detail->>noticeId=eq.${noticeId}`, { method: 'DELETE', headers });
}

async function loescheHinweis(noticeId: number): Promise<void> {
  const { url, headers } = getLocalServiceRoleClient();
  await fetch(`${url}/rest/v1/bracket_notices?id=eq.${noticeId}`, { method: 'DELETE', headers });
}

test.describe('@TM-077 @TM-076 B2b: Folgen-Hinweis sperrt den Abschluss, die Liste führt zum Erledigen', () => {
  test.describe.configure({ timeout: 90_000 });

  // eslint-disable-next-line no-empty-pattern
  test.beforeEach(async ({}, testInfo) => {
    test.skip(!testInfo.project.name.includes('desktop'), 'Kopf mit Beschriftung erst ab 1024 px; die Handy-Ansicht belegen die Vitest-Tests');
  });

  test('@TM-077 [E2E-Cloud] offener Folgen-Hinweis: der Abschluss nennt ihn und führt zur Liste; @TM-076 „So belassen“: Hinweis erledigt, Abschluss nennt ihn nicht mehr', async ({ browser }) => {
    const ids = engineCupIds('FOLGENHINWEIS');
    const noticeId = await legeHinweisAn(ids);
    const context = await browser.newContext({ storageState: path.join(AUTH_DIR, 'owner.json') });
    try {
      const page = await context.newPage();
      await page.goto(`/#/tournament/${ids.tournamentId}/admin/dashboard`);
      await page.getByTestId('tournament-finish-open').click({ timeout: 20_000 });
      const dialog = page.getByTestId('finish-dialog');
      const eintrag = dialog.locator('[data-testid="finish-open-item"][data-target*="abschnitt=folgen"]');
      await expect(eintrag, 'der Abschluss nennt den offenen Folgen-Hinweis und führt in die Liste').toBeVisible({ timeout: 20_000 });
      await expect(eintrag).toHaveAttribute('data-target', new RegExp(`offen=1&abschnitt=folgen&hinweis=${noticeId}$`));

      await expect(eintrag, '@LZ-029 der Eintrag nennt die Teams („A statt B im …“)').toContainText(' statt ');
      await eintrag.click();
      const liste = page.getByTestId('folgenhinweise-liste');
      await expect(liste, 'die Ansicht „Offene Punkte“ öffnet über ?offen=1 am Abschnitt Folgen').toBeVisible({ timeout: 20_000 });
      await expect(page).toHaveURL(new RegExp(`offen=1&abschnitt=folgen&hinweis=${noticeId}`));
      const karte = page.getByTestId(`folgenhinweis-karte-${noticeId}`);
      await expect(karte).toHaveAttribute('data-hervorgehoben', 'true');
      await expect(karte).toContainText('Von Hand mit');

      await page.getByTestId(`folgenhinweis-belassen-${noticeId}`).click();
      await expect(page.getByTestId('folgenhinweis-leer'), 'der Hinweis ist erledigt, die Liste hat keinen offenen mehr').toBeVisible({ timeout: 20_000 });
      await expect.poll(async () => {
        const { url, headers } = getLocalServiceRoleClient();
        const res = await fetch(`${url}/rest/v1/bracket_notices?id=eq.${noticeId}&select=resolved_at`, { headers });
        return ((await res.json()) as Array<{ resolved_at: string | null }>)[0]?.resolved_at !== null;
      }, { message: 'am Server ist der Hinweis erledigt (resolved_at gesetzt)', timeout: 15_000 }).toBe(true);

      // @TM-076 Z.2: der Server hält im Verlauf fest, wer den Hinweis wann belassen hat (Person = Olli, Zeit gesetzt)
      const olli = await fetchUserIdByEmail(E2E_USERS.owner.email);
      await expect.poll(async () => (await ladeVerlauf(ids.tournamentId, noticeId)).length, { message: 'Verlauf: eine Zeile notice_kept zu diesem Hinweis', timeout: 15_000 }).toBe(1);
      const [zeile] = await ladeVerlauf(ids.tournamentId, noticeId);
      expect(zeile.actor, 'Verlauf nennt die Person (Olli)').toBe(olli);
      expect(Number.isNaN(Date.parse(zeile.created_at ?? '')), 'Verlauf nennt die Zeit').toBe(false);

      // Danach nennt der Abschluss den Folgen-Hinweis nicht mehr
      await page.goto(`/#/tournament/${ids.tournamentId}/admin/dashboard`);
      await page.getByTestId('tournament-finish-open').click({ timeout: 20_000 });
      await expect(page.getByTestId('finish-dialog').locator('[data-testid="finish-open-item"]').first()).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId('finish-dialog').locator('[data-testid="finish-open-item"][data-target*="abschnitt=folgen"]')).toHaveCount(0);
    } finally {
      await safeCleanup('Verlaufszeile des Tests entfernen', () => loescheVerlauf(ids.tournamentId, noticeId));
      await safeCleanup('Folgen-Hinweis des Tests entfernen', () => loescheHinweis(noticeId));
      await context.close();
    }
  });
});

async function legeKlaerungAn(ids: ReturnType<typeof engineCupIds>, requestedBy: string): Promise<number> {
  const { url, headers } = getLocalServiceRoleClient();
  const res = await fetch(`${url}/rest/v1/clarifications`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({ tournament_id: ids.tournamentId, match_id: ids.matchId, kind: 'set_slot', requested: {}, conflict_code: 'MATCH_STARTED', requested_by: requestedBy }),
  });
  if (!res.ok) {
    throw new Error(`Klärung anlegen fehlgeschlagen: ${res.status} ${await res.text()}`);
  }
  return ((await res.json()) as Array<{ id: number }>)[0].id;
}

/** Entfernt die Klärung und ihre Verlaufszeile `clarification_resolved`. */
async function raeumeKlaerung(tournamentId: string, id: number): Promise<void> {
  const { url, headers } = getLocalServiceRoleClient();
  await fetch(`${url}/rest/v1/bracket_log?tournament_id=eq.${tournamentId}&kind=eq.clarification_resolved&detail->>clarificationId=eq.${id}`, { method: 'DELETE', headers });
  await fetch(`${url}/rest/v1/clarifications?id=eq.${id}`, { method: 'DELETE', headers });
}

test.describe('@LZ-102 „Klärung offen“ führt zur Klärung und lässt sich dort erledigen', () => {
  test.describe.configure({ timeout: 90_000 });

  // eslint-disable-next-line no-empty-pattern
  test.beforeEach(async ({}, testInfo) => {
    test.skip(!testInfo.project.name.includes('desktop'), 'beide Bildschirmgrößen setzt der Test selbst');
  });

  for (const geraet of [{ name: 'PC', width: 1280, height: 720 }, { name: 'Handy', width: 390, height: 844 }]) {
    test(`@LZ-102 [E2E-Cloud] ${geraet.name}: Eintrag → Klärung mit Tasten → „Erledigt“ → der Eintrag fehlt beim nächsten Abschluss`, async ({ browser }) => {
      const ids = engineCupIds('FOLGENHINWEIS');
      const id = await legeKlaerungAn(ids, await fetchUserIdByEmail(E2E_USERS.owner.email));
      const context = await browser.newContext({ storageState: path.join(AUTH_DIR, 'owner.json'), viewport: { width: geraet.width, height: geraet.height } });
      try {
        const page = await context.newPage();
        const oeffne = async () => {
          await page.goto(`/#/tournament/${ids.tournamentId}/admin/dashboard`);
          await page.getByTestId('tournament-finish-open').click({ timeout: 20_000 });
          await expect(page.getByTestId('finish-open-list')).toBeVisible({ timeout: 20_000 });
          // nur der eigene Eintrag: PC und Handy laufen gleichzeitig auf demselben Cup
          return page.locator(`[data-testid="finish-open-item"][data-target$="abschnitt=konflikte&konflikt=${id}"]`);
        };
        const eintrag = await oeffne();
        await expect(eintrag).toContainText('Nicht übernommen');
        await eintrag.click();
        await expect(page).toHaveURL(new RegExp(`offen=1&abschnitt=konflikte&konflikt=${id}`));
        const karte = page.getByTestId(`konflikt-karte-${id}`);
        await expect(karte).toContainText('Das Spiel war inzwischen angepfiffen.', { timeout: 20_000 });
        await page.getByTestId(`konflikt-erledigt-${id}`).click();
        await expect(karte).toHaveCount(0, { timeout: 20_000 });
        await expect(await oeffne()).toHaveCount(0);
      } finally {
        await context.close();
        await safeCleanup('Klärung des Tests entfernen', () => raeumeKlaerung(ids.tournamentId, id));
      }
    });
  }
});
