/**
 * @OB-097 „Der Endstand nach der Verlängerung steht überall gleich“ – Ort „das Spielplan-PDF“, in beiden Formen der Finalrunde:
 * Spielplan (Zeilen) und Endstand (Raster). Als Ergebnis steht der Endstand (mit Verlängerung), dazu der Zusatz „nach
 * Verlängerung“ und kein anderer Stand; das Strafstoßschießen steht getrennt darunter (@ET-013).
 */
import { describe, expect, it } from 'vitest';
import { TeamIdSchema } from '../../../core/models/schemas/MatchSlotSchema';
import { printType } from '../../../design-tokens/print';
import type { Match, Tournament } from '../../../types/tournament';
import { FALL_B } from './fixtures/handzettelFaelle';
import { fallMatches, fallTournament } from './fixtures/handzettelTurnier';
import { handzettelPdf } from './handzettelPdf';
import { finalsMatches, hallencupSchedule, hallencupTournament } from './pdfFixture';
import { endstandHallencup, endstandPages } from './endstandSupport';
import { hallencupMitStand, textsIn, zeileVon } from './pdfScoreSupport';
import { joinedTexts, type LayoutText } from './pdfjsLayout';

const REGELN: Partial<Tournament> = {
  finalsConfig: { preset: 'top-4', tiebreakerByRound: { semifinal: 'shootout', final: 'overtime-then-shootout', placement: 'goldenGoal' } },
};
const FINALE = finalsMatches(hallencupSchedule(hallencupTournament(REGELN))).find(m => m.finalType === 'final')!.matchNumber;

interface Fall {
  name: string;
  spiel: Partial<Match>;
  /** Als Ergebnis (große Ziffern). */
  ergebnis: [string, string];
  verlaengerung: boolean;
  strafstoss?: string;
}

const FAELLE: Fall[] = [
  { name: '1:1, nach Verlängerung 2:1', spiel: { scoreA: 1, scoreB: 1, overtimeScoreA: 1, overtimeScoreB: 0, decidedBy: 'overtime' }, ergebnis: ['2', '1'], verlaengerung: true },
  { name: 'Golden Goal nach 1:1', spiel: { scoreA: 1, scoreB: 1, overtimeScoreA: 0, overtimeScoreB: 1, decidedBy: 'goldenGoal' }, ergebnis: ['1', '2'], verlaengerung: true },
  { name: 'Strafstoßschießen nach 1:1', spiel: { scoreA: 1, scoreB: 1, penaltyScoreA: 4, penaltyScoreB: 3, decidedBy: 'penalty' }, ergebnis: ['1', '1'], verlaengerung: false, strafstoss: '4 : 3' },
  { name: 'Strafstoßschießen nach 2:2 in der Verlängerung', spiel: { scoreA: 1, scoreB: 1, overtimeScoreA: 1, overtimeScoreB: 1, penaltyScoreA: 5, penaltyScoreB: 4, decidedBy: 'penalty' }, ergebnis: ['2', '2'], verlaengerung: false, strafstoss: '5 : 4' },
  { name: '0:0 ohne Tore', spiel: { scoreA: 0, scoreB: 0 }, ergebnis: ['0', '0'], verlaengerung: false },
  { name: 'Verlängerung ohne Tore, dann Strafstoßschießen', spiel: { scoreA: 0, scoreB: 0, overtimeScoreA: 0, overtimeScoreB: 0, penaltyScoreA: 3, penaltyScoreB: 2, decidedBy: 'penalty' }, ergebnis: ['0', '0'], verlaengerung: false, strafstoss: '3 : 2' },
  { name: 'Nichtantritt', spiel: { scoreA: 2, scoreB: 0, decidedBy: 'forfeit', forfeitAbsent: 'B' }, ergebnis: ['2', '0'], verlaengerung: false },
];

/** Die großen Ziffern der Ergebniszelle, von links nach rechts. */
const ziffern = (texte: LayoutText[]): string[] =>
  texte.filter(t => /^\d+$/.test(t.str.trim()) && Math.abs(t.size - printType.result) < 0.05).sort((a, b) => a.x - b.x).map(t => t.str.trim());
/** Alle als Text „x : y“ gesetzten weiteren Stände. */
const nebenstaende = (texte: LayoutText[]): string[] => texte.map(t => t.str.trim()).filter(s => /^\d+ : \d+$/.test(s));

function pruefe(texte: LayoutText[], fall: Fall): void {
  expect(ziffern(texte)).toEqual(fall.ergebnis);
  expect(texte.some(t => t.str.trim() === 'nach Verlängerung')).toBe(fall.verlaengerung);
  expect(texte.some(t => t.str.trim() === 'Verlängerung')).toBe(false);
  expect(nebenstaende(texte)).toEqual(fall.strafstoss === undefined ? [] : [fall.strafstoss]);
}

