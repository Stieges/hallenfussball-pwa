/**
 * @HT-003 (Record `docs/anforderungen/2026-10-15_hallenton.md`): Die Halle hört jedes Ende. `matches.actual_start` ist die
 * Ankunftszeit des Anpfiffs am Server. Nach einem Netzausfall kann der Anpfiff von Spiel 11 vor dem Paket (Anpfiff, Abpfiff)
 * von Spiel 9 ankommen; Spiel 9 sieht dann „später angepfiffen“ aus. Erkennbar daran, dass sein Abpfiff (Zeit am Gerät,
 * `actual_end`) vor diesem Anpfiff liegt: dann gilt der Anpfiff als unbekannt (Spielfolge). Spiel 9 ist Engine `CTX_11`,
 * Spiel 11 ist `CTX_12`.
 */
import { describe, expect, it } from 'vitest';
import {
  ABSCHNITT_MS, CTX_11, CTX_12, ENDE_A1, ENDE_A2, PAUSE_MS, T0, anpfiff, ev, zweiterAbschnitt,
} from '../../../../core/hallenton/__tests__/hallentonFixtures';
import type { Tournament } from '../../../../types/tournament';
import { planAusTurnier } from '../lokalerSpielplan';
import { Lage, probe, spielZeile, type ProbeSchritt } from './feldStandTestlage';

const iso = (ms: number): string => new Date(ms).toISOString();

/** Spiel 11: Anpfiff kam zuerst an (`T0 + 1 s`), es läuft normal. */
const ELF_ANKUNFT = T0 + 1000;
/** Spiel 9: Paket kam danach an; abgepfiffen wurde es am Gerät eine Minute vor dem Anpfiff von Spiel 11. */
const NEUN_ANKUNFT = T0 + 2000;
const NEUN_ABPFIFF = T0 - 60_000;

const neunLaeuft = { match_status: 'running', actual_start: iso(NEUN_ANKUNFT) };
const neunBeendet = {
  match_status: 'finished', actual_start: iso(NEUN_ANKUNFT), actual_end: iso(NEUN_ABPFIFF), score_a: 0, score_b: 0,
};
const elfLaeuft = { match_status: 'running', actual_start: iso(ELF_ANKUNFT) };

const spiele = (neun: Record<string, unknown>) => [
  spielZeile(CTX_11, 1, 9, '14:00:00', neun), spielZeile(CTX_12, 1, 11, '14:12:00', elfLaeuft),
];

const VON = ENDE_A1 - 20_000;
const BIS = ENDE_A2 + 6000;

/** Beide Enden von Spiel 11: Halbzeit und, nach dem Wiederanpfiff, Abpfiff. */
function lageElf(neun: Record<string, unknown>): { l: Lage; wiederanpfiff: ProbeSchritt } {
  const l = new Lage({ start: VON, spiele: spiele(neun) });
  l.sende(CTX_12, anpfiff(T0));
  const um = ENDE_A1 + PAUSE_MS;
  return { l, wiederanpfiff: { um, tu: () => l.sende(CTX_12, zweiterAbschnitt(T0).slice(1)) } };
}

const toene = (gespielt: { art: string; schluessel: readonly string[] }[]) =>
  gespielt.map((t) => `${t.art} ${t.schluessel[0].split('|')[0]}`);
const BEIDE_VON_ELF = [`halbzeit ${CTX_12.matchId}`, `abpfiff ${CTX_12.matchId}`];

describe('@HT-003 Anpfiff und Abpfiff von Spiel 9 kommen nach dem Anpfiff von Spiel 11 am Server an', () => {
  it('@HT-003 Spiel 9 ist beendet, Spiel 11 läuft → Halbzeit- und Abpfiff-Ton für Spiel 11', async () => {
    const { l, wiederanpfiff } = lageElf(neunBeendet);
    const { gespielt } = await probe(l, BIS, [wiederanpfiff]);
    expect(toene(gespielt)).toEqual(BEIDE_VON_ELF);
  });

  it('@HT-003 erst der Anpfiff von Spiel 9 ist da, der Abpfiff folgt → danach kommen die Töne von Spiel 11 wieder', async () => {
    const { l, wiederanpfiff } = lageElf(neunLaeuft);
    l.sende(CTX_11, anpfiff(NEUN_ABPFIFF - 2 * ABSCHNITT_MS));
    const abpfiffDa: ProbeSchritt = { um: ENDE_A1 - 12_000, tu: () => l.setzeSpiel(CTX_11.matchId, neunBeendet) };
    const { gespielt } = await probe(l, BIS, [abpfiffDa, wiederanpfiff]);
    expect(toene(gespielt)).toEqual(BEIDE_VON_ELF);
  });

  it('@HT-003 Start ohne Netz: die lokale Turnierkopie behandelt den verspäteten Anpfiff ebenso als unbekannt', () => {
    const spiel = (id: string, ende: string | undefined) => ({
      id, field: 1, round: 1, matchNumber: 9, slotA: { kind: 'team', teamId: 'a' }, slotB: { kind: 'team', teamId: 'b' }, actualStart: iso(NEUN_ANKUNFT), finishedAt: ende,
      matchStatus: 'finished' as const,
    });
    const turnier = { matches: [spiel('a', iso(NEUN_ABPFIFF)), spiel('b', iso(NEUN_ANKUNFT + 60_000)), spiel('c', undefined)] };
    expect(planAusTurnier(turnier as unknown as Tournament).map((s) => s.actualStart)).toEqual([null, NEUN_ANKUNFT, NEUN_ANKUNFT]);
  });

  for (const [fall, ende] of [['mit Abpfiff nach seinem Anpfiff', iso(T0 + 120_000)], ['ohne bekannte Abpfiff-Zeit', null]] as const) {
    it(`@HT-062 Gegenbeispiel: Spiel 11 wurde wirklich später angepfiffen und beendet (${fall}) → Spiel 9 bleibt stumm`, async () => {
      const l = new Lage({
        start: ENDE_A2 - 20_000,
        spiele: [
          spielZeile(CTX_11, 1, 9, '14:00:00', { match_status: 'running', actual_start: iso(T0) }),
          spielZeile(CTX_12, 1, 11, '14:12:00', {
            match_status: 'finished', actual_start: iso(T0 + 60_000), actual_end: ende, score_a: 0, score_b: 0,
          }),
        ],
      });
      l.sende(CTX_11, zweiterAbschnitt(T0));
      l.sende(CTX_12, [...anpfiff(T0 + 60_000), ev('MATCH_END', T0 + 120_000, 1, 60_000)]);
      const { gespielt } = await probe(l, BIS);
      expect(gespielt).toEqual([]);
    });
  }
});
