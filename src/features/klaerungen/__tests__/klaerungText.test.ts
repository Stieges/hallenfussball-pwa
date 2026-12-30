/** Jede Art (`clarifications.kind`) und jeder Grund (`conflict_code`) hat einen eigenen Text, DE und EN; Unbekanntes bleibt neutral. */
import { describe, expect, it, vi } from 'vitest';
vi.unmock('i18next');
import i18n from 'i18next';
import de from '../../../i18n/locales/de/tournament.json';
import en from '../../../i18n/locales/en/tournament.json';
import { CONFLICT_CODES } from '../../../core/repositories/groupCompletionCloud';
import { beschreibeKlaerung } from '../klaerungText';
import { klaerungTurnier } from './klaerungKit';

const KINDS = ['complete_group', 'reopen_group', 'set_slot', 'swap_sides', 'set_advancement', 'set_slot_source'];

describe.each([['de', de], ['en', en]] as const)('Texte der Klärungen (%s)', (sprache, texte) => {
  const beschreibe = async (kind: string, conflictCode: string) => {
    const instanz = i18n.createInstance();
    await instanz.init({ lng: sprache, ns: ['tournament'], resources: { [sprache]: { tournament: texte } } });
    return beschreibeKlaerung({ id: 1, kind, conflictCode, createdAt: '2026-12-30T11:00:00Z' }, klaerungTurnier(), instanz.t.bind(instanz) as never);
  };

  it('jeder Grund ergibt einen eigenen Satz', async () => {
    const saetze = await Promise.all(CONFLICT_CODES.map(async (code) => (await beschreibe('set_slot', code)).satz));
    saetze.forEach((satz) => expect(satz).not.toContain('konflikte.'));
    expect(new Set(saetze).size).toBe(CONFLICT_CODES.length);
  });

  it('jede Art ergibt einen eigenen Titel', async () => {
    const titel = await Promise.all(KINDS.map(async (kind) => (await beschreibe(kind, 'STALE_VERSION')).titel));
    titel.forEach((t) => expect(t).not.toContain('konflikte.'));
    expect(new Set(titel).size).toBe(KINDS.length);
  });

  it('unbekannte Art und unbekannter Grund: neutraler Text statt Absturz oder Schlüssel', async () => {
    const b = await beschreibe('etwas_neues', 'NEUER_GRUND');
    expect(b.titel.length).toBeGreaterThan(0);
    expect(b.satz.length).toBeGreaterThan(0);
    expect(`${b.titel} ${b.satz}`).not.toMatch(/konflikte\.|etwas_neues|NEUER_GRUND/);
  });
});
