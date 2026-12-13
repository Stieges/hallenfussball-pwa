import { baueZeile, beginnFuer, type ZeilenQuelle } from './kontext';

/** „n unversendete Änderungen“, nur dieses Gerät, zählt nie in der Zahl für alle (@VS-036). Je Turnier gefiltert (N2). */
export const unversendet: ZeilenQuelle = (kontext) => {
  const messung = kontext.eingabe.messwerte.unversendeteAenderungen;
  if (beginnFuer(kontext, 'unversendet') === 'keine' || !messung || messung.wert <= 0) {return [];}
  return [
    baueZeile({
      schluessel: 'unversendet',
      art: 'unversendet',
      stand: 'offen',
      beginn: 'zaehlt',
      ziel: { punkt: 'geraet' },
      parameter: { anzahl: messung.wert },
      messung: { wert: messung.wert, gemessenUm: messung.gemessenUm },
      sichtbarFuer: 'diesesGeraet',
    }),
  ];
};
