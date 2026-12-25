/**
 * Zwei Geräte an einem Spiel einer Wegwerf-Kopie des Turniertag-Cups (D4b, D5c): Heikos Gerät (Helfer) pfeift an und steuert
 * das Feld, Ollis Gerät (Turnierleitung) übernimmt über die Oberfläche (@FU-027). Jedes Gerät hat eine eigene Geräte-ID.
 * Der Turniertag-Cup selbst bleibt unberührt; `ende` schließt beide Geräte und löscht die Kopie.
 */
import { expect, type Browser, type Page } from '@playwright/test';
import { expectEngineMatchRunningUi, fetchUserIdByEmail, openCockpit } from '../../engineHelpers';
import { addMember } from '../../coadminEinsatz';
import { neuesGeraet } from '../../hallentonHelfer';
import { E2E_USERS } from '../../testData';
import { getRows, type TurniertagMatch } from './shared';
import { legeKopieMitDatumAn } from './wegwerfKopie';

export interface ZweiGeraete {
  kopieId: string;
  spiel: TurniertagMatch;
  gastName: string;
  heiko: Page;
  olli: Page;
  /** Kontext von Heikos Gerät für Netz aus und an. */
  heikoNetz: (an: boolean) => Promise<void>;
  ende: () => Promise<void>;
}

export async function zweiGeraeteAufKopie(browser: Browser, zweck: string): Promise<ZweiGeraete> {
  // Datum heute (Vorschlag der App wäre morgen): angepfiffen wird am Turniertag.
  const kopie = await legeKopieMitDatumAn(browser, zweck, new Date().toISOString().slice(0, 10));
  const spiele = await getRows<TurniertagMatch>(`matches?tournament_id=eq.${kopie.id}&phase=eq.groupStage&order=slot.asc,field.asc&select=id,field,team_a_id,team_b_id`, 'Spiele der Kopie');
  const spiel = spiele[0];
  const teams = await getRows<{ id: string; name: string }>(`teams?tournament_id=eq.${kopie.id}&select=id,name`, 'Teams der Kopie');
  const gastName = teams.find((t) => t.id === spiel.team_b_id)?.name;
  if (!gastName) {
    throw new Error('Gastmannschaft des ersten Gruppenspiels der Kopie fehlt.');
  }
  await addMember(kopie.id, await fetchUserIdByEmail(E2E_USERS.helper.email), 'collaborator', await fetchUserIdByEmail(E2E_USERS.owner.email));
  const heiko = await neuesGeraet(browser, 'helper');
  const olli = await neuesGeraet(browser, 'owner');
  const ende = async (): Promise<void> => {
    await heiko.context.close();
    await olli.context.close();
    await kopie.entfernen();
  };
  try {
    await openCockpit(heiko.page, kopie.id, spiel.id);
    // Erst wenn Heikos Gerät weiß, dass es steuert, tragen seine Einträge die Steuer-Epoche (Abfrage alle 5 s).
    const steuert = heiko.page.waitForResponse(async (antwort) => antwort.url().includes('/rpc/field_control_state') && antwort.ok() && /"isMine"\s*:\s*true/.test(await antwort.text()), { timeout: 30_000 });
    await heiko.page.getByTestId('match-start-button').click();
    await expectEngineMatchRunningUi(heiko.page);
    await steuert;
  } catch (error) {
    await ende();
    throw error;
  }
  return { kopieId: kopie.id, spiel, gastName, heiko: heiko.page, olli: olli.page, heikoNetz: (an) => heiko.context.setOffline(!an), ende };
}

/** Ollis Gerät öffnet das Spiel (nur lesend) und übernimmt mit „Spielleitung übernehmen“ und Bestätigung. */
export async function olliUebernimmt({ olli, kopieId, spiel }: ZweiGeraete): Promise<void> {
  await openCockpit(olli, kopieId, spiel.id);
  await expect(olli.getByTestId('leiste-leitet'), 'Ollis Cockpit nennt, wer steuert').toContainText(`Feld ${spiel.field} wird von Heiko Helfer`, { timeout: 15_000 });
  await olli.getByTestId('leiste-uebernehmen').click();
  await olli.getByTestId('takeover-confirm').click();
  await expectEngineMatchRunningUi(olli);
}
