import { baueZeile, beginnFuer, type ZeilenQuelle } from './kontext';
import type { PunktId } from '../zeile';

export type Pflichtangabe = 'name' | 'datum' | 'startzeit' | 'zahlDerTeams' | 'teams' | 'spielplan';

/** „Pflichtangabe fehlt“: Name, Datum, Startzeit, Zahl der Teams, Teams, Spielplan (@VS-005, Regel „Stand ohne Zeile“). */
export const pflichtangaben: ZeilenQuelle = (kontext) => {
  const beginn = beginnFuer(kontext, 'pflichtangabe');
  if (beginn === 'keine') {return [];}
  const t = kontext.eingabe.turnier;
  const fehlend: Array<{ angabe: Pflichtangabe; punkt: PunktId }> = [];
  if (t.name.trim() === '') {fehlend.push({ angabe: 'name', punkt: 'grunddaten' });}
  if (t.datum === null) {fehlend.push({ angabe: 'datum', punkt: 'grunddaten' });}
  if (t.startzeit === null) {fehlend.push({ angabe: 'startzeit', punkt: 'grunddaten' });}
  if (t.anzahlTeams === null || t.anzahlTeams <= 0) {fehlend.push({ angabe: 'zahlDerTeams', punkt: 'grunddaten' });}
  if (t.teams.length === 0) {fehlend.push({ angabe: 'teams', punkt: 'teams' });}
  if (!t.spielplanErzeugt) {fehlend.push({ angabe: 'spielplan', punkt: 'spielplan' });}
  return fehlend.map(({ angabe, punkt }) =>
    baueZeile({
      schluessel: `pflichtangabe:${angabe}`,
      art: 'pflichtangabe',
      stand: 'offen',
      beginn,
      ziel: { punkt },
      parameter: { angabe },
    }),
  );
};
