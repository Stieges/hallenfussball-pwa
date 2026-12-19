/**
 * PenaltyShootoutDialog – Strafstoßschießen erfassen (Variante A „Aufgabe zuerst“, Daniel 18.12.).
 *
 * Handy: Blatt von unten, so hoch wie der Inhalt; Laptop: zentrierte Karte (`dialogWidths.md`). Ein Tipp auf die Abdunkelung schließt nicht.
 * Kopf: Titel und Schließen-X (tut dasselbe wie „Abbrechen“; die Schüsse sind gespeichert, die Fläche im Cockpit führt zurück).
 * Inhalt: Aufgabe (TOR/DANEBEN) zuerst, darunter Stand und Punktreihe. Fuß: „Letzten Schuss korrigieren“, „Abbrechen“, bei Sieger „beenden“.
 * Die Runden kommen aus der Einstellung „Schützen je Team“ (`rounds`), danach Sudden Death.
 */
import { useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars, dialogWidths } from '../../../../design-tokens';
import { Button } from '../../../ui/Button';
import { Icons } from '../../../ui/Icons';
import { MatchIcons } from '../../../ui/IconsMatch';
import { DialogSurface } from '../../../ui/molecules/DialogSurface';
import { useFeinerZeiger } from '../../hooks/useFeinerZeiger';
import { usePenaltyShootoutTasten } from '../../hooks/usePenaltyShootoutTasten';
import type { StrafstossAktion } from '../../model/strafstossTaste';
import { calculateScore, isShootoutDecided, getNextTeam, getCurrentRound, type PenaltyShot } from './penaltyShootoutLogic';
import { PenaltyShotPanel } from './PenaltyShotPanel';
import { PenaltyShotRows } from './PenaltyShotRows';

export type { PenaltyShot } from './penaltyShootoutLogic';

interface PenaltyShootoutDialogProps {
  homeTeamName: string;
  awayTeamName: string;
  /** Anfangsschüsse (eigener Zustand, Altbetrieb). */
  initialShots?: PenaltyShot[];
  /**
   * Gesteuerter Betrieb (@SL-103, Engine): die Schüsse kommen von außen (Engine-Ansicht); ein Schuss steht erst in der Punktreihe,
   * wenn die Engine ihn angenommen hat. `entschieden` sagt die Engine (Schützenzahl der Spielregel).
   */
  shots?: PenaltyShot[];
  entschieden?: boolean;
  /** „Letzten Schuss korrigieren“ im gesteuerten Betrieb: nimmt den letzten Schuss in der Engine zurück. */
  onUndoShot?: () => void;
  /** Schützen je Team laut Einstellung (1 bis 5); ohne Angabe 5. */
  rounds?: number;
  /** Ein Schuss ist unterwegs: die Schusstasten sind gesperrt (kein Doppeltipp). */
  busy?: boolean;
  /**
   * Tasten im offenen Dialog (@SL-281 bis @SL-286): `T`/`Enter` = Treffer, `D` = Fehlschuss, dann Nummer und `Enter`, Strg/Cmd+Z = letzten Schuss korrigieren.
   * Nur mit eingeschaltetem Schalter „Tastenkürzel“ am Laptop; Hinweise in den Knöpfen zusätzlich nur mit Maus oder Trackpad.
   */
  tasten?: boolean;
  onRecordShot: (team: 'home' | 'away', scored: boolean, shooterNumber?: number) => void;
  onFinish: (homeScore: number, awayScore: number) => void;
  /** Schließen (X, „Abbrechen“, Esc): ohne Rückfrage; leicht um eine Rückfrage erweiterbar. */
  onCancel: () => void;
}

const kopfStil = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: cssVars.spacing.md, padding: `${cssVars.spacing.sm} ${cssVars.spacing.md}`, borderBottom: `${cssVars.borderWidth.thin} solid ${cssVars.colors.border}`, minHeight: cssVars.touchTargets.primary } as const;
const titelStil = { margin: 0, display: 'flex', alignItems: 'center', gap: cssVars.spacing.sm, fontSize: cssVars.fontSizes.xl, fontWeight: cssVars.fontWeights.bold, color: cssVars.colors.textPrimary } as const;
const schliessenStil = { width: cssVars.touchTargets.minimum, height: cssVars.touchTargets.minimum, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'transparent', border: 'none', borderRadius: cssVars.borderRadius.sm, color: cssVars.colors.textSecondary, cursor: 'pointer' } as const;
const inhaltStil = { display: 'flex', flexDirection: 'column', gap: cssVars.spacing.sm, padding: `${cssVars.spacing.sm} ${cssVars.spacing.md} ${cssVars.spacing.md}` } as const;
const fussStil = { display: 'flex', flexWrap: 'wrap', gap: cssVars.spacing.sm } as const;
const fussTasteStil = { flex: '1 1 auto', minHeight: cssVars.touchTargets.minimum, padding: `${cssVars.spacing.xs} ${cssVars.spacing.xs}`, fontSize: cssVars.fontSizes.md, whiteSpace: 'nowrap' } as const;

