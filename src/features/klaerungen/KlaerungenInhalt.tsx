/**
 * Inhalt des Abschnitts „Nicht übernommen“ in „Offene Punkte“ (@LZ-102, @TM-116, @TM-117). Verhalten wie `FolgenHinweisInhalt`:
 * schon erledigt endet leise, nicht mehr zugänglich nimmt die Karte weg, keine Antwort zeigt eine Meldung und die Karte bleibt;
 * ohne Netz sind die Tasten gesperrt („Stand vom Gerät hh:mm“).
 */
import { useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { InlineNotice } from '../../components/ui/molecules/InlineNotice';
import { cssVars } from '../../design-tokens';
import type { Tournament } from '../../types/tournament';
import { supabase } from '../../lib/supabase';
import { resolveClarification } from '../../core/repositories/clarificationsRpc';
import { useLooseT } from '../klaerungsliste/useLooseT';
import { KlaerungKarte } from './KlaerungKarte';
import { beschreibeKlaerung } from './klaerungText';
import { tabellenSuche } from './tabellenZiel';
import type { KlaerungenState } from './useKlaerungen';

export interface KlaerungenInhaltProps {
  tournament: Tournament;
  state: KlaerungenState;
  /** Schließt die Ansicht, bevor „Zur Tabelle“ navigiert. */
  onSchliessen: () => void;
  hervorgehoben?: number;
}

const spalte: CSSProperties = { display: 'flex', flexDirection: 'column', gap: cssVars.spacing.md, minWidth: 0 };
const text: CSSProperties = { margin: 0, fontSize: cssVars.fontSizes.md, color: cssVars.colors.textPrimary };
const uhrzeit = (d: Date): string => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

export function KlaerungenInhalt({ tournament, state, onSchliessen, hervorgehoben }: KlaerungenInhaltProps) {
  const t = useLooseT();
  const navigate = useNavigate();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [meldung, setMeldung] = useState<string | null>(null);
  const { refresh, verwerfe } = state;

  const erledigen = async (id: number) => {
    setBusyId(id);
    setMeldung(null);
    try {
      const ergebnis = await resolveClarification(supabase, id);
      if (ergebnis === 'noAnswer') {
        setMeldung(t('tournament:folgenhinweis.fehler'));
      } else {
        verwerfe(id);
      }
      await refresh();
    } finally {
      setBusyId(null);
    }
  };

  const zurTabelle = (gruppe: string) => {
    onSchliessen();
    void navigate(`/tournament/${tournament.id}/standings?${tabellenSuche(gruppe)}`);
  };

  return (
    <div style={spalte} data-testid="konflikte-liste">
      {!state.online && (
        <InlineNotice tone="warn" data-testid="konflikt-offline">
          {t('tournament:folgenhinweis.offline')}
          {state.standVom !== null && <> {t('tournament:folgenhinweis.standVom', { zeit: uhrzeit(state.standVom) })}</>}
        </InlineNotice>
      )}
      {meldung !== null && <InlineNotice tone="warn" data-testid="konflikt-meldung">{meldung}</InlineNotice>}
      {state.alle.length === 0 && state.standVom !== null && <p style={text} data-testid="konflikt-leer">{t('tournament:offenePunkte.konflikte.leer')}</p>}
      {state.alle.map((klaerung) => {
        const beschreibung = beschreibeKlaerung(klaerung, tournament, t);
        const { gruppe } = beschreibung;
        return (
          <KlaerungKarte
            key={klaerung.id}
            id={klaerung.id}
            beschreibung={beschreibung}
            createdAt={klaerung.createdAt}
            hervorgehoben={hervorgehoben === klaerung.id}
            gesperrt={!state.online}
            busy={busyId !== null}
            onErledigen={() => { void erledigen(klaerung.id); }}
            {...(gruppe === undefined ? {} : { onZurTabelle: () => zurTabelle(gruppe) })}
          />
        );
      })}
    </div>
  );
}
