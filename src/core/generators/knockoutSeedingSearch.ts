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

/** Eine Menge, die Regel 3 gleichmäßig verteilt sehen will („Gruppe B“, „Sieger und Zweite“). */
interface Spread {
  total: number;
  member: (team: Candidate) => boolean;
}

/**
 * Regel 3 gilt für jede Gruppe (auch schon für ihre besten zwei, drei usw.) und für „Sieger“, „Sieger und Zweite“ usw.
 * bis zum letzten direkten Platz. Die ganzen Gruppen stehen vorn (`groupCountOf`).
 */
function spreadsOf(everyone: readonly Candidate[], direct: number): Spread[] {
  const groups = [...new Set(everyone.map((team) => team.group))].filter((group) => group !== null);
  const members: Spread['member'][] = groups.map((group) => (team: Candidate) => team.group === group);
  for (let rank = 1; rank <= direct; rank++) {
    members.push((team) => team.rank <= rank);
    members.push(...groups.map((group) => (team: Candidate) => team.group === group && team.rank <= rank));
  }
  return members.map((member) => ({ member, total: everyone.filter(member).length }));
}

/**
 * In jedem Teil jeder Teilung (Hälften, Viertel, …, Spiel) liegt die Zahl zwischen abgerundetem und aufgerundetem
 * Anteil – das ist „auf beiden Seiten höchstens 1 Unterschied“, Teilung für Teilung. Offene Plätze (`null`) zählen
 * als noch belegbar; reichen sie für alle Gruppen zusammen nicht mehr, ist die Belegung schon gescheitert.
 */
function satisfiesRule(slots: readonly (Candidate | null)[], spreads: readonly Spread[], groupCount: number): boolean {
  for (let size = slots.length / 2; size >= 2; size /= 2) {
    const parts = slots.length / size;
    for (let start = 0; start < slots.length; start += size) {
      const part = slots.slice(start, start + size);
      const open = part.filter((team) => team === null).length;
      let missing = 0;
      for (let i = 0; i < spreads.length; i++) {
        const { total, member } = spreads[i];
        const count = part.filter((team) => team !== null && member(team)).length;
        const gap = Math.floor(total / parts) - count;
        if (count > Math.ceil(total / parts) || gap > open) { return false; }
        // Gruppen überschneiden sich nicht: ihre Lücken brauchen verschiedene Plätze
        if (i < groupCount && gap > 0) { missing += gap; }
      }
      if (missing > open) { return false; }
    }
  }
  return true;
}

const groupCountOf = (teams: readonly Candidate[]): number =>
  new Set(teams.map((team) => team.group).filter((group) => group !== null)).size;

export function isBalanced(slots: readonly Candidate[], direct: number): boolean {
  return satisfiesRule(slots, spreadsOf(slots, direct), groupCountOf(slots));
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
  const groupCount = groupCountOf(everyone);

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
      if (satisfiesRule(slots, spreads, groupCount) && fill(slot + 1)) { return true; }
      slots[slot] = null;
      remaining.splice(index, 0, team);
    }
    return false;
  };

  return satisfiesRule(slots, spreads, groupCount) && fill(0) ? slots.filter((team): team is Candidate => team !== null) : null;
}
