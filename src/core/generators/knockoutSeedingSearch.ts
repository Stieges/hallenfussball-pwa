/**
 * Suche zur Setzregel (`knockoutSeeding.ts`): Regel 3 („an jeder Teilung gleichmäßig“) und das Füllen der Plätze von
 * oben nach unten (Schritte 4 und 5). Ein Platz (`slot`) ist eine Spielseite: Spiel i hat die Plätze 2i und 2i+1.
 */
export interface Candidate {
  /** `null` = namenloser Auffüller (Schritt 4): zählt für keine Gruppe. */
  group: number | null;
  rank: number;
}

/** Reihung aus Schritt 2: Gruppenplatz, dann Gruppenbuchstabe. */
export function bySeed(a: Candidate, b: Candidate): number {
  return a.rank - b.rank || (a.group ?? 0) - (b.group ?? 0);
}

/** Seite 2: das am schlechtesten platzierte Team, bei gleichem Platz der frühere Buchstabe. */
function worstFirst(a: Candidate, b: Candidate): number {
  return b.rank - a.rank || (a.group ?? 0) - (b.group ?? 0);
}

/** Die Mengen, die Regel 3 gleichmäßig verteilt sehen will („Gruppe B“, „Sieger und Zweite“), vorab ausgezählt. */
interface Spreads {
  /** Größe jeder Menge; die ganzen Gruppen stehen vorn (`groupCount`). */
  totals: number[];
  groupCount: number;
  /** In welchen Mengen ein Team zählt. */
  of: ReadonlyMap<Candidate, readonly number[]>;
}

/**
 * Regel 3 gilt für jede Gruppe (auch schon für ihre besten zwei, drei usw.) und für „Sieger“, „Sieger und Zweite“ usw.
 * bis zum letzten direkten Platz.
 */
function spreadsOf(everyone: readonly Candidate[], direct: number): Spreads {
  const groups = [...new Set(everyone.map((team) => team.group))].filter((group) => group !== null);
  const members: Array<(team: Candidate) => boolean> = groups.map((group) => (team) => team.group === group);
  for (let rank = 1; rank <= direct; rank++) {
    members.push((team) => team.rank <= rank);
    members.push(...groups.map((group) => (team: Candidate) => team.group === group && team.rank <= rank));
  }
  return {
    totals: members.map((member) => everyone.filter(member).length),
    groupCount: groups.length,
    of: new Map(everyone.map((team) => [team, members.flatMap((member, i) => (member(team) ? [i] : []))])),
  };
}

/**
 * In jedem Teil jeder Teilung (Hälften, Viertel, …, Spiel) liegt die Zahl zwischen abgerundetem und aufgerundetem
 * Anteil – das ist „auf beiden Seiten höchstens 1 Unterschied“, Teilung für Teilung. Offene Plätze (`null`) zählen
 * als noch belegbar; reichen sie für alle Gruppen zusammen nicht mehr, ist die Belegung schon gescheitert.
 * `placed`: Nur dieser Platz ist seit der letzten Prüfung dazugekommen – nur die Teile mit ihm können sich geändert haben.
 */
function satisfiesRule(
  slots: readonly (Candidate | null)[],
  { totals, groupCount, of }: Spreads,
  placed?: number,
): boolean {
  const counts = new Array<number>(totals.length);
  for (let size = slots.length / 2; size >= 2; size /= 2) {
    const parts = slots.length / size;
    const first = placed === undefined ? 0 : placed - (placed % size);
    const end = placed === undefined ? slots.length : first + size;
    for (let start = first; start < end; start += size) {
      counts.fill(0);
      let open = 0;
      for (let slot = start; slot < start + size; slot++) {
        const team = slots[slot];
        if (team === null) {
          open++;
          continue;
        }
        for (const i of of.get(team) ?? []) { counts[i]++; }
      }
      let missing = 0;
      for (let i = 0; i < totals.length; i++) {
        const gap = Math.floor(totals[i] / parts) - counts[i];
        if (counts[i] > Math.ceil(totals[i] / parts) || gap > open) { return false; }
        // Gruppen überschneiden sich nicht: ihre Lücken brauchen verschiedene Plätze
        if (i < groupCount && gap > 0) { missing += gap; }
      }
      if (missing > open) { return false; }
    }
  }
  return true;
}

export function isBalanced(slots: readonly Candidate[], direct: number): boolean {
  return satisfiesRule(slots, spreadsOf(slots, direct));
}

/**
 * Füllt die offenen Plätze von oben nach unten mit `free`: Seite 1 mit dem frühesten, Seite 2 mit dem schlechtesten
 * Team, jeweils mit dem ersten, mit dem Regel 3 noch erfüllbar bleibt (Tiefensuche, erste vollständige Lösung).
 */
export function firstFit(
  fixed: readonly (Candidate | null)[],
  free: readonly Candidate[],
  direct: number,
  allowed: (team: Candidate, slot: number) => boolean = () => true,
): Candidate[] | null {
  const slots = [...fixed];
  const everyone = [...fixed.filter((team): team is Candidate => team !== null), ...free];
  const remaining = [...free];
  const spreads = spreadsOf(everyone, direct);

  const fill = (from: number): boolean => {
    const slot = slots.indexOf(null, from);
    if (slot < 0) { return true; }
    const tried = new Set<string>();
    for (const team of [...remaining].sort(slot % 2 === 0 ? bySeed : worstFirst)) {
      const key = `${team.rank}/${team.group}`;
      if (tried.has(key) || !allowed(team, slot)) { continue; }
      tried.add(key);
      const index = remaining.indexOf(team);
      remaining.splice(index, 1);
      slots[slot] = team;
      if (satisfiesRule(slots, spreads, slot) && fill(slot + 1)) { return true; }
      slots[slot] = null;
      remaining.splice(index, 0, team);
    }
    return false;
  };

  return satisfiesRule(slots, spreads) && fill(0) ? slots.filter((team): team is Candidate => team !== null) : null;
}
