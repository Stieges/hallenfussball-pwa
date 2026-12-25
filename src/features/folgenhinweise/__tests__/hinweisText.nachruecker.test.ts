/**
 * Satz beim Nachrücken (@TM-217, @TM-218, @TM-099, Plan Finalrunde § 3.11): „<Team> spielt in dieser Runde schon, <Nachrücker>
 * rückt nach“. Er steht nur, wenn der Turnierstand das sicher hergibt; sonst der neutrale Satz, nie „müsste neu angesetzt
 * werden“. Echte deutsche Texte.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
vi.unmock('i18next');
vi.unmock('react-i18next');
import i18n from 'i18next';
import { initRealDeI18n } from '../../../test/realDeI18n';
import { createMockMatch, createMockTeam, createMockTournament } from '../../../test/factories';
import { testUuid } from '../../../test/testIds';
import { resolveSlot, teamSlot } from '../../../core/models/matchSlot';
import type { Match, MatchStatus, Tournament } from '../../../types/tournament';
import { abschlussTeamsSatz, describeFolgenHinweis, type HinweisT } from '../model/hinweisText';
import { hinweis } from './folgenKit';

const t: HinweisT = (key, options) => String(i18n.t(key, options as never));
beforeAll(async () => { await initRealDeI18n(); });

const [nord, ufer, berg, sued] = [1, 2, 3, 4].map((n) => testUuid(n));
const [hf1, hf2, platz7] = [101, 102, 103].map((n) => testUuid(n));
const rang = (group: string, rank: number) => ({ kind: 'groupRank', group, rank }) as const;
const spiel = (id: string, label: string, a: [string, string, number], b: [string, string, number], over: Partial<Match> = {}): Match =>
  createMockMatch({
    id, label, isFinal: true, matchStatus: 'scheduled',
    slotA: resolveSlot(rang(a[1], a[2]), a[0]), slotB: resolveSlot(rang(b[1], b[2]), b[0]),
    originA: rang(a[1], a[2]), originB: rang(b[1], b[2]), ...over,
  });

/** Nach der Korrektur B: Ufer ist 1B und spielt in Halbfinale 1; in Halbfinale 2 ist DJK Berg nachgerückt. */
function turnier(st1: MatchStatus, st2: MatchStatus, over: { start1?: string; start2?: string } = {}): Tournament {
  const namen = [[nord, 'FC Nord'], [ufer, 'VfB Ufer'], [berg, 'DJK Berg'], [sued, 'SV Süd']];
  return createMockTournament({
    teams: namen.map(([id, name]) => createMockTeam({ id, name })),
    matches: [
      spiel(hf1, '1. Halbfinale', [nord, 'A', 1], [ufer, 'B', 2], { matchStatus: st1, actualStart: over.start1 }),
      spiel(hf2, '2. Halbfinale', [berg, 'B', 1], [sued, 'A', 2], { matchStatus: st2, actualStart: over.start2 }),
    ],
  });
}
const VORHER = '2026-12-17T09:00:00Z';
const NACHHER = '2026-12-17T11:00:00Z';
const HF2_HEIM = hinweis({ kind: 'started_follow_up', matchId: hf2, side: 'A', originTeamId: ufer, currentTeamId: berg });
const HF1_GAST = hinweis({ kind: 'started_follow_up', matchId: hf1, side: 'B', originTeamId: berg, currentTeamId: ufer });
const satz = (h: typeof HF2_HEIM, tour: Tournament) => describeFolgenHinweis(h, tour, t).satz;
const NACHGERUECKT = 'VfB Ufer spielt in dieser Runde schon, DJK Berg rückt nach.';
const NEUTRAL = 'Eine Korrektur ändert, wer in einem Folgespiel antritt.';

describe('@TM-217 Nachrücker-Satz', () => {
  it.each([
    ['geplant', 'scheduled', undefined],
    ['nach dem Hinweis angepfiffen', 'running', NACHHER],
    ['nach dem Hinweis beendet', 'finished', NACHHER],
  ] as const)('Nachrücker-Spiel %s', (_fall, st2, start2) => {
    expect(satz(HF2_HEIM, turnier('running', st2, { start1: VORHER, start2 }))).toBe(NACHGERUECKT);
  });

  it('angepfiffen ohne bekannte Anstoßzeit: neutral', () => {
    expect(satz(HF2_HEIM, turnier('running', 'running', { start1: VORHER }))).toBe(NEUTRAL);
  });

  it('die feste, abweichende Seite behält ihren Satz', () => {
    expect(satz(HF1_GAST, turnier('running', 'scheduled', { start1: VORHER }))).toBe(
      'Nach der Korrektur käme DJK Berg, im Halbfinale 1 steht VfB Ufer. Das Spiel läuft bereits und müsste neu angesetzt werden.',
    );
  });

  it('Gegenbeispiel: das Team des Platzes steht nur in einem nicht angepfiffenen Spiel – neutral, kein „spielt schon“', () => {
    expect(satz(HF2_HEIM, turnier('scheduled', 'scheduled'))).toBe(NEUTRAL);
  });

  it('@TM-099 Hand-Seite: das Team des Platzes ist von Hand im anderen Halbfinale gesetzt', () => {
    const tour = turnier('scheduled', 'scheduled');
    const hand = { ...tour, matches: tour.matches.map((m) => (m.id === hf1 ? { ...m, slotB: teamSlot(ufer) } : m)) };
    expect(satz(HF2_HEIM, hand)).toBe(NACHGERUECKT);
  });

  it('@TM-221 Platzierungsspiel: vergeben macht schon die nicht angepfiffene Seite eines Hauptspiels', () => {
    const tour = turnier('scheduled', 'scheduled');
    const mitPlatz = { ...tour, matches: [...tour.matches, spiel(platz7, 'Spiel um Platz 7', [sued, 'A', 4], [berg, 'B', 4], { finalType: 'seventhEighth' })] };
    const h = hinweis({ kind: 'started_follow_up', matchId: platz7, side: 'A', originTeamId: ufer, currentTeamId: sued });
    expect(satz(h, mitPlatz)).toBe('VfB Ufer spielt in dieser Runde schon, SV Süd rückt nach.');
  });

  it('Abschluss-Zeile: beim Nachrücker kein „A statt B“, bei der festen Seite wie bisher', () => {
    const tour = turnier('running', 'scheduled', { start1: VORHER });
    expect(abschlussTeamsSatz(HF2_HEIM, tour, t)).toBeNull();
    expect(abschlussTeamsSatz(HF1_GAST, tour, t)).toBe('DJK Berg statt VfB Ufer im Halbfinale 1. Prüfe den Hinweis.');
  });
});
