/**
 * Setzregel der Finalrunde für 2 und mehr Gruppen (Record Turniermodi, „Die Setzregel in Worten“, Schritte 1–7);
 * reine Rechnung ohne React. 1 Gruppe mit Halbfinale (1–4, 2–3, @TM-142) folgt aus denselben Schritten.
 *
 * Gruppen zählen ab 0 (erste Gruppe des Turniers = „A“). Spiele stehen von oben nach unten; zwei benachbarte Spiele
 * speisen dasselbe Folgespiel (`followUpRound`). Die Suche dazu liegt in `knockoutSeedingSearch.ts`.
 */
import { bySeed, firstFit, isBalanced, type Candidate } from './knockoutSeedingSearch';

export type FinalsField = 2 | 4 | 8 | 16;

export interface GroupPlace {
  group: number;
  rank: number;
}

export type TemplateSide =
  | { kind: 'fixed'; place: GroupPlace }
  | { kind: 'allocated'; fillRank: number; options: GroupPlace[] };

/** Schritt 1: so viele Plätze je Gruppe direkt, der Rest an die besten Teams auf dem nächsten Platz. */
export function seedingShape(groupCount: number, field: FinalsField): { direct: number; fillers: number; fillRank: number } {
  if (!Number.isInteger(groupCount) || groupCount < 1 || groupCount > field) {
    throw new Error(`Keine Setzregel für ${groupCount} Gruppen mit ${field} Teams in der Finalrunde`);
  }
  const direct = Math.floor(field / groupCount);
  return { direct, fillers: field - direct * groupCount, fillRank: direct + 1 };
}

/** Schritt 7: Folgerunde nach `matchCount` Spielen – je zwei benachbarte Spiele, Sieger gegen Sieger. */
export function followUpRound(matchCount: number): { home: number; away: number }[] {
  return Array.from({ length: Math.floor(matchCount / 2) }, (_, i) => ({ home: 2 * i, away: 2 * i + 1 }));
}

/** Schritte 2–4: die Vorlage mit namenlosen Auffüllern (`group: null`), Platz für Platz von oben nach unten. */
function anonymousTemplate(groupCount: number, field: FinalsField): Candidate[] {
  const { direct, fillers, fillRank } = seedingShape(groupCount, field);
  const teams: Candidate[] = [];
  for (let rank = 1; rank <= direct; rank++) {
    for (let group = 0; group < groupCount; group++) {
      teams.push({ group, rank });
    }
  }
  for (let i = 0; i < fillers; i++) {
    teams.push({ group: null, rank: fillRank });
  }
  const slots = firstFit(Array.from({ length: field }, () => null), teams, direct);
  if (slots === null) {
    throw new Error(`Setzregel nicht erfüllbar (${groupCount} Gruppen, ${field} Teams)`);
  }
  return slots;
}

/** Alle Auswahlen von `size` Einträgen, zuerst die spätesten der Reihe (Schritt 5 „wechseln die spätesten“). */
function latestSubsets(count: number, size: number): number[][] {
  if (size === 0) { return [[]]; }
  const result: number[][] = [];
  for (let last = count - 1; last >= size - 1; last--) {
    for (const rest of latestSubsets(last, size - 1)) {
      result.push([...rest, last]);
    }
  }
  return result;
}

/**
 * Schritt 5: die Auffüller bekommen ihre Gruppe. Möglichst wenige direkt Qualifizierte verlassen ihr Spiel der
 * Vorlage; die frei gewordenen Plätze werden von oben nach unten gefüllt.
 */
function allocate(template: readonly Candidate[], fillers: readonly Candidate[], direct: number): Candidate[] {
  const directSlots = template
    .map((team, slot) => ({ team, slot }))
    .filter((entry) => entry.team.group !== null)
    .sort((a, b) => bySeed(a.team, b.team));
  const fillerSlots = template.map((team, slot) => ({ team, slot })).filter((entry) => entry.team.group === null);

  for (let moving = 0; moving <= directSlots.length; moving++) {
    for (const choice of latestSubsets(directSlots.length, moving)) {
      const movers = choice.map((i) => directSlots[i]);
      const open = new Set([...fillerSlots, ...movers].map((entry) => entry.slot));
      const fixed = template.map((team, slot) => (open.has(slot) ? null : team));
      const origin = new Map(movers.map((entry) => [entry.team, Math.floor(entry.slot / 2)]));
      const filled = firstFit(fixed, [...movers.map((entry) => entry.team), ...fillers], direct,
        (team, slot) => origin.get(team) !== Math.floor(slot / 2));
      if (filled !== null) {
        return filled;
      }
    }
  }
  throw new Error('Keine Besetzung der Auffüller erfüllt die Setzregel');
}

/** Erste K.-o.-Runde; `fillerGroups` nennt die Gruppen der weiterkommenden besten n-ten. */
export function seedFirstRound(
  groupCount: number,
  field: FinalsField,
  fillerGroups: readonly number[],
): { home: GroupPlace; away: GroupPlace }[] {
  const { direct, fillers, fillRank } = seedingShape(groupCount, field);
  const distinct = new Set(fillerGroups);
  if (fillerGroups.length !== fillers || distinct.size !== fillers
    || fillerGroups.some((g) => !Number.isInteger(g) || g < 0 || g >= groupCount)) {
    throw new Error(`Erwartet ${fillers} verschiedene Auffüller-Gruppen, bekommen: ${fillerGroups.join(', ')}`);
  }
  const template = anonymousTemplate(groupCount, field);
  const slots = fillers === 0
    ? template
    : allocate(template, fillerGroups.map((group) => ({ group, rank: fillRank })), direct);
  if (!isBalanced(slots, direct)) {
    throw new Error('Besetzung verletzt die Setzregel');
  }
  const place = (team: Candidate): GroupPlace => {
    if (team.group === null) { throw new Error('Auffüller ohne Gruppe'); }
    return { group: team.group, rank: team.rank };
  };
  return Array.from({ length: field / 2 }, (_, i) => {
    const [first, second] = [slots[2 * i], slots[2 * i + 1]].sort(bySeed);
    return { home: place(first), away: place(second) };
  });
}

/** Schritt 6: Steht auf einer Seite in allen Fällen derselbe Gruppenplatz, ist sie fest, sonst ein Zuteilplatz. */
export function firstRoundTemplate(groupCount: number, field: FinalsField): { home: TemplateSide; away: TemplateSide }[] {
  const { fillers, fillRank } = seedingShape(groupCount, field);
  const rounds = latestSubsets(groupCount, fillers).map((choice) => seedFirstRound(groupCount, field, choice));
  const side = (match: number, key: 'home' | 'away'): TemplateSide => {
    const places = new Map(rounds.map((round) => [`${round[match][key].rank}/${round[match][key].group}`, round[match][key]]));
    const options = [...places.values()].sort(bySeed);
    return options.length === 1 ? { kind: 'fixed', place: options[0] } : { kind: 'allocated', fillRank, options };
  };
  return Array.from({ length: field / 2 }, (_, i) => ({ home: side(i, 'home'), away: side(i, 'away') }));
}
