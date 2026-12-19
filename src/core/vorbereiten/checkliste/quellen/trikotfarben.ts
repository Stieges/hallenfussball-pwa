import { baueZeile, beginnFuer, type ZeilenQuelle } from './kontext';

/** „n Spiele mit gleicher oder unbekannter Trikotfarbe“ (@VS-022; die Variante „Leibchen: Nein“ gehört zu V6). */
export const trikotfarben: ZeilenQuelle = (kontext) => {
  const beginn = beginnFuer(kontext, 'trikotfarben');
  const { spieleGesamt, spieleMitProblem } = kontext.eingabe.turnier.trikotfarben;
  if (beginn === 'keine' || spieleGesamt === 0) {return [];}
  return [
    baueZeile({
      schluessel: 'trikotfarben',
      art: 'trikotfarben',
      stand: spieleMitProblem > 0 ? 'offen' : 'erledigt',
      beginn,
      ziel: { punkt: 'teams' },
      parameter: { spiele: spieleMitProblem, von: spieleGesamt },
      messung: { wert: spieleMitProblem, gemessenUm: kontext.eingabe.jetzt },
    }),
  ];
};
