import { baueZeile, beginnFuer, type ZeilenQuelle } from './kontext';

/** Platzhalter wie „Team 3“ oder ein leerer Name. */
const PLATZHALTER = /^\s*team\s*\d+\s*$/i;

/** „Teamname fehlt“, eine Zeile je Team mit Platzhalter-Namen; stehen alle Namen, eine erledigte Zeile (@VS-022). */
export const teamnamen: ZeilenQuelle = (kontext) => {
  const beginn = beginnFuer(kontext, 'teamname');
  const { teams } = kontext.eingabe.turnier;
  if (beginn === 'keine' || teams.length === 0) {return [];}
  const messung = { zeitpunkt: kontext.eingabe.jetzt };
  const ohneName = teams.filter((team) => team.name.trim() === '' || PLATZHALTER.test(team.name));
  if (ohneName.length === 0) {
    return [baueZeile({ schluessel: 'teamname', art: 'teamname', stand: 'erledigt', beginn, ziel: { punkt: 'teams' }, messung })];
  }
  return ohneName.map((team) =>
    baueZeile({
      schluessel: `teamname:${team.id}`,
      art: 'teamname',
      stand: 'offen',
      beginn,
      ziel: { punkt: 'teams', detail: team.id },
      parameter: { team: team.name },
      messung: { ...messung, wert: team.name },
    }),
  );
};
