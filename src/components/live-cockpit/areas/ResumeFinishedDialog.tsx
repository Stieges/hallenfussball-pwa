/**
 * ResumeFinishedDialog – „Spiel fortsetzen“ mit Restzeit (LT-6, @SL-074): Tom stellt die Restzeit ein, „Fortsetzen“ lässt das Spiel
 * mit dem Stand weiterlaufen. Auf `DialogSurface` (Plan Auflage 13); Regler `TimeStepper` wie „Uhr korrigieren“ (10 Sekunden je
 * Schritt, Grenzen aus `restGrenzenOf`). „Abbrechen“, Esc und Tipp daneben ändern nichts – der Endstand steht weiter.
 * Nach einem Abpfiff von Hand (`grenzen.ohneRegler`, @AP-015 Z. 1) entfällt der Regler: das Spiel läuft mit der Restzeit von vorher weiter, der Dialog sagt sie nur.
 * Tasten im Fuß-Slot über `DialogActions` (@OB-061: nie umbrochen, Haupttaste „Fortsetzen“ markiert und unten).
 * `mitGrund` (@FU-133): derselbe Dialog für das späte „Wieder öffnen“ der Turnierleitung – ohne Frist, mit Pflicht-Grund aus der Grundliste der Korrektur
 * (ohne Vorauswahl, „Sonstiges“ nur mit Freitext); eigene Kennungen (`reopen-*`), eigener Titel und Haupttaste „Wieder öffnen“.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../../design-tokens';
import { Input } from '../../ui/Input';
import { Select } from '../../ui/Select';
import { CORRECTION_REASONS, type CorrectionReason } from '../../../types/userProfile';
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
  /** Mit `mitGrund` kommt der Grund mit: ein Schlüssel der Grundliste, bei „Sonstiges“ `other: <Freitext>` (wie die Korrektur, @EK-004). */
  onFortsetzen: (restSekunden: number, grund?: string) => void;
  onAbbrechen: () => void;
  /** Das späte „Wieder öffnen“ der Turnierleitung (@FU-133): Pflicht-Grund, andere Texte und Kennungen. */
  mitGrund?: boolean;
}

/** Längste Erklärung bei „Sonstiges“ (der Server lehnt sehr große Einträge ohne Hinweis ab). */
const NOTIZ_MAX = 500;
const GRUENDE = Object.keys(CORRECTION_REASONS) as CorrectionReason[];

const flaecheStil: CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: cssVars.spacing.md, padding: cssVars.spacing.lg };
const titelStil: CSSProperties = { fontSize: cssVars.fontSizes.lg, margin: 0 };
const textStil: CSSProperties = { fontSize: cssVars.fontSizes.sm, color: cssVars.colors.textSecondary, margin: 0 };
const reglerStil: CSSProperties = { display: 'flex', justifyContent: 'center' };
const fehlerStil: CSSProperties = { fontSize: cssVars.fontSizes.md, color: cssVars.colors.error, margin: 0 };

/** Sekunden als `m:ss` (Minuten ohne führende Null). */
function mmss(sekunden: number): string {
  return `${Math.floor(sekunden / 60)}:${String(sekunden % 60).padStart(2, '0')}`;
}

