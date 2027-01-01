/**
 * @W4-054: Die Zeit-Empfehlung nennt die Dauer des Spielplans, der nach dem Übernehmen entsteht – im echten Assistenten,
 * am Handy (390 px).
 */
import { test, expect } from './helpers/test-fixtures';
import { buildVisualTournament } from './visual/helpers';

const ID = 'w4054-turnier';
const TEAMS = Array.from({ length: 8 }, (_, i) => ({
  id: `00000000-0000-4000-8000-0000000000d${String(i + 1)}`,
  name: `Team ${String(i + 1)}`,
  group: i % 2 === 0 ? 'A' : 'B',
}));

const entwurf = () => buildVisualTournament({
  id: ID,
  title: 'Hallencup Zeitrahmen',
  matches: [],
  extra: {
    status: 'draft', lastVisitedStep: 3, teams: TEAMS, numberOfTeams: 8, numberOfGroups: 2, numberOfFields: 2,
    groupSystem: 'groupsAndFinals', finalsConfig: { preset: 'top-4' }, minRestSlots: 1,
    groupPhaseGameDuration: 10, groupPhaseBreakDuration: 2, finalRoundGameDuration: 10, finalRoundBreakDuration: 2,
    breakBetweenPhases: 5,
  },
});

test('@W4-054 2 Stunden reichen nicht: Karte und Schätzung nennen 2 Std. 10 Minuten', async ({ page, seedIndexedDB }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedIndexedDB({ tournaments: [entwurf()] });
  await page.goto(`/#/tournament/${ID}/edit?step=3`);
  await page.getByRole('button', { name: /Smart-Konfiguration/ }).click();

  await page.locator('#available-hours').fill('2');
  await page.locator('#available-minutes').fill('0');
  const haken = page.locator('#smart-config-panel input[type="checkbox"]');
  for (const nr of [1, 2, 3]) { await haken.nth(nr).check(); }
  await page.getByRole('button', { name: 'Optimale Konfiguration berechnen' }).click();

  await expect(page.getByTestId('smart-config-duration')).toHaveText('Turnierdauer: 2 Std. 10 Minuten');
  await expect(page.getByTestId('smart-config-teams-short')).toContainText('Die Zeit reicht mit 8 Teams nicht');

  await page.getByRole('button', { name: 'Empfohlene Konfiguration übernehmen' }).click();
  await expect(page.getByTestId('smart-config-applied')).toBeVisible();
  await expect(page.getByTestId('duration-estimate')).toContainText('2 Std. 10 Minuten');
});

for (const thema of ['light', 'dark'] as const) {
  test(`@W4-054 Fixe Einschränkungen am Handy (${thema}): ein Pfeil je Auswahlfeld, nichts ragt aus dem Kasten`, async ({ page, seedIndexedDB }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: thema });
    await seedIndexedDB({ tournaments: [entwurf()] });
    await page.goto(`/#/tournament/${ID}/edit?step=3`);
    await page.getByRole('button', { name: /Smart-Konfiguration/ }).click();
    await expect(page.getByTestId('smart-config-duration')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', thema);

    const felder = await page.locator('#smart-config-panel select').evaluateAll((selects) => selects.map((select) => {
      const stil = getComputedStyle(select);
      // der gelbe Kasten ist der Vorfahr, der die ganze Liste der Vorgaben umschließt
      const kasten = select.closest('label')?.parentElement?.parentElement;
      if (!kasten) { throw new Error('Kasten der Vorgaben nicht gefunden'); }
      const innen = kasten.getBoundingClientRect().right - parseFloat(getComputedStyle(kasten).paddingRight);
      return {
        pfeil: stil.backgroundImage !== 'none',
        wiederholung: stil.backgroundRepeat,
        freiRechts: parseFloat(stil.paddingRight),
        ueberstand: Math.max(0, Math.round(select.getBoundingClientRect().right - innen)),
      };
    }));

    expect(felder).toHaveLength(4);
    for (const feld of felder) {
      expect.soft(feld.pfeil).toBe(true);
      expect.soft(feld.wiederholung).toBe('no-repeat');
      expect.soft(feld.freiRechts).toBeGreaterThanOrEqual(40); // 16 px Abstand + 16 px Pfeil + Luft zum Wert
      expect.soft(feld.ueberstand).toBe(0);
    }
  });
}

