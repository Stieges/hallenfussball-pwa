/**
 * @FU-134 (Verwaltung › Metadaten): Eine Eingabe, die genau beim Ankommen eines neuen Turnier-Stands passiert, geht nicht
 * verloren (C-EINSTELLUNGEN-EINGABE-SPRINGT-ZURUECK) – docs/anforderungen/plattform/2026-09-24_fundament-gemeinsamer-stand.md.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
vi.mock('../../../../auth/hooks/useCan', () => ({ useCan: () => true }));
vi.mock('../../../../../hooks/useTournaments', () => ({ useTournaments: () => ({ saveTournament: vi.fn(() => Promise.resolve()), tournaments: [] }) }));
vi.mock('../../../../../hooks/useTournamentStartState', () => ({ useTournamentStartState: () => ({ state: 'unknown' }) }));
import type { Tournament } from '../../../../../types/tournament';
import { initRealDeI18n } from '../../../../../test/realDeI18n';
import { buehne, ruhe, tippe, type Buehne } from '../../../../../test/eingabeImAbgleich';
import { checkedVersion } from '../../../../../core/repositories/confirmedVersion';

vi.unmock('i18next');
vi.unmock('react-i18next');
await initRealDeI18n();

import { MetadataCategory } from '../index';

function turnier(overrides: Partial<Tournament> = {}): Tournament {
  return {
    id: 't1', title: 'Live-Cup', status: 'published', version: 3, teams: [], matches: [],
    startDate: '2099-03-01', startTime: '10:00', date: '2099-03-01', timeSlot: '10:00',
    ageClass: 'U11', location: { name: 'Halle Süd', city: 'Musterstadt' }, ...overrides,
  } as unknown as Tournament;
}
const mitNummer = (phone: string, version: number): Tournament => turnier({ version, contactInfo: { name: 'Olli', phone } });
const marias = turnier({ version: 4, location: { name: 'Marias Halle', city: 'Musterstadt' } });

const onTournamentUpdate = vi.fn();
let b: Buehne;
const knopfMit = (text: string): HTMLButtonElement | undefined => [...b.host.querySelectorAll('button')].find((el) => el.textContent.includes(text));
const klappeAuf = (titel: string): void => { [...b.host.querySelectorAll<HTMLElement>('[role="button"]')].find((el) => el.textContent.includes(titel))?.click(); };
async function zeige(start: Tournament): Promise<void> {
  onTournamentUpdate.mockClear();
  b = await buehne(start, (t) => <MetadataCategory tournamentId="t1" tournament={t} onTournamentUpdate={onTournamentUpdate} />);
  klappeAuf('Ort & Kontakt');
  klappeAuf('Private Notizen');
  await ruhe();
}
afterEach(async () => { await b.abbauen(); });

const ort = (): HTMLInputElement => b.host.querySelector<HTMLInputElement>('input[list="location-suggestions"]')!;
const notizen = (): HTMLTextAreaElement => b.host.querySelector('textarea[placeholder^="Notizen für dich"]')!;
const knopf = (): HTMLButtonElement => knopfMit('Änderungen speichern')!;
const hatWert = (wert: string): boolean => [...b.host.querySelectorAll('input')].some((i) => i.value === wert);
async function speichere(): Promise<Tournament> {
  knopf().click();
  await ruhe();
  return onTournamentUpdate.mock.calls[0]?.[0] as Tournament;
}

describe('@FU-134 Verwaltung › Metadaten: Eingabe beim Ankommen eines neuen Stands', () => {
  it('Fall 1: fremde Telefonnummer – Ollis Ort bleibt, „Speichern“ ist frei, die Nummer ist nachgezogen', async () => {
    await zeige(mitNummer('0170 111', 3));

    await b.neuerStandMitEingabe(mitNummer('0170 222', 4), () => tippe(ort(), 'Ollis Halle'));

    expect(ort().value).toBe('Ollis Halle');
    expect(knopf().disabled).toBe(false);
    expect(hatWert('0170 222')).toBe(true);
    const gesendet = await speichere();
    expect(gesendet.location.name).toBe('Ollis Halle');
    expect(gesendet.contactInfo?.phone).toBe('0170 222');
    expect(checkedVersion(gesendet)).toBe(4);
  });

  it('Fall 2: fremder Ort – beim Tippen steht Marias Ort schon im Feld (kein blindes Überschreiben), Ollis Eingabe bleibt', async () => {
    await zeige(turnier());
    let gesehen = '';

    await b.neuerStandMitEingabe(marias, () => { gesehen = ort().value; tippe(ort(), 'Ollis Halle'); });

    expect(gesehen, 'gezeichneter Stand und Formular gehen nie auseinander').toBe('Marias Halle');
    expect(ort().value).toBe('Ollis Halle');
    expect(knopf().disabled).toBe(false);
  });

  it('Fall 3: Eingabe vor dem neuen Stand – bleibt, bei fremdem Ort beruht das Speichern auf dem alten Stand (@FU-108)', async () => {
    await zeige(turnier());
    tippe(ort(), 'Ollis Halle');
    await ruhe();

    await b.neuerStand(marias);

    expect(ort().value).toBe('Ollis Halle');
    expect(checkedVersion(await speichere())).toBe(3);
  });

  it('Fall 3: Eingabe nach dem Abgleich – bleibt, Speichern beruht auf dem neuen Stand', async () => {
    await zeige(turnier());
    await b.neuerStand(turnier({ version: 4 }));

    tippe(ort(), 'Ollis Halle');
    await ruhe();

    expect(ort().value).toBe('Ollis Halle');
    expect(checkedVersion(await speichere())).toBe(4);
  });

  it('Fall 4: private Notiz beim Ankommen eines neuen Stands – die Notiz bleibt, „Speichern“ ist frei', async () => {
    await zeige(turnier({ adminNotes: 'alt' }));

    await b.neuerStandMitEingabe(turnier({ version: 4, title: 'Live-Cup Ost', adminNotes: 'alt' }), () => tippe(notizen(), 'Ollis Notiz'));

    expect(notizen().value).toBe('Ollis Notiz');
    expect(knopf().disabled).toBe(false);
    const gesendet = await speichere();
    expect(gesendet.adminNotes).toBe('Ollis Notiz');
    expect(gesendet.title).toBe('Live-Cup Ost');
  });
});
