import { baueZeile, beginnFuer, fernmessung, nichtPruefbarZeile, type ZeilenQuelle } from './kontext';

/**
 * „Nicht online geteilt“ (@VS-022). Mit Konto ab dem Fertigstellen offen, ohne Netz „nicht prüfbar“ (@VS-025);
 * im Gast-Turnier nur der Hinweis „Nur auf diesem Gerät“, nie ein Mangel (@VS-030).
 */
export const onlineGeteilt: ZeilenQuelle = (kontext) => {
  const beginn = beginnFuer(kontext, 'onlineGeteilt');
  if (beginn === 'keine') {return [];}
  const grund = { schluessel: 'onlineGeteilt', art: 'onlineGeteilt', beginn, ziel: { punkt: 'sichtbarkeit' } } as const;
  if (kontext.eingabe.turnier.gast) {return [baueZeile({ ...grund, stand: 'hinweis', parameter: { gast: 1 } })];}
  const letzte = kontext.eingabe.messwerte.onlineGeteilt;
  const messung = fernmessung(kontext, letzte);
  if (!messung) {
    const alt = letzte ? { wert: letzte.wert ? 'ja' : 'nein', gemessenUm: letzte.gemessenUm } : undefined;
    return [nichtPruefbarZeile(kontext, grund, alt)];
  }
  return [
    baueZeile({
      ...grund,
      stand: messung.wert ? 'erledigt' : 'offen',
      messung: { wert: messung.wert ? 'ja' : 'nein', gemessenUm: messung.gemessenUm },
    }),
  ];
};
