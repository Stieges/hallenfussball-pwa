/**
 * „Spiel 9 läuft noch auf Feld 1“ (@SL-290): Rückfrage vor dem Anpfiff mit „Spiel 9 abpfeifen“ (Haupttaste), „Trotzdem anpfeifen“ und
 * „Abbrechen“. Sie beendet ein Spiel, deshalb wie die Abpfiff-Rückfrage (@OB-014): Fokus auf „Abbrechen“, Eingabetaste löst nichts aus.
 */
import { useRef, type CSSProperties, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../../design-tokens';
import { DialogActions } from '../../../components/ui/molecules/DialogActions';
import { DialogSurface } from '../../../components/ui/molecules/DialogSurface';

export interface AnpfiffRueckfrageProps {
  spielNummer: number;
  feldName: string;
  /** Stand des offenen Spiels; `null`, wenn dieses Gerät ihn (noch) nicht kennt. */
  stand: { heim: string; gast: string; stand: string } | null;
  onAbpfeifen: () => void;
  onTrotzdem: () => void;
  onSchliessen: () => void;
}

const inhaltStil: CSSProperties = { display: 'flex', flexDirection: 'column', gap: cssVars.spacing.md, padding: cssVars.spacing.lg };
const titelStil: CSSProperties = { fontSize: cssVars.fontSizes.lg, color: cssVars.colors.textPrimary, margin: 0 };
const standStil: CSSProperties = { fontSize: cssVars.fontSizes.md, color: cssVars.colors.textPrimary, margin: 0 };

export function AnpfiffRueckfrage({ spielNummer, feldName, stand, onAbpfeifen, onTrotzdem, onSchliessen }: AnpfiffRueckfrageProps): ReactElement {
  const { t } = useTranslation('cockpit');
  const abbrechenRef = useRef<HTMLButtonElement>(null);
  const frage = t('anpfiffRueckfrage.frage', { spiel: spielNummer, feld: feldName });
  return (
    <DialogSurface
      isOpen onClose={onSchliessen} role="alertdialog" ariaLabel={frage} testId="anpfiff-rueckfrage"
      accent={cssVars.colors.warning} initialFocusRef={abbrechenRef} suppressEnter
    >
      <div style={inhaltStil}>
        <h2 style={titelStil}>{frage}</h2>
        {stand && <p style={standStil} data-testid="anpfiff-rueckfrage-stand">{t('anpfiffRueckfrage.stand', stand)}</p>}
        <DialogActions
          primaryVariant="danger"
          primary={{ label: t('anpfiffRueckfrage.abpfeifen', { spiel: spielNummer }), onClick: onAbpfeifen, 'data-testid': 'anpfiff-rueckfrage-abpfeifen' }}
          secondary={[
            { label: t('anpfiffRueckfrage.abbrechen'), onClick: onSchliessen, buttonRef: abbrechenRef, 'data-testid': 'anpfiff-rueckfrage-abbrechen' },
            { label: t('anpfiffRueckfrage.trotzdem'), onClick: onTrotzdem, 'data-testid': 'anpfiff-rueckfrage-trotzdem' },
          ]}
        />
      </div>
    </DialogSurface>
  );
}
