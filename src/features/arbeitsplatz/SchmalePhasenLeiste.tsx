/**
 * SchmalePhasenLeiste – die eingeklappte Phasenleiste (@AB-010): ein Symbol je Phase „Vorbereiten“ und „Abschluss“ und je wichtigem Punkt
 * des Turniertags, mit Namen für Bildschirmleser. Die Ziele entsprechen denen der offenen Leiste (@AB-065). Zähler und Warnzeichen am Symbol
 * folgen, wenn ihre Quellen geklärt sind (Plan P-5). Trägt selbst keine Klasse (@GS-016).
 */
import type { ReactElement } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Icons } from '../../components/ui/Icons';
import { MatchIcons } from '../../components/ui/IconsMatch';
import { SchmaleLeiste, type SchmaleLeisteEintrag } from '../../components/ui/molecules/SchmaleLeiste';
import { iconSizeValues } from '../../design-tokens';
import { abschlussPfad, phasenFuer, vorbereitenPfad } from './model/phasen';

export function SchmalePhasenLeiste({ turnierId }: { turnierId: string }): ReactElement {
  const { t } = useTranslation('arbeitsplatz');
  // Die Schlüssel entstehen aus Phase und Punkt; die Namensräume sind nur dynamisch typisierbar.
  const tDyn = t as unknown as (schluessel: string) => string;
  const turniertag = phasenFuer(turnierId).find((p) => p.id === 'turniertag')?.punkte ?? [];
  const punkt = (id: string): { pfad: string | null; aktuell: boolean } => {
    const p = turniertag.find((x) => x.id === id);
    return { pfad: p?.pfad ?? null, aktuell: p?.aktuell === true };
  };
  const symbol = (S: (props: { size?: number }) => ReactElement): ReactElement => <S size={iconSizeValues.md} />;
  const tag = (id: string, S: (props: { size?: number }) => ReactElement): SchmaleLeisteEintrag => ({
    id, label: tDyn(`phasen.turniertag.punkte.${id}`), symbol: symbol(S), href: punkt(id).pfad === null ? null : `#${punkt(id).pfad}`,
    aktuell: punkt(id).aktuell, testId: `schmal-punkt-${id}`,
  });
  const eintraege: SchmaleLeisteEintrag[] = [
    { id: 'vorbereiten', label: tDyn('phasen.vorbereiten.titel'), symbol: symbol(Icons.Settings), href: `#${vorbereitenPfad(turnierId)}`, testId: 'schmal-punkt-vorbereiten' },
    tag('spielLeiten', MatchIcons.Whistle),
    tag('spielplanBearbeiten', Icons.Calendar),
    tag('helfer', Icons.Users),
    tag('bildschirme', Icons.Monitor),
    tag('hallenton', Icons.Speaker),
    { ...tag('farbenLeibchen', Icons.User), label: tDyn('phasen.turniertag.punkte.leibchenSchmal') },
    { id: 'abschluss', label: tDyn('phasen.abschluss.titel'), symbol: symbol(Icons.Trophy), href: `#${abschlussPfad(turnierId)}`, testId: 'schmal-punkt-abschluss' },
  ];
  const navigate = useNavigate();
  const oeffne = (id: string): void => {
    const ziel = id === 'vorbereiten' ? vorbereitenPfad(turnierId) : id === 'abschluss' ? abschlussPfad(turnierId) : punkt(id).pfad;
    if (ziel !== null) { void navigate(ziel); }
  };
  return <SchmaleLeiste eintraege={eintraege} onOeffnen={oeffne} />;
}
