/**
 * @GB-016, @GB-024 (hf-2lhy): 12 Teams in 2 Gruppen eingeteilt, dann 3 Gruppen. Die alte Einteilung verfällt, die App
 * sagt es im Modus und in der Übersicht, führt zu „Teams“; nach dem Verteilen entsteht ein Plan mit drei Gruppen.
 * Am Handy (390 px) und am Laptop (1440 px).
 */
import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

const weiter = async (page: Page, schritt: number): Promise<void> => {
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/tournament/new\\?step=${String(schritt)}`));
};

/** Zahlenfeld mit Minus- und Plus-Taste auf den Zielwert stellen. */
const stelle = async (page: Page, label: string, ziel: number): Promise<void> => {
  const feld = page.locator(`label:text-is("${label}")`).locator('..');
  const wert = async (): Promise<number> => Number((await feld.innerText()).replace(label, '').replace(/\D/g, ''));
  for (let ist = await wert(); ist !== ziel; ist = await wert()) {
    await feld.getByRole('button', { name: ist < ziel ? '+' : '−' }).click();
  }
};

const zuSchritt = async (page: Page, schritt: number, name: string): Promise<void> => {
  await page.getByRole('tab', { name: new RegExp(name) }).click();
  await expect(page).toHaveURL(new RegExp(`step=${String(schritt)}`));
};

/** Gruppen der Gruppenspiele des veröffentlichten Turniers aus der Ablage des Geräts. */
const gespeicherterPlan = (page: Page): Promise<{ spiele: number; gruppen: string[] } | null> => page.evaluate(() => new Promise((resolve) => {
  const offen = indexedDB.open('hallenfussball', 1);
  offen.onerror = () => resolve(null);
  offen.onsuccess = () => {
    const db = offen.result;
    const alle = db.transaction('cache', 'readonly').objectStore('cache').getAll();
    alle.onsuccess = () => {
      db.close();
      type Turnier = { title?: string; status?: string; matches?: Array<{ group?: string }> };
      const eintraege = (alle.result as unknown[]).flatMap((e) => {
        const wert = (e as { value?: unknown }).value ?? e;
        return (Array.isArray(wert) ? wert : [wert]) as Turnier[];
      });
      const turnier = eintraege.find((t) => t.title === 'Hallencup Nord' && t.status === 'published');
      resolve(turnier?.matches
        ? { spiele: turnier.matches.length, gruppen: [...new Set(turnier.matches.map((m) => m.group ?? ''))].sort() }
        : null);
    };
  };
}));

for (const [breite, hoehe] of [[390, 844], [1440, 900]] as const) {
  test(`@GB-016 Gruppenzahl 2 → 3 bei 12 Teams: Verfall, Grund, neu verteilen, Plan mit drei Gruppen (${String(breite)} px)`, async ({ page }) => {
    await page.setViewportSize({ width: breite, height: hoehe });
    await page.goto('/#/tournament/new');
    await page.locator('input[placeholder*="Hallencup"]').first().fill('Hallencup Nord');
    await page.locator('input[placeholder*="Sporthalle"]').first().fill('Sporthalle Nordheim');
    const datum = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    await page.locator('input[type="date"]').first().fill(datum);
    await page.locator('input[type="time"]').first().fill('10:00');
    await weiter(page, 2);
    await page.getByTestId('wizard-type-classic').click();
    await weiter(page, 3);
    await page.locator('select').filter({ has: page.locator('option[value="groupsAndFinals"]') }).selectOption('groupsAndFinals');
    await stelle(page, 'Anzahl Teams', 12);
    await stelle(page, 'Anzahl Gruppen', 2);
    await stelle(page, 'Anzahl Felder', 2);
    const finalrunde = page.getByRole('button', { name: /Finalrunde/ }).and(page.locator('[aria-expanded]')).last();
    if (await finalrunde.getAttribute('aria-expanded') !== 'true') { await finalrunde.click(); }
    await page.getByTestId('finals-preset-none').click();
    await weiter(page, 4);
    await weiter(page, 5);
    await page.getByTestId('wizard-generate-teams').click();
    await page.getByTestId('wizard-auto-assign-groups').click();

    await zuSchritt(page, 3, 'Modus');
    await stelle(page, 'Anzahl Gruppen', 3);
    await expect(page.getByTestId('wizard-group-assignment-hint')).toContainText('Die Teams haben noch keine Gruppe.');

    // Die Übersicht ist noch nicht besucht (Reiter gesperrt); die Adresse führt trotzdem hin, ohne neu zu laden
    await page.goto('/#/tournament/new?step=6');
    await page.getByTestId('wizard-show-preview').click();
    await expect(page.getByTestId('wizard-schedule-error')).toContainText('12 Teams ohne Gruppe');
    await expect(page.getByTestId('preview-publish')).toHaveCount(0);
    await page.getByRole('button', { name: 'Zurück zur Bearbeitung' }).click();
    await expect(page).toHaveURL(/step=5/);

    const kasten = page.getByTestId('wizard-teams-without-group');
    await expect(kasten).toContainText('12 Teams ohne Gruppe');
    await kasten.getByTestId('wizard-auto-assign-groups').click();
    await expect(kasten).toHaveCount(0);
    await weiter(page, 6);
    await page.getByTestId('wizard-show-preview').click();
    await page.getByTestId('preview-publish').click();

    await expect.poll(() => gespeicherterPlan(page)).toEqual({ spiele: 18, gruppen: ['A', 'B', 'C'] });
  });
}
