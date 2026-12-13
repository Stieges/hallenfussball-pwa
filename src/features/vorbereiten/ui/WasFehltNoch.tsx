/**
 * WasFehltNoch – die Seite „Was fehlt noch“ (@VS-028, @VS-030, @VS-031, @VS-036, @VS-025): die Zeilen der Checkliste, die Zahl offener Zeilen,
 * je Zeile ein Sprung zur Lösung (ganze Zeile antippen) und getrennt darunter „Nur dieses Gerät“. Texte kommen aus `vorbereiten.json`,
 * die Rechnung aus dem Kern (`berechneCheckliste`); diese Datei setzt nur Bausteine zusammen.
 */
import { useState, type ReactElement } from 'react';
import { useHref, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { ChecklistenSeite } from '../../../components/layout/ChecklistenSeite';
import { ChecklistenBlock, ChecklistenStapel } from '../../../components/ui/molecules/ChecklistenBlock';
import { ChecklistenListe } from '../../../components/ui/molecules/ChecklistenListe';
import { ChecklistenZeile as ZeileBaustein } from '../../../components/ui/molecules/ChecklistenZeile';
import { AufklappBlock } from '../../../components/ui/molecules/AufklappBlock';
import { InlineNotice } from '../../../components/ui/molecules/InlineNotice';
import { Zustand } from '../../../components/ui/molecules/Zustand';
import { ZahlKarte } from '../../../components/ui/molecules/ZahlKarte';
import { Icons } from '../../../components/ui/Icons';
import { iconSizeValues } from '../../../design-tokens';
import { TOURNAMENT_TIME_ZONE, toTournamentLocal } from '../../../core/view/time';
import { zaehltMit } from '../../../core/vorbereiten/checkliste/zaehlung';
import type { ChecklistenZeile, Lage, Rolle } from '../../../core/vorbereiten/checkliste/zeile';
import type { Tournament } from '../../../types/tournament';
import { zeilenAnzeige } from '../model/zeilenAnzeige';
import { sprungPfad } from '../model/sprungZiel';
import { useChecklistenAnsicht } from '../hooks/useChecklistenAnsicht';

export interface WasFehltNochProps {
  tournament: Tournament;
  rolle: Rolle;
  /** Lädt das Turnier frisch vom Server („Jetzt prüfen“). */
  neuLaden?: () => Promise<void>;
}

/** Offene und nicht prüfbare Zeilen zuerst, dann Warnungen, am Ende die Hinweise (zählen nicht). */
const RANG: Record<ChecklistenZeile['stand'], number> = { offen: 0, nichtPruefbar: 1, warnung: 2, hinweis: 3, erledigt: 4 };

export function WasFehltNoch({ tournament, rolle, neuLaden }: WasFehltNochProps): ReactElement {
  const { t } = useTranslation('vorbereiten');
  const navigate = useNavigate();
  const ansicht = useChecklistenAnsicht(tournament, rolle, neuLaden);
  const { zeilen, zahl, lage } = ansicht.checkliste;
  const [erledigtOffen, setErledigtOffen] = useState(false);

  const zeit = (d: Date): string => toTournamentLocal(d, TOURNAMENT_TIME_ZONE).time;
  const fuerAlle = zeilen.filter((z) => z.sichtbarFuer === 'berechtigte');
  const nurGeraet = zeilen.filter((z) => z.sichtbarFuer === 'diesesGeraet');
  const erledigt = fuerAlle.filter((z) => z.stand === 'erledigt');
  const vorn = fuerAlle.filter((z) => z.stand !== 'erledigt').sort((a, b) => RANG[a.stand] - RANG[b.stand]);
  // Der Grund steht im Text: „kein Netz“ nur, wenn es wirklich am Netz liegt; sonst „noch nicht gemessen“ (z. B. die Helfer-Liste kam nicht an)
  const nichtMessbar = fuerAlle.filter((z) => zaehltMit(z) && z.stand === 'nichtPruefbar');
  const nichtPruefbar = nichtMessbar.filter((z) => z.parameter.grund === 'keinNetz').length;
  const nichtGemessen = nichtMessbar.length - nichtPruefbar;
  const nichtsOffen = ansicht.geprueft && zahl.offen === 0;

  const zahlText = (): string => {
    if (!ansicht.geprueft) { return t('summe.wirdGeprueft'); }
    if (zahl.offen === 0) { return t('summe.nichtsOffen'); }
    const teile = [
      ...(zahl.davonWarnung > 0 ? [t('summe.warnung', { count: zahl.davonWarnung })] : []),
      ...(nichtPruefbar > 0 ? [t('summe.nichtPruefbar', { count: nichtPruefbar })] : []),
      ...(nichtGemessen > 0 ? [t('summe.nichtGemessen', { count: nichtGemessen })] : []),
    ];
    const davon = teile.length === 0 ? '' : `, ${t('summe.davon', { teile: teile.join(` ${t('summe.und')} `) })}`;
    return `${t('summe.offen', { count: zahl.offen })}${davon}`;
  };

  const zeileFuer = (z: ChecklistenZeile, schmal = false): { id: string; inhalt: ReactElement } => ({
    id: z.schluessel,
    inhalt: <ZeileMitLink zeile={z} turnierId={tournament.id} zeit={zeit} schmal={schmal} />,
  });

  return (
    <ChecklistenSeite
      titel={t('seite.titel')}
      unter={t('seite.unter', { turnier: tournament.title, lage: lageText(lage, ansicht.gast, t) })}
      zurueck={{ label: t('seite.zurueck'), name: t('seite.zurueckName'), onZurueck: () => { void navigate(`/tournament/${tournament.id}/admin`); } }}
      hinweis={ansicht.netz === 'keins' ? (
        <InlineNotice tone="warn" icon={<Icons.WifiOff size={iconSizeValues.sm} />} data-testid="was-fehlt-noch-kein-netz">
          <strong>{t('keinNetz.titel')}</strong> {t('keinNetz.text')}
        </InlineNotice>
      ) : undefined}
      summe={(
        <ZahlKarte
          titel={t('summe.titel')} zahl={zahlText()}
          {...(ansicht.geprueft ? { zusatz: t('summe.zuletzt', { zeit: zeit(ansicht.gepruefteZeit) }) } : {})}
          taste={{ label: ansicht.pruefenLaeuft ? t('summe.pruefenLaeuft') : t('summe.jetztPruefen'), onKlick: () => { void ansicht.pruefen(); }, laeuft: ansicht.pruefenLaeuft }}
        />
      )}
      liste={(
        <ChecklistenStapel>
          {nichtsOffen ? <Zustand variante="leer" testId="was-fehlt-noch-leer" titel={t('block.nichtsFehltTitel')} text={t('block.nichtsFehltText')} /> : null}
          {vorn.length === 0 ? null : <ChecklistenListe testId="was-fehlt-noch-liste" eintraege={vorn.map((z) => zeileFuer(z))} />}
          {erledigt.length === 0 ? null : (
            <AufklappBlock
              testId="was-fehlt-noch-erledigt" titel={t('block.erledigt', { count: erledigt.length })}
              offen={erledigtOffen || nichtsOffen} onUmklappen={() => { setErledigtOffen((o) => !o); }} inhaltId="was-fehlt-noch-erledigt-liste"
            >
              <ChecklistenListe id="was-fehlt-noch-erledigt-liste" testId="was-fehlt-noch-erledigt-liste" eintraege={erledigt.map((z) => zeileFuer(z))} />
            </AufklappBlock>
          )}
        </ChecklistenStapel>
      )}
      {...(nurGeraet.length === 0 ? {} : {
        geraet: (
          <ChecklistenBlock testId="was-fehlt-noch-nur-geraet" titel={t('block.nurGeraet')} text={t('block.nurGeraetText')}>
            <ChecklistenListe testId="was-fehlt-noch-nur-geraet-liste" eintraege={nurGeraet.map((z) => zeileFuer(z, true))} />
          </ChecklistenBlock>
        ),
      })}
    />
  );
}

function lageText(lage: Lage, gast: boolean, t: TFunction<'vorbereiten'>): string {
  if (gast) { return t('lage.gast'); }
  const tag = lage.tag === 'vortag' || lage.tag === 'turniertag' ? `, ${t(`lage.${lage.tag}`)}` : '';
  return `${t(`lage.${lage.status}`)}${tag}`;
}

interface ZeileMitLinkProps {
  zeile: ChecklistenZeile;
  turnierId: string;
  zeit: (d: Date) => string;
  schmal: boolean;
}

/** Eine Zeile mit echtem `href` (Tipp öffnet über den Router, „In neuem Tab öffnen“ führt auf dieselbe Adresse mit `#`). */
function ZeileMitLink({ zeile, turnierId, zeit, schmal }: ZeileMitLinkProps): ReactElement {
  const { t } = useTranslation('vorbereiten');
  const navigate = useNavigate();
  const pfad = sprungPfad(zeile.ziel, turnierId);
  const href = useHref(pfad);
  const a = zeilenAnzeige(zeile, t, zeit);
  return (
    <ZeileBaustein
      stand={a.stand} standWort={a.standWort} titel={a.titel} ziel={a.ziel} href={href} schmal={schmal}
      {...(a.text === undefined ? {} : { text: a.text })}
      onOeffnen={() => { void navigate(pfad); }} testId={`zeile-${zeile.schluessel}`}
    />
  );
}
