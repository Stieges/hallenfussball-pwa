/**
 * ResumeFinishedDialog – „Spiel fortsetzen“ mit Restzeit (LT-6, @SL-074): Tom stellt die Restzeit ein, „Fortsetzen“ lässt das Spiel
 * mit dem Stand weiterlaufen. Auf `DialogSurface` (Plan Auflage 13); Regler `TimeStepper` wie „Uhr korrigieren“ (10 Sekunden je
 * Schritt, Grenzen aus `restGrenzenOf`). „Abbrechen“, Esc und Tipp daneben ändern nichts – der Endstand steht weiter.
 * Nach einem Abpfiff von Hand (`grenzen.ohneRegler`, @AP-015 Z. 1) entfällt der Regler: das Spiel läuft mit der Restzeit von vorher weiter, der Dialog sagt sie nur.
 * Tasten im Fuß-Slot über `DialogActions` (@OB-061: nie umbrochen, Haupttaste „Fortsetzen“ markiert und unten).
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../../design-tokens';
import { DialogActions } from '../../ui/molecules/DialogActions';
import { DialogSurface } from '../../ui/molecules/DialogSurface';
import { TimeStepper } from '../../ui/molecules/TimeStepper';
import { formatTime } from '../components/protocolEntries';
import { FORTSETZEN_SCHRITT_S, type RestGrenzen } from '../model/fortsetzen';

export interface ResumeFinishedDialogProps {
  offen: boolean;
  spielNummer: number;
  grenzen: RestGrenzen | null;
  /** Teams des Spiels: der Dialog nennt damit das Team des Tors, das nach einem Golden Goal zurückgenommen wird (@SL-279, `grenzen.tor`). */
  teams?: readonly { id: string; name: string }[];
  onFortsetzen: (restSekunden: number) => void;
  onAbbrechen: () => void;
}

const flaecheStil: CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: cssVars.spacing.md, padding: cssVars.spacing.lg };
const titelStil: CSSProperties = { fontSize: cssVars.fontSizes.lg, margin: 0 };
const textStil: CSSProperties = { fontSize: cssVars.fontSizes.sm, color: cssVars.colors.textSecondary, margin: 0 };
const reglerStil: CSSProperties = { display: 'flex', justifyContent: 'center' };

/** Sekunden als `m:ss` (Minuten ohne führende Null). */
function mmss(sekunden: number): string {
  return `${Math.floor(sekunden / 60)}:${String(sekunden % 60).padStart(2, '0')}`;
}

export function ResumeFinishedDialog({ offen, spielNummer, grenzen, teams, onFortsetzen, onAbbrechen }: ResumeFinishedDialogProps): ReactElement | null {
  const { t } = useTranslation('cockpit');
  const abbrechenRef = useRef<HTMLButtonElement>(null);
  const [rest, setRest] = useState<number | null>(null);
  // Jedes Öffnen beginnt mit der Vorbelegung
  useEffect(() => { if (!offen) { setRest(null); } }, [offen]);
  if (!grenzen) { return null; }
  const wert = Math.min(grenzen.max, Math.max(grenzen.min, rest ?? grenzen.start));
  const titel = t('fortsetzen.titel', { spiel: spielNummer });
  const torTeam = grenzen.tor ? teams?.find((team) => team.id === grenzen.tor?.teamId)?.name : undefined;
  return (
    <DialogSurface
      isOpen={offen} onClose={onAbbrechen} ariaLabel={titel} testId="resume-finished-dialog" initialFocusRef={abbrechenRef}
      footer={(
        <DialogActions
          data-testid="resume-actions"
          secondary={[{ label: t('fortsetzen.abbrechen'), onClick: onAbbrechen, 'data-testid': 'resume-cancel', buttonRef: abbrechenRef }]}
          primary={{ label: t('fortsetzen.fortsetzen'), onClick: () => { onFortsetzen(wert); }, 'data-testid': 'resume-apply' }}
        />
      )}
    >
      <div style={flaecheStil}>
        <h2 style={titelStil}>{titel}</h2>
        {grenzen.tor && torTeam !== undefined && (
          <p style={textStil} data-testid="resume-tor-zurueck">{t('fortsetzen.torZurueck', { team: torTeam, zeit: formatTime(Math.floor(grenzen.tor.atMs / 1000)) })}</p>
        )}
        {grenzen.ohneRegler ? (
          <p style={textStil} data-testid="resume-ohne-regler">{t('fortsetzen.ohneRegler', { zeit: mmss(grenzen.start) })}</p>
        ) : (
          <>
            <p style={textStil}>{t('fortsetzen.restzeit')}</p>
            <div style={reglerStil}>
              <TimeStepper
                value={wert} min={grenzen.min} max={grenzen.max} step={FORTSETZEN_SCHRITT_S} format={mmss}
                labelDecrease={t('fortsetzen.weniger')} labelIncrease={t('fortsetzen.mehr')} onChange={setRest} testId="resume-rest-stepper"
              />
            </div>
            <p style={textStil}>{t('fortsetzen.hoechstens', { zeit: mmss(grenzen.max) })}</p>
          </>
        )}
      </div>
    </DialogSurface>
  );
}