async function spielplanZeile(spiel: Partial<Match>): Promise<LayoutText[]> {
  const pages = await hallencupMitStand({ [FINALE]: { matchStatus: 'finished', ...spiel } }, REGELN);
  const zeile = zeileVon(pages, FINALE);
  return textsIn({ ...zeile, top: zeile.nr.y - 5, bottom: zeile.nr.y + 24 });
}

/** Zeile des Finales (Nr. 16) im Raster des Endstands: vom Rundennamen „Finale“ bis zum Seitenende. */
async function rasterZeile(spiel: Partial<Match>): Promise<LayoutText[]> {
  const pages = await endstandPages(endstandHallencup({}, [], { matchStatus: 'finished', overtimeScoreA: undefined, overtimeScoreB: undefined, decidedBy: undefined, ...spiel }));
  const page = pages.find(p => p.texts.some(t => t.str.trim() === 'Halbfinale'))!;
  const nr = page.texts.find(t => t.str.trim() === '16' && t.x < 24)!;
  return page.texts.filter(t => t.y > nr.y - 6 && t.y < nr.y + 20);
}

describe.each([['Spielplan (Zeilen)', spielplanZeile], ['Endstand (Raster)', rasterZeile]] as const)('@OB-097 Spielplan-PDF, %s', (_form, lesen) => {
  it.each(FAELLE)('@OB-097 $name', async (fall) => {
    pruefe(await lesen(fall.spiel), fall);
  });

  it('@OB-097 ausgefallen: kein Ergebnis, kein Zusatz', async () => {
    const texte = await lesen({ matchStatus: 'skipped', scoreA: 1, scoreB: 1, overtimeScoreA: 1, overtimeScoreB: 0, decidedBy: 'overtime' });
    expect(texte.some(t => t.str.trim() === 'ausgefallen')).toBe(true);
    expect(ziffern(texte)).toEqual([]);
    expect(texte.some(t => t.str.trim() === 'nach Verlängerung')).toBe(false);
  });
});

describe('@OB-097 Spielplan-PDF: Zusatz auch, wenn die Runde heute keine Verlängerung vorsieht', () => {
  it('@OB-097 Halbfinale (Regel: direkt Strafstoßschießen), aber in der Verlängerung entschieden: „nach Verlängerung“ steht da', async () => {
    const hf = finalsMatches(hallencupSchedule(hallencupTournament(REGELN))).find(m => m.finalType === undefined)!.matchNumber;
    const pages = await hallencupMitStand({ [hf]: { matchStatus: 'finished', scoreA: 1, scoreB: 1, overtimeScoreA: 1, overtimeScoreB: 0, decidedBy: 'overtime' } }, REGELN);
    const zeile = zeileVon(pages, hf);
    const texte = textsIn({ ...zeile, top: zeile.nr.y - 5, bottom: zeile.nr.y + 18 });
    pruefe(texte, FAELLE[0]);
  });
});

describe('@OB-097 Spielplan (Zeilen): bei beendeten Spielen zählen nur belegte Stufen', () => {
  const runden = finalsMatches(hallencupSchedule(hallencupTournament(REGELN)));
  const halbfinale = runden.find(m => m.finalType === undefined)!.matchNumber;
  /** Abstand des Strafstoß-Ergebnisses und seiner Beschriftung zur Grundlinie der großen Ziffern. */
  async function abstaende(nr: number, spiel: Partial<Match>, wert: string): Promise<{ wert: number; beschriftung: number }> {
    const pages = await hallencupMitStand({ [nr]: { matchStatus: 'finished', ...spiel } }, REGELN);
    const zeile = zeileVon(pages, nr);
    const texte = textsIn({ ...zeile, top: zeile.nr.y - 5, bottom: zeile.nr.y + 24 });
    const ziffer = texte.find(t => /^\d+$/.test(t.str.trim()) && Math.abs(t.size - printType.result) < 0.05)!;
    const y = (text: string): number => texte.find(t => t.str.trim() === text)!.y - ziffer.y;
    return { wert: y(wert), beschriftung: y('Strafstoßschießen') };
  }

  it('@OB-097 2:2 in der Verlängerung, 5 : 4 im Strafstoßschießen: keine Lücke für die Verlängerung', async () => {
    const finale = await abstaende(FINALE, { scoreA: 1, scoreB: 1, overtimeScoreA: 1, overtimeScoreB: 1, penaltyScoreA: 5, penaltyScoreB: 4, decidedBy: 'penalty' }, '5 : 4');
    const direkt = await abstaende(halbfinale, { scoreA: 1, scoreB: 1, penaltyScoreA: 5, penaltyScoreB: 4, decidedBy: 'penalty' }, '5 : 4');
    expect(finale.wert).toBeCloseTo(direkt.wert, 1);
    expect(finale.beschriftung).toBeCloseTo(direkt.beschriftung, 1);
  });
});