for (const breite of [390, 1440] as const) {
  test(`@W4-056 überholte Empfehlung nicht übernehmbar, neu berechnen und übernehmen (${String(breite)} px)`, async ({ page, seedIndexedDB }) => {
    await page.setViewportSize({ width: breite, height: breite === 390 ? 844 : 900 });
    await seedIndexedDB({ tournaments: [entwurf()] });
    await page.goto(`/#/tournament/${ID}/edit?step=3`);
    await page.getByRole('button', { name: /Smart-Konfiguration/ }).click();
    const uebernehmen = page.getByRole('button', { name: 'Empfohlene Konfiguration übernehmen' });
    await expect(uebernehmen).toBeVisible();

    // der Regler „Anzahl Teams“ im Schritt (die Vorgabe der Empfehlung heißt „Anzahl Teams:“)
    const teamzahl = page.locator('label', { hasText: /^Anzahl Teams$/ }).locator('..');
    await teamzahl.getByRole('button', { name: '+' }).click();
    await teamzahl.getByRole('button', { name: '+' }).click();

    await expect(uebernehmen).toHaveCount(0);
    await expect(page.getByTestId('smart-config-stale')).toHaveText('Eingaben geändert. Bitte neu berechnen.');
    await expect(teamzahl).toContainText('10');
    // der Hinweis steht direkt unter „Berechnen“
    const taste = await page.getByRole('button', { name: 'Optimale Konfiguration berechnen' }).boundingBox();
    const hinweis = await page.getByTestId('smart-config-stale').boundingBox();
    const abstand = (hinweis?.y ?? 0) - ((taste?.y ?? 0) + (taste?.height ?? 0));
    expect(abstand).toBeGreaterThanOrEqual(0);
    expect(abstand).toBeLessThanOrEqual(16);
    // @W4-057: das festgehaltene Feld folgt dem eingestellten Wert
    await expect(page.locator('#smart-config-panel select').first()).toHaveValue('10');

    await page.getByRole('button', { name: 'Optimale Konfiguration berechnen' }).click();
    await expect(page.getByTestId('smart-config-stale')).toHaveCount(0);
    await uebernehmen.click();
    await expect(page.getByTestId('smart-config-applied')).toBeVisible();
    await expect(teamzahl).toContainText('10');
  });
}

const elfTeams = () => {
  const turnier = entwurf();
  const teams = Array.from({ length: 11 }, (_, i) => ({
    id: `00000000-0000-4000-8000-0000000000e${i.toString(16)}`,
    name: `Team ${String(i + 1)}`,
    group: i < 6 ? 'A' : 'B',
  }));
  return { ...turnier, teams, numberOfTeams: 11 };
};

for (const breite of [390, 1440] as const) {
  test(`@W4-058 berechnen und übernehmen lässt Felder und Pause, wie sie sind (${String(breite)} px)`, async ({ page, seedIndexedDB }) => {
    await page.setViewportSize({ width: breite, height: breite === 390 ? 844 : 900 });
    await seedIndexedDB({ tournaments: [elfTeams()] });
    await page.goto(`/#/tournament/${ID}/edit?step=3`);
    const felder = page.locator('label', { hasText: /^Anzahl Felder$/ }).locator('..');
    await expect(felder).toContainText('2');
    await page.getByRole('button', { name: /Smart-Konfiguration/ }).click();
    await page.locator('#available-hours').fill('4');
    await page.getByRole('button', { name: 'Optimale Konfiguration berechnen' }).click();

    await expect(page.getByTestId('smart-config-duration')).toHaveText('Turnierdauer: 3 Std. 34 Minuten');
    await page.getByRole('button', { name: 'Empfohlene Konfiguration übernehmen' }).click();
    await expect(page.getByTestId('smart-config-applied')).toBeVisible();
    await expect(page.getByTestId('duration-estimate')).toContainText('3 Std. 34 Minuten');
    await expect(felder).toContainText('2');

    // neu geöffnet zeigen die (nicht festgehaltenen) Auswahlfelder, was jetzt eingestellt ist
    await page.getByRole('button', { name: /Smart-Konfiguration/ }).click();
    const auswahl = page.locator('#smart-config-panel select');
    await expect(auswahl.nth(1)).toHaveValue('2');
    await expect(auswahl.nth(2)).toHaveValue('10');
    await expect(auswahl.nth(3)).toHaveValue('2');
  });
}
