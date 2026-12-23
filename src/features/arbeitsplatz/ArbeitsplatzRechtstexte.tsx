/**
 * ArbeitsplatzRechtstexte – „Impressum“ und „Datenschutz“ unten in der linken Seitenleiste des Arbeitsplatzes (@AB-074, stellt @RE-001 im
 * Arbeitsplatz her). Offen: die zwei Links der App (`LegalLinks`, nicht kopiert); eingeklappt: zwei Symbole in der schmalen Leiste. Beide
 * öffnen ihren Text mit einem Klick, ohne Anmeldung (Routen `/impressum`, `/datenschutz`). Trägt selbst keine Klasse (@GS-016).
 */
import type { ReactElement } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Icons } from '../../components/ui/Icons';
import { SchmaleLeiste, type SchmaleLeisteEintrag } from '../../components/ui/molecules/SchmaleLeiste';
import { LegalLinks, type LegalPath } from '../../components/layout/LegalLinks';
import { iconSizeValues } from '../../design-tokens';

export function RechtstexteOffen(): ReactElement {
  const navigate = useNavigate();
  return <LegalLinks testIdPrefix="arbeitsplatz" linksbuendig onOpen={(pfad) => { void navigate(pfad); }} />;
}

export function RechtstexteSchmal(): ReactElement {
  const { t } = useTranslation('common');
  const navigate = useNavigate();
  const ziele: Record<string, LegalPath> = { impressum: '/impressum', datenschutz: '/datenschutz' };
  const eintraege: SchmaleLeisteEintrag[] = [
    { id: 'impressum', label: t('footer.impressum'), symbol: <Icons.FileText size={iconSizeValues.md} />, href: '#/impressum', testId: 'schmal-recht-impressum' },
    { id: 'datenschutz', label: t('footer.datenschutz'), symbol: <Icons.Lock size={iconSizeValues.md} />, href: '#/datenschutz', testId: 'schmal-recht-datenschutz' },
  ];
  return <SchmaleLeiste eintraege={eintraege} onOeffnen={(id) => { void navigate(ziele[id]); }} testId="schmale-leiste-rechtstexte" />;
}
