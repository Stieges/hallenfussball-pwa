/**
 * @TM-174 / @W4-010: die eingeschobene Mindestpause der Finalrunde, aus dem fertigen Plan abgeleitet (nie gespeichert).
 * Rein. Entschieden wird an der geplanten Zeit (`originalStart`, sonst Anstoß), gezeigt wird die aktuelle – so bleibt
 * die Pause bei „Zeiten verschieben“ stehen, und von Hand entstandene Lücken heißen nicht Mindestpause.
 */
import type { ScheduledMatch } from './scheduleTypes';

export interface RestPause {
  from: Date;
  to: Date;
}

/**
 * Eine Pause vor Anstoß `t` steht da, wenn (a) seit dem vorigen geplanten Anstoß mindestens ein Zeitfenster frei ist und
 * (b) ein Spiel dieses Anstoßes genau 1 + `minRestSlots` Fenster nach einem seiner Zulieferer geplant ist.
 *
 * Ohne gespeicherten Anstoß (Import, alter Plan) ist die Zeit nur aus dem Zeitfenster der Gruppenphase berechnet; eine
 * Lücke daraus hat niemand geplant – dann keine Zeile.
 *
 * @param finals alle Spiele der Finalrunde
 * @param slotMinutes Länge eines Zeitfensters der Finalrunde (Spieldauer mit Halbzeiten plus Wechsel)
 * @param untimed Kennungen gespeicherter Spiele ohne `scheduledTime`
 */
export function knockoutRestGaps(
  finals: readonly ScheduledMatch[],
  slotMinutes: number,
  minRestSlots: number,
  untimed: ReadonlySet<string> = new Set(),
): RestPause[] {
  const slot = slotMinutes * 60000;
  if (minRestSlots < 1 || slot <= 0) {
    return [];
  }
  const planned = (match: ScheduledMatch): number => new Date(match.originalStart ?? match.startTime).getTime();
  const byId = new Map(finals.map((match) => [match.id, match]));
  const waitedForFeeder = (match: ScheduledMatch): boolean => [match.originA, match.originB].some((origin) => {
    const feeder = origin?.kind === 'matchResult' ? byId.get(origin.matchId) : undefined;
    return feeder !== undefined && !untimed.has(feeder.id) && planned(match) - planned(feeder) === (1 + minRestSlots) * slot;
  });

  const kickoffs = [...new Set(finals.map(planned))].sort((a, b) => a - b);
  return kickoffs.slice(1).flatMap((kickoff, index) => {
    const previous = kickoffs[index];
    const here = finals.filter((match) => planned(match) === kickoff);
    const before = finals.filter((match) => planned(match) === previous);
    const stored = [...before, ...here].every((match) => !untimed.has(match.id));
    if (kickoff - previous < 2 * slot || !stored || !here.some(waitedForFeeder)) {
      return [];
    }
    const from = Math.max(...before.map((m) => m.startTime.getTime())) + slot;
    const to = Math.min(...here.map((match) => match.startTime.getTime()));
    return to > from ? [{ from: new Date(from), to: new Date(to) }] : [];
  });
}
