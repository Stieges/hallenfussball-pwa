/**
 * Inhalt der Liste „Folgen-Hinweise“ (B2b hf-xos.14); er steht seit 18.12. als Abschnitt „Folgen von Korrekturen“ in der Ansicht „Offene Punkte“
 * (`features/offene-punkte`, URL `?offen=1&abschnitt=folgen&hinweis=<id>`, @TM-110; vorher eigener Dialog `?folgen=1`). Der Server schreibt die Hinweise, die Leitung
 * liest und erledigt sie hier (@TM-156, @EK-015 letzte Zeile, @EK-016, @TM-075, @TM-076, @TM-077):
 * - Offene Hinweise zuerst, je Karte Spiel, Seite, Satz, „Zum Spiel“ und „So belassen“/„Verstanden“; Erledigte eingeklappt.
 * - „So belassen“ ruft `resolve_bracket_notice`; schon erledigt endet leise (Liste liest neu), nicht mehr zugänglich nimmt die Karte weg,
 *   keine Antwort zeigt eine Meldung, der Hinweis bleibt. Ohne Netz sind die Tasten gesperrt („Stand vom Gerät hh:mm“).
 * - Der Inhalt sperrt nie selbst: den Turnierabschluss sperrt allein der Server (`notice_open`).
 */
import { useCallback, useMemo, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { InlineNotice } from '../../components/ui/molecules/InlineNotice';
import { Icons } from '../../components/ui/Icons';
import { cssVars, iconSizeValues } from '../../design-tokens';
import type { Tournament } from '../../types/tournament';
import { supabase } from '../../lib/supabase';
import { resolveBracketNotice } from '../../core/repositories/bracketNoticesRpc';
import type { FolgenHinweis } from '../../core/repositories/bracketNoticesCloud';
import { useLooseT } from '../klaerungsliste/useLooseT';
import { FolgenHinweisKarte } from './FolgenHinweisKarte';
import { describeFolgenHinweis } from './model/hinweisText';
import type { FolgenHinweiseState } from './useFolgenHinweise';

export interface FolgenHinweisInhaltProps {
  /** Schließt die Ansicht, bevor „Zum Spiel“ navigiert. */
  onSchliessen: () => void;
  tournament: Tournament;
  state: FolgenHinweiseState;
  /** Kennung eines Hinweises, der hervorgehoben wird (Sprung aus dem Abschluss, `&hinweis=<id>`). */
  hervorgehoben?: number;
}

const spalte: CSSProperties = { display: 'flex', flexDirection: 'column', gap: cssVars.spacing.md, minWidth: 0 };
const text: CSSProperties = { margin: 0, fontSize: cssVars.fontSizes.md, color: cssVars.colors.textPrimary };
const umschalter: CSSProperties = {
  alignSelf: 'flex-start', minHeight: cssVars.touchTargets.minimum, padding: `0 ${cssVars.spacing.sm}`, background: 'transparent',
  border: 'none', color: cssVars.colors.textSecondary, fontSize: cssVars.fontSizes.md, fontFamily: 'inherit', cursor: 'pointer',
};

const uhrzeit = (d: Date): string => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

export function FolgenHinweisInhalt({ onSchliessen, tournament, state, hervorgehoben }: FolgenHinweisInhaltProps) {
  const t = useLooseT();
  const navigate = useNavigate();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [meldung, setMeldung] = useState<string | null>(null);
  const [erledigtOffen, setErledigtOffen] = useState(false);
  const { refresh, verwerfe } = state;

  const beschreibungen = useMemo(
    () => new Map(state.alle.map((h) => [h.id, describeFolgenHinweis(h, tournament, t)] as const)),
    [state.alle, tournament, t],
  );

  const zumSpiel = useCallback((hinweis: FolgenHinweis) => {
    onSchliessen();
    void navigate(`/tournament/${tournament.id}/live?matchId=${encodeURIComponent(hinweis.matchId)}`);
  }, [navigate, onSchliessen, tournament.id]);

  const erledigen = useCallback(async (hinweis: FolgenHinweis) => {
    setBusyId(hinweis.id);
    setMeldung(null);
    try {
      const ergebnis = await resolveBracketNotice(supabase, hinweis.id);
      if (ergebnis === 'noAnswer') {
        setMeldung(t('tournament:folgenhinweis.fehler'));
      } else if (ergebnis === 'gone') {
        verwerfe(hinweis.id); // nicht mehr zugänglich: die Karte bleibt nicht mit toter Taste stehen
      }
      await refresh();
    } finally {
      setBusyId(null);
    }
  }, [refresh, verwerfe, t]);

  const karte = (hinweis: FolgenHinweis, erledigt: boolean) => {
    const beschreibung = beschreibungen.get(hinweis.id);
    return beschreibung === undefined ? null : (
      <FolgenHinweisKarte
        key={hinweis.id}
        hinweis={hinweis}
        beschreibung={beschreibung}
        hervorgehoben={hervorgehoben === hinweis.id}
        erledigenErlaubt={!erledigt}
        gesperrt={!state.online}
        busy={busyId !== null}
        onZumSpiel={() => zumSpiel(hinweis)}
        onErledigen={() => { void erledigen(hinweis); }}
      />
    );
  };

  return (
    <div style={spalte} data-testid="folgenhinweise-liste">
      {!state.online && (
        <InlineNotice tone="warn" data-testid="folgenhinweis-offline">
          {t('tournament:folgenhinweis.offline')}
          {state.standVom !== null && <> {t('tournament:folgenhinweis.standVom', { zeit: uhrzeit(state.standVom) })}</>}
        </InlineNotice>
      )}
      {meldung !== null && <InlineNotice tone="warn" data-testid="folgenhinweis-meldung">{meldung}</InlineNotice>}
      {state.offen.length === 0 && !state.unbekanntOffen && <p style={text} data-testid="folgenhinweis-leer">{t('tournament:folgenhinweis.leer')}</p>}
      {!!state.unbekanntOffen && <InlineNotice tone="warn" data-testid="folgenhinweis-unbekannt">{t('tournament:finish.item.unknownDetail')}</InlineNotice>}
      {state.offen.map((hinweis) => karte(hinweis, false))}
      {state.erledigt.length > 0 && (
        <section style={spalte}>
          <button type="button" style={umschalter} aria-expanded={erledigtOffen} data-testid="folgenhinweis-erledigt-umschalter" onClick={() => setErledigtOffen((v) => !v)}>
            <span aria-hidden="true" style={{ display: 'inline-flex', verticalAlign: 'middle' }}>{erledigtOffen ? <Icons.ChevronDown size={iconSizeValues.sm} /> : <Icons.ChevronRight size={iconSizeValues.sm} />}</span> {t('tournament:folgenhinweis.erledigt', { count: state.erledigt.length })}
          </button>
          {erledigtOffen && state.erledigt.map((hinweis) => karte(hinweis, true))}
        </section>
      )}
    </div>
  );
}