export const PenaltyShootoutDialog: React.FC<PenaltyShootoutDialogProps> = ({
  homeTeamName, awayTeamName, initialShots = [], shots: gesteuerteShots, entschieden, onUndoShot, rounds = 5, busy = false, tasten = false, onRecordShot, onFinish, onCancel,
}) => {
  const { t } = useTranslation('sport');
  const { t: tCockpit } = useTranslation('cockpit');
  const titelId = useId();
  const hauptRef = useRef<HTMLButtonElement>(null);
  const nummerRef = useRef<HTMLInputElement>(null);
  const hinweise = useFeinerZeiger() && tasten;
  const [nummer, setNummer] = useState('');
  /** Per Taste „T“/„D“ gewählt, die Nummer steht aus (Enter übernimmt; leer = ohne Nummer, @SL-283). */
  const [wartet, setWartet] = useState<boolean | null>(null);
  const [eigeneShots, setShots] = useState<PenaltyShot[]>(initialShots);
  const shots = gesteuerteShots ?? eigeneShots;
  const term = t('events.penaltyShootout');

  const homeScore = useMemo(() => calculateScore(shots, 'home'), [shots]);
  const awayScore = useMemo(() => calculateScore(shots, 'away'), [shots]);
  const isDecided = entschieden ?? isShootoutDecided(shots, rounds);
  const nextTeam = getNextTeam(shots);
  const currentRound = getCurrentRound(shots);
  const columns = isDecided ? Math.max(rounds, ...(['home', 'away'] as const).map((tm) => shots.filter((s) => s.team === tm).length)) : Math.max(rounds, currentRound);

  const handleShot = (scored: boolean, ohneNummer = false) => {
    const schuetze = !ohneNummer && /^\d+$/.test(nummer.trim()) ? Number(nummer.trim()) : undefined;
    if (gesteuerteShots === undefined) { setShots((prev) => [...prev, { round: currentRound, team: nextTeam, scored, ...(schuetze !== undefined ? { shooterNumber: schuetze } : {}) }]); }
    setNummer('');
    onRecordShot(nextTeam, scored, schuetze);
  };
  const handleUndo = () => {
    setWartet(null);
    setNummer('');
    if (gesteuerteShots !== undefined) { onUndoShot?.(); return; }
    setShots((prev) => prev.slice(0, -1));
  };
  const kannKorrigieren = shots.length > 0 && (gesteuerteShots === undefined ? !isDecided : onUndoShot !== undefined);
  const beiTaste = (aktion: StrafstossAktion): void => {
    if (aktion === 'rueckgaengig') { handleUndo(); return; }
    if (aktion === 'uebernehmen' || aktion === 'ohneNummer') {
      if (wartet !== null) { handleShot(wartet, aktion === 'ohneNummer'); }
      setWartet(null);
      hauptRef.current?.focus();
      return;
    }
    setWartet(aktion === 'tor'); // der Schuss entsteht erst mit Enter, die Nummer wird im Feld getippt
    nummerRef.current?.focus();
  };
  usePenaltyShootoutTasten({ aktiv: tasten, lage: { wartetNummer: wartet !== null, entschieden: isDecided, busy, kannKorrigieren }, onAktion: beiTaste });

  const header = (
    <div style={kopfStil}>
      <h1 id={titelId} style={titelStil}><MatchIcons.Ball size={cssVars.iconSizes.md} /><span>{term}</span></h1>
      <button type="button" style={schliessenStil} onClick={onCancel} aria-label={tCockpit('strafstoss.schliessen')} data-testid="penalty-close"><Icons.X size={cssVars.iconSizes.sm} /></button>
    </div>
  );
  const footer = (
    <div style={fussStil} data-dialog-actions>
      {kannKorrigieren && (
        <Button variant="secondary" size="md" style={fussTasteStil} icon={<MatchIcons.Undo size={cssVars.iconSizes.sm} />} onClick={handleUndo} data-testid="penalty-undo">{tCockpit('strafstoss.korrigieren')}</Button>
      )}
      <Button variant="secondary" size="md" style={fussTasteStil} onClick={onCancel} data-testid="penalty-cancel">{tCockpit('strafstoss.abbrechen')}</Button>
      {isDecided && (
        <Button ref={hauptRef} variant="primary" size="md" style={{ ...fussTasteStil, fontSize: cssVars.fontSizes.lg, minHeight: cssVars.touchTargets.primary, flexBasis: '100%' }} icon={<MatchIcons.Check size={cssVars.iconSizes.md} />}
          onClick={() => { onFinish(homeScore, awayScore); }} data-testid="penalty-finish" data-primary>{tCockpit('strafstoss.beenden', { term })}</Button>
      )}
    </div>
  );

  return (
    <DialogSurface
      isOpen onClose={onCancel} closeOnBackdropClick={false} maxWidth={dialogWidths.md} labelledBy={titelId}
      initialFocusRef={hauptRef} header={header} footer={footer} testId="penalty-shootout-dialog"
    >
      <div style={inhaltStil}>
        <PenaltyShotPanel
          entschieden={isDecided} siegerText={tCockpit('strafstoss.gewinnt', { team: homeScore > awayScore ? homeTeamName : awayTeamName, term })}
          runde={currentRound} team={nextTeam === 'home' ? homeTeamName : awayTeamName} suddenDeath={currentRound > rounds}
          nummer={nummer} onNummer={setNummer} busy={busy} onShot={(scored) => { setWartet(null); handleShot(scored); }} hauptRef={hauptRef}
          nummerRef={nummerRef} tasten={tasten} hinweise={hinweise} wartet={wartet}
        />
        <PenaltyShotRows shots={shots} homeTeamName={homeTeamName} awayTeamName={awayTeamName} rounds={rounds} columns={columns} entschieden={isDecided} homeScore={homeScore} awayScore={awayScore} />
      </div>
    </DialogSurface>
  );
};

export default PenaltyShootoutDialog;
