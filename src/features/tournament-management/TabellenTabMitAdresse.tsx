/**
 * Reiter Tabellen mit der Ansicht in der Adresse (`?ansicht=tabelle|platzierung`, URL-ROUTING.md, @W2A-075).
 * Ersetzt den Eintrag in der Adresse (kein Verlauf je Klick); ungültiger Wert → Vorgabe.
 * `?gruppe=<id>` rollt zur Tabelle dieser Gruppe (Sprung aus „Offene Punkte“, @LZ-102).
 */
import React, { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { TableSortProvider } from '../../hooks/TableSortProvider';
import { TabellenTab, type TabellenTabProps } from './TabellenTab';
import { GRUPPE_PARAM, tabellenAnker } from '../klaerungen/tabellenZiel';
import { TABELLEN_ANSICHT_PARAM, tabellenAnsichtAusAdresse, tabellenAnsichtInAdresse, tabellenAnsichtVorgabe, type TabellenAnsicht } from './tabellenAnsicht';

export const TabellenTabMitAdresse: React.FC<Omit<TabellenTabProps, 'view' | 'onViewChange'>> = (props) => {
  const [params, setParams] = useSearchParams();
  const view = tabellenAnsichtAusAdresse(params.get(TABELLEN_ANSICHT_PARAM), tabellenAnsichtVorgabe(props.tournament));
  const gruppe = params.get(GRUPPE_PARAM);
  useEffect(() => {
    if (gruppe === null) {
      return;
    }
    const anker = tabellenAnker(gruppe);
    Array.from(document.querySelectorAll('[data-testid]')).find((el) => el.getAttribute('data-testid') === anker)?.scrollIntoView?.({ block: 'center' });
  }, [gruppe]);
  const onViewChange = (next: TabellenAnsicht): void => {
    setParams((alt) => {
      const neu = new URLSearchParams(alt);
      neu.set(TABELLEN_ANSICHT_PARAM, tabellenAnsichtInAdresse(next));
      return neu;
    }, { replace: true });
  };
  return (
    <TableSortProvider>
      <TabellenTab {...props} view={view} onViewChange={onViewChange} />
    </TableSortProvider>
  );
};