describe.each([['Spielplan (Zeilen)', spielplanZeile], ['Endstand (Raster)', rasterZeile]] as const)('@OB-097 Strafstoß-Zahlen ohne Entscheidung, %s', (_form, lesen) => {
  it('@OB-097 ohne `decidedBy` werden sie nicht gedruckt', async () => {
    const texte = await lesen({ scoreA: 1, scoreB: 1, penaltyScoreA: 5, penaltyScoreB: 4 });
    pruefe(texte, { name: '', spiel: {}, ergebnis: ['1', '1'], verlaengerung: false });
    expect(texte.some(t => t.str.trim() === 'Strafstoßschießen')).toBe(false);
  });
});

describe.each([1, 2])('@OB-097 Spielplan (Zeilen), beendet mit feststehenden Teams (%i Feld/er)', fields => {
  const teams = fallTournament(FALL_B).teams;
  const [heim, gast] = [teams[0], teams[5]];
  const slot = (id: string) => ({ kind: 'team' as const, teamId: TeamIdSchema.parse(id) });

  /** Zeile des Finales (Spiel 28) im Fall b: Teams fest, Schiedsrichter 3, bei mehreren Feldern mit Spalte „Feld“. */
  async function zeile(spiel: Partial<Match>): Promise<LayoutText[]> {
    const matches = fallMatches(FALL_B).map((m): Match =>
      m.matchNumber === 28 ? { ...m, matchStatus: 'finished', slotA: slot(heim.id), slotB: slot(gast.id), field: fields, referee: 3, ...spiel } : m);
    const { pages } = await handzettelPdf(FALL_B, {
      tournament: { matches, numberOfFields: fields, refereeConfig: { mode: 'organizer', numberOfReferees: 3 } },
      options: { includeScores: true },
    });
    const page = pages.find(p => p.texts.some(t => t.str.trim() === '28' && t.x < 24))!;
    const nr = page.texts.find(t => t.str.trim() === '28' && t.x < 24)!;
    return joinedTexts(page.texts.filter(t => t.str.trim() !== '' && t.y > nr.y - 8 && t.y < nr.y + 8));
  }

  /** Heim links vom Ergebnis, Gast rechts davon; Feld vor dem Heimnamen, Schiedsrichter hinter dem Gastnamen. */
  function pruefeSeiten(texte: LayoutText[], mitte: number): void {
    const mit = (name: string): LayoutText[] => texte.filter(t => t.str.trim() === name);
    expect(mit(heim.name)).toHaveLength(1);
    expect(mit(heim.name)[0].x + mit(heim.name)[0].w).toBeLessThan(mitte);
    expect(mit(gast.name)).toHaveLength(1);
    expect(mit(gast.name)[0].x).toBeGreaterThan(mitte);
    const ziffer = texte.filter(t => /^(SR ?)?\d$/.test(t.str.trim()) && Math.abs(t.size - printType.result) > 0.05);
    const feld = ziffer.filter(t => t.x > 24 && t.x < mit(heim.name)[0].x).map(t => t.str.trim());
    const schiri = ziffer.filter(t => t.x > mit(gast.name)[0].x).map(t => t.str.trim().replace(/^SR ?/, ''));
    expect(feld).toEqual(fields > 1 ? [String(fields)] : []);
    expect(schiri).toEqual(['3']);
  }

  it.each(FAELLE)('@OB-097 $name', async (fall) => {
    const texte = await zeile(fall.spiel);
    pruefe(texte, fall);
    const grosse = texte.filter(t => Math.abs(t.size - printType.result) < 0.05);
    pruefeSeiten(texte, (Math.min(...grosse.map(t => t.x)) + Math.max(...grosse.map(t => t.x + t.w))) / 2);
  });

  it('@OB-097 ausgefallen: Teams, Feld und Schiedsrichter bleiben, kein Ergebnis', async () => {
    const texte = await zeile({ matchStatus: 'skipped' });
    const wort = texte.find(t => t.str.trim() === 'ausgefallen')!;
    expect(ziffern(texte)).toEqual([]);
    pruefeSeiten(texte, wort.x + wort.w / 2);
  });
});