export function ResumeFinishedDialog({ offen, spielNummer, grenzen, teams, onFortsetzen, onAbbrechen, mitGrund = false }: ResumeFinishedDialogProps): ReactElement | null {
  const { t } = useTranslation('cockpit');
  const abbrechenRef = useRef<HTMLButtonElement>(null);
  const [rest, setRest] = useState<number | null>(null);
  const [grund, setGrund] = useState<CorrectionReason | ''>('');
  const [notiz, setNotiz] = useState('');
  const [fehler, setFehler] = useState<'grund' | 'notiz' | null>(null);
  // Jedes Öffnen beginnt mit der Vorbelegung (ohne Vorauswahl des Grunds)
  useEffect(() => { if (!offen) { setRest(null); setGrund(''); setNotiz(''); setFehler(null); } }, [offen]);
  if (!grenzen) { return null; }
  const wert = Math.min(grenzen.max, Math.max(grenzen.min, rest ?? grenzen.start));
  const titel = mitGrund ? t('wiederOeffnen.titel', { spiel: spielNummer }) : t('fortsetzen.titel', { spiel: spielNummer });
  const bestaetige = (): void => {
    if (!mitGrund) { onFortsetzen(wert); return; }
    if (grund === '') { setFehler('grund'); return; }
    if (grund === 'other' && notiz.trim() === '') { setFehler('notiz'); return; }
    onFortsetzen(wert, grund === 'other' ? `other: ${notiz.trim()}` : grund);
  };
  const kennung = mitGrund ? 'reopen' : 'resume';
  const torTeam = grenzen.tor ? teams?.find((team) => team.id === grenzen.tor?.teamId)?.name : undefined;
  return (
    <DialogSurface
      isOpen={offen} onClose={onAbbrechen} ariaLabel={titel} testId={mitGrund ? 'reopen-dialog' : 'resume-finished-dialog'} initialFocusRef={abbrechenRef}
      footer={(
        <DialogActions
          data-testid={`${kennung}-actions`}
          secondary={[{ label: t('fortsetzen.abbrechen'), onClick: onAbbrechen, 'data-testid': `${kennung}-cancel`, buttonRef: abbrechenRef }]}
          primary={{ label: mitGrund ? t('wiederOeffnen.bestaetigen') : t('fortsetzen.fortsetzen'), onClick: bestaetige, 'data-testid': `${kennung}-apply` }}
        />
      )}
    >
      <div style={flaecheStil}>
        <h2 style={titelStil}>{titel}</h2>
        {mitGrund && (
          <>
            <Select
              label={t('wiederOeffnen.grundLabel')} value={grund} error={fehler === 'grund'} data-testid="reopen-reason"
              options={[{ value: '', label: t('wiederOeffnen.grundPlatzhalter') }, ...GRUENDE.map((key) => ({ value: key, label: t(`wiederOeffnen.gruende.${key}`) }))]}
              onChange={(wert2) => { setGrund(wert2 as CorrectionReason | ''); setFehler(null); }}
            />
            {grund === 'other' && (
              <>
                <Input label={t('wiederOeffnen.notizLabel')} value={notiz} error={fehler === 'notiz'} maxLength={NOTIZ_MAX} data-testid="reopen-note" onChange={(text) => { setNotiz(text); setFehler(null); }} />
                <p style={textStil} data-testid="reopen-note-grenze">{t('wiederOeffnen.notizGrenze', { max: NOTIZ_MAX })}</p>
              </>
            )}
            {fehler !== null && <p role="alert" style={fehlerStil} data-testid="reopen-reason-error">{t(fehler === 'grund' ? 'wiederOeffnen.grundPflicht' : 'wiederOeffnen.notizPflicht')}</p>}
          </>
        )}
        {grenzen.tor && torTeam !== undefined && (
          <p style={textStil} data-testid={`${kennung}-tor-zurueck`}>{t('fortsetzen.torZurueck', { team: torTeam, zeit: formatTime(Math.floor(grenzen.tor.atMs / 1000)) })}</p>
        )}
        {grenzen.ohneRegler ? (
          <p style={textStil} data-testid={`${kennung}-ohne-regler`}>{t('fortsetzen.ohneRegler', { zeit: mmss(grenzen.start) })}</p>
        ) : (
          <>
            <p style={textStil}>{t('fortsetzen.restzeit')}</p>
            <div style={reglerStil}>
              <TimeStepper
                value={wert} min={grenzen.min} max={grenzen.max} step={FORTSETZEN_SCHRITT_S} format={mmss}
                labelDecrease={t('fortsetzen.weniger')} labelIncrease={t('fortsetzen.mehr')} onChange={setRest} testId={`${kennung}-rest-stepper`}
              />
            </div>
            <p style={textStil}>{t('fortsetzen.hoechstens', { zeit: mmss(grenzen.max) })}</p>
          </>
        )}
      </div>
    </DialogSurface>
  );
}
