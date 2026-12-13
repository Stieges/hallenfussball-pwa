/**
 * Anzeige einer Zeile (rein, ohne React): macht aus der Zeile des Rechenkerns Titel, Zusatz, Ziel und Stand-Wort in einer Sprache.
 * Der Kern liefert nur Art, Stand und Parameter (keine Texte); die Wörter stehen in `vorbereiten.json`.
 */
import type { TFunction } from 'i18next';
import type { ChecklistenZeile } from '../../../core/vorbereiten/checkliste/zeile';
import type { StandZeichenArt } from '../../../components/ui/molecules/StandZeichen';

export interface ZeilenAnzeige {
  stand: StandZeichenArt;
  standWort: string;
  titel: string;
  text?: string;
  ziel: string;
}

type T = TFunction<'vorbereiten'>;
type Zeit = (d: Date) => string;

const zahl = (z: ChecklistenZeile, key: string): number => {
  const wert = z.parameter[key];
  return typeof wert === 'number' ? wert : 0;
};

/** Wort der fehlenden Pflichtangabe (Parameter `angabe` aus dem Kern, Union `Pflichtangabe`). */
function angabeWort(angabe: string | number | undefined, t: T): string {
  switch (angabe) {
    case 'name': return t('pflichtangabe.angabe.name');
    case 'datum': return t('pflichtangabe.angabe.datum');
    case 'startzeit': return t('pflichtangabe.angabe.startzeit');
    case 'zahlDerTeams': return t('pflichtangabe.angabe.zahlDerTeams');
    case 'teams': return t('pflichtangabe.angabe.teams');
    default: return t('pflichtangabe.angabe.spielplan');
  }
}

/** Titel und fester Zusatz je Art und Stand; der Messzusatz kommt danach. */
function titelUndText(z: ChecklistenZeile, t: T): { titel: string; text?: string } {
  const erledigt = z.stand === 'erledigt';
  switch (z.art) {
    case 'pflichtangabe':
      return { titel: t('pflichtangabe.titel', { angabe: angabeWort(z.parameter.angabe, t) }) };
    case 'teamname':
      return erledigt
        ? { titel: t('zeile.teamname.erledigt') }
        : { titel: t('zeile.teamname.offen', { count: zahl(z, 'anzahl') }), text: t('zeile.teamname.offenText') };
    case 'trikotfarben':
      return erledigt
        ? { titel: t('zeile.trikotfarben.erledigt') }
        : { titel: t('zeile.trikotfarben.offen', { spiele: zahl(z, 'spiele'), von: zahl(z, 'von') }) };
    case 'onlineGeteilt':
      if (z.parameter.gast !== undefined) {
        return { titel: t('zeile.onlineGeteilt.gast'), text: t('zeile.onlineGeteilt.gastText') };
      }
      if (erledigt) { return { titel: t('zeile.onlineGeteilt.erledigt') }; }
      return z.stand === 'nichtPruefbar'
        ? { titel: t('zeile.onlineGeteilt.nichtPruefbar') }
        : { titel: t('zeile.onlineGeteilt.offen'), text: t('zeile.onlineGeteilt.offenText') };
    case 'feldOhneHelfer':
      if (erledigt) { return { titel: t('zeile.feldOhneHelfer.erledigt') }; }
      if (z.stand === 'nichtPruefbar') {
        return { titel: z.parameter.feld === undefined ? t('zeile.feldOhneHelfer.jeFeld') : t('zeile.feldOhneHelfer.nichtPruefbar', { feld: z.parameter.feld }) };
      }
      return { titel: t('zeile.feldOhneHelfer.offen', { feld: z.parameter.feld ?? '' }) };
    case 'anfrageWartet':
      if (erledigt) { return { titel: t('zeile.anfrageWartet.erledigt') }; }
      return z.stand === 'nichtPruefbar'
        ? { titel: t('zeile.anfrageWartet.nichtPruefbar') }
        : { titel: t('zeile.anfrageWartet.offen', { count: zahl(z, 'anzahl') }) };
    case 'unversendet':
      return { titel: t('zeile.unversendet.offen', { count: zahl(z, 'anzahl') }), text: t('zeile.unversendet.offenText') };
    default:
      return { titel: z.art };
  }
}

/** Zusatz zur Messung: nicht prüfbar nennt Grund und letzten Wert (@VS-024, @VS-025), sonst steht „Gemessen um …“. */
function messZusatz(z: ChecklistenZeile, t: T, zeit: Zeit): string | undefined {
  if (z.stand === 'nichtPruefbar') {
    const grund = z.parameter.grund === 'keinNetz' ? t('messung.keinNetz') : t('messung.keineMessung');
    return z.messung ? `${grund} ${t('messung.zuletzt', { zeit: zeit(z.messung.gemessenUm) })}` : grund;
  }
  return z.messung && z.art !== 'unversendet' ? t('messung.gemessen', { zeit: zeit(z.messung.gemessenUm) }) : undefined;
}

export function zeilenAnzeige(z: ChecklistenZeile, t: T, zeit: Zeit): ZeilenAnzeige {
  const { titel, text } = titelUndText(z, t);
  const zusatz = z.stand === 'nichtPruefbar' ? messZusatz(z, t, zeit) : (text ?? messZusatz(z, t, zeit));
  return {
    stand: z.stand,
    standWort: t(`stand.${z.stand}`),
    titel,
    ...(zusatz === undefined ? {} : { text: zusatz }),
    ziel: t(`ziel.${z.ziel.punkt}`),
  };
}
