/**
 * Kleine vollständige Suche für @W4-052 (6 Teams auf 2 Feldern), unabhängig vom Generator: alle Spielpläne mit
 * Mindestpause (Abstand ≥ 2) bis zu den Grenzen; Teams werden in der Reihenfolge ihres ersten Auftritts benannt.
 */
export interface Grenzen { fenster: number; abstand: number; unterschied: number; spreizung: number }

type Paar = readonly [number, number];
const TEAMS = 6;
const GEGNER = TEAMS - 1;

/** Gibt es eine Heim/Gast-Verteilung mit Seite höchstens 2× in Folge und je Team höchstens 1 Unterschied? */
function seitenMoeglich(spiele: readonly Paar[]): boolean {
  const heim = new Array<number>(TEAMS).fill(0);
  const gast = new Array<number>(TEAMS).fill(0);
  const folge = new Array<string>(TEAMS).fill('');
  const max = Math.ceil(GEGNER / 2);
  const setze = (i: number): boolean => {
    if (i === spiele.length) { return true; }
    const [a, b] = spiele[i];
    return [[a, b], [b, a]].some(([h, g]) => {
      if (heim[h] >= max || gast[g] >= max || folge[h].endsWith('HH') || folge[g].endsWith('GG')) { return false; }
      const vorher = [folge[h], folge[g]];
      heim[h]++; gast[g]++; folge[h] += 'H'; folge[g] += 'G';
      const gut = setze(i + 1);
      heim[h]--; gast[g]--; [folge[h], folge[g]] = vorher;
      return gut;
    });
  };
  return setze(0);
}

/** Sucht einen Plan innerhalb der Grenzen, der in mindestens einem Wert echt darunter liegt; null = keiner. */
export function sucheBesserenPlan(grenzen: Grenzen): Grenzen | null {
  const paare: Paar[] = [];
  for (let a = 0; a < TEAMS; a++) { for (let b = a + 1; b < TEAMS; b++) { paare.push([a, b]); } }
  const offen = new Array<boolean>(paare.length).fill(true);
  const erstes = new Array<number>(TEAMS).fill(-1);
  const letztes = new Array<number>(TEAMS).fill(-1);
  const zahl = new Array<number>(TEAMS).fill(0);
  const folge: Paar[] = [];
  let treffer: Grenzen | null = null;

  const unterschied = (): number => Math.max(...zahl) - Math.min(...zahl);

  /** Kleinster größter Unterschied über die Reihenfolgen der Spiele eines Fensters. */
  function imFenster(spiele: readonly Paar[]): { wert: number; reihe: Paar[] } {
    let best = { wert: Number.POSITIVE_INFINITY, reihe: [...spiele] };
    const reihen = spiele.length === 2 ? [[spiele[0], spiele[1]], [spiele[1], spiele[0]]] : [[...spiele]];
    for (const reihe of reihen) {
      let wert = 0;
      for (const [a, b] of reihe) { zahl[a]++; zahl[b]++; wert = Math.max(wert, unterschied()); }
      for (const [a, b] of reihe) { zahl[a]--; zahl[b]--; }
      if (wert < best.wert) { best = { wert, reihe }; }
    }
    return best;
  }

  function aussichtslos(s: number): boolean {
    for (let t = 0; t < TEAMS; t++) {
      const rest = GEGNER - zahl[t];
      if (rest === 0) { continue; }
      if (zahl[t] === 0) { if (s + 2 * (rest - 1) > grenzen.fenster - 1) { return true; } continue; }
      if (letztes[t] + grenzen.abstand < s || Math.max(s, letztes[t] + 2) + 2 * (rest - 1) > grenzen.fenster - 1) { return true; }
    }
    return offen.filter(Boolean).length > 2 * (grenzen.fenster - s);
  }

  function pruefe(s: number, groessterUnterschied: number, groessterAbstand: number): void {
    const mittel = erstes.map((start, t) => (letztes[t] - start) / (GEGNER - 1));
    const wert = { fenster: s, abstand: groessterAbstand, unterschied: groessterUnterschied, spreizung: Math.max(...mittel) - Math.min(...mittel) };
    if (wert.spreizung > grenzen.spreizung + 1e-9) { return; }
    const echt = wert.fenster < grenzen.fenster || wert.abstand < grenzen.abstand
      || wert.unterschied < grenzen.unterschied || wert.spreizung < grenzen.spreizung - 1e-9;
    if (echt && seitenMoeglich(folge)) { treffer = wert; }
  }

  function fenster(s: number, maxU: number, maxA: number): void {
    if (treffer) { return; }
    if (!offen.includes(true)) { pruefe(s, maxU, maxA); return; }
    if (s >= grenzen.fenster || aussichtslos(s)) { return; }
    const frei = paare.map((_, i) => i).filter((i) => offen[i]
      && paare[i].every((t) => zahl[t] === 0 || s - letztes[t] >= 2));
    for (let x = 0; x < frei.length; x++) {
      for (let y = x + 1; y < frei.length; y++) {
        const [a, b] = paare[frei[x]];
        if (!paare[frei[y]].includes(a) && !paare[frei[y]].includes(b)) { setze(s, [frei[x], frei[y]], maxU, maxA); }
      }
      setze(s, [frei[x]], maxU, maxA);
    }
    if (s > 0) { fenster(s + 1, maxU, maxA); }
  }

  function setze(s: number, wahl: number[], maxU: number, maxA: number): void {
    const spiele = wahl.map((i) => paare[i]);
    const teams = spiele.flat();
    const neu = teams.filter((t) => zahl[t] === 0).sort((a, b) => a - b);
    const bekannt = zahl.filter((n) => n > 0).length;
    if (neu.some((t, i) => t !== bekannt + i)) { return; }
    const { wert, reihe } = imFenster(spiele);
    if (wert > grenzen.unterschied) { return; }
    const merker = teams.map((t) => [t, erstes[t], letztes[t]] as const);
    let abstand = maxA;
    for (const t of teams) {
      if (zahl[t] === 0) { erstes[t] = s; } else { abstand = Math.max(abstand, s - letztes[t]); }
      zahl[t]++; letztes[t] = s;
    }
    if (abstand <= grenzen.abstand) {
      wahl.forEach((i) => { offen[i] = false; });
      folge.push(...reihe);
      fenster(s + 1, Math.max(maxU, wert), abstand);
      folge.length -= reihe.length;
      wahl.forEach((i) => { offen[i] = true; });
    }
    for (const [t, start, ende] of merker) { zahl[t]--; erstes[t] = start; letztes[t] = ende; }
  }

  fenster(0, 0, 0);
  return treffer;
}
