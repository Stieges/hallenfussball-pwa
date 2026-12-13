/**
 * Gemeinsamer Rahmen der Quellen: eine reine Funktion je messbarer Zeile, Daten werden eingereicht.
 * Eine Zeile erscheint erst, wenn es die Sache gibt (Zählbeginn `keine` → keine Zeile).
 */
import { zaehlbeginn, type Zaehlbeginn } from '../lage';
import type {
  ChecklistenEingabe,
  ChecklistenZeile,
  Lage,
  Messung,
  ZeilenMessung,
  ZeilenArt,
  ZeilenStand,
  ZielRef,
} from '../zeile';

export interface QuellenKontext {
  eingabe: ChecklistenEingabe;
  lage: Lage;
}

export type ZeilenQuelle = (kontext: QuellenKontext) => ChecklistenZeile[];

export function beginnFuer(kontext: QuellenKontext, art: ZeilenArt): Zaehlbeginn {
  return zaehlbeginn(art, kontext.lage, kontext.eingabe.turnier.gast);
}

export interface ZeilenBau {
  schluessel: string;
  art: ZeilenArt;
  /** Stand, wenn die Zeile zählt; vor dem Zählbeginn („hinweis“) wird aus Offenem ein Hinweis. */
  stand: ZeilenStand;
  beginn: Zaehlbeginn;
  ziel: ZielRef;
  parameter?: Readonly<Record<string, string | number>>;
  messung?: ZeilenMessung;
  sichtbarFuer?: ChecklistenZeile['sichtbarFuer'];
}

export function baueZeile(bau: ZeilenBau): ChecklistenZeile {
  const stand = bau.beginn === 'hinweis' && bau.stand === 'offen' ? 'hinweis' : bau.stand;
  return {
    schluessel: bau.schluessel,
    art: bau.art,
    herkunft: 'V1',
    stand,
    sichtbarFuer: bau.sichtbarFuer ?? 'berechtigte',
    ziel: bau.ziel,
    parameter: bau.parameter ?? {},
    ...(bau.messung ? { messung: bau.messung } : {}),
    // Eine messbare Zeile lässt sich nie von Hand abhaken (@VS-024); Haken kommen mit dem Testton (PR-5).
    abhakbar: false,
  };
}

/** Warum eine Zeile nicht prüfbar ist: ohne Netz oder ohne Messwert (die Oberfläche unterscheidet beides). */
export function nichtPruefbarZeile(kontext: QuellenKontext, bau: Omit<ZeilenBau, 'stand'>, letzte?: ZeilenMessung): ChecklistenZeile {
  return baueZeile({
    ...bau,
    stand: 'nichtPruefbar',
    parameter: { ...bau.parameter, grund: kontext.eingabe.netz === 'keins' ? 'keinNetz' : 'keineMessung' },
    ...(letzte ? { messung: letzte } : {}),
  });
}

/** Messung, die Netz braucht: ohne Netz oder ohne Messwert ist sie nicht prüfbar (@VS-025), nie erledigt. */
export function fernmessung<T>(kontext: QuellenKontext, messung: Messung<T> | undefined): Messung<T> | null {
  return kontext.eingabe.netz === 'keins' || !messung ? null : messung;
}
