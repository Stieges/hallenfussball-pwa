import { baueZeile, beginnFuer, type ZeilenQuelle } from './kontext';

/** Platzhalter wie „Team 3“ oder ein leerer Name. */
const PLATZHALTER = /^\s*team\s*\d+\s*$/i;

/**
 * „n Teamnamen fehlen“: eine offene Zeile für alle, Sprung zum ersten Team ohne Namen (@VS-022).
 * Stehen alle Namen, eine erledigte Zeile.
 */
export const teamnamen: ZeilenQuelle = (kontext) => {
  const beginn = beginnFuer(kontext, 'teamname');
  const { teams } = kontext.eingabe.turnier;
  if (beginn === 'keine' || teams.length === 0) {
    return [];
  }
  const zeitpunkt = kontext.eingabe.jetzt;
  const ohneName = teams.filter((team) => team.name.trim() === '' || PLATZHALTER.test(team.name));
  const erstes = ohneName[0];
  if (!erstes) {
    return [baueZeile({ schluessel: 'teamname', art: 'teamname', stand: 'erledigt', beginn, ziel: { punkt: 'teams' }, messung: { wert: undefined, gemessenUm: zeitpunkt } })];
  }
  return [
    baueZeile({
      schluessel: 'teamname',
      art: 'teamname',
      stand: 'offen',
      beginn,
      ziel: { punkt: 'teams', detail: erstes.id },
      parameter: { anzahl: ohneName.length },
      messung: { wert: ohneName.length, gemessenUm: zeitpunkt },
    }),
  ];
};
