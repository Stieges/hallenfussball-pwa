import { baueZeile, beginnFuer, fernmessung, type ZeilenQuelle } from './kontext';

/**
 * „Nicht online geteilt“ (@VS-022). Mit Konto ab dem Fertigstellen offen, ohne Netz „nicht prüfbar“ (@VS-025);
 * im Gast-Turnier nur der Hinweis „Nur auf diesem Gerät“, nie ein Mangel (@VS-030).
 */
export const onlineGeteilt: ZeilenQuelle = (kontext) => {
  const beginn = beginnFuer(kontext, 'onlineGeteilt');
  if (beginn === 'keine') {return [];}
  const grund = { schluessel: 'onlineGeteilt', art: 'onlineGeteilt', beginn, ziel: { punkt: 'sichtbarkeit' } } as const;
  if (kontext.eingabe.turnier.gast) {return [baueZeile({ ...grund, stand: 'hinweis' })];}
  const messung = fernmessung(kontext, kontext.eingabe.messwerte.onlineGeteilt);
  if (!messung) {return [baueZeile({ ...grund, stand: 'nichtPruefbar' })];}
  return [
    baueZeile({
      ...grund,
      stand: messung.wert ? 'erledigt' : 'offen',
      messung: { wert: messung.wert ? 'ja' : 'nein', zeitpunkt: messung.gemessenUm },
    }),
  ];
};
