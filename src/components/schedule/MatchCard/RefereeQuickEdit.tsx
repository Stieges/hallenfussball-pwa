/**
 * RefereeQuickEdit: Schiedsrichter-Abzeichen der Karte im Bearbeiten-Modus und sein Auswahlfenster (Nummer oder
 * Teamname, @W3-055). Liegt in der Karte rechts oben; das Fenster steht fest im Bild.
 */
import { type CSSProperties, useState, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { cssVars } from '../../../design-tokens';
import { SRQuickEditPopover, type RefereeOption } from './SRQuickEditPopover';
import { formatReferee } from './utils';

export interface RefereeQuickEditProps {
  matchId: string;
  referee?: number | string;
  options: RefereeOption[];
  onRefereeChange?: (matchId: string, referee: number | string | null) => void;
  refereeName?: string;
  /** „Teams pfeifen“: Name des pfeifenden Teams, leer = niemand (@W3-055) */
  refereeTeam?: string;
  isLocked: boolean;
}

export function RefereeQuickEdit({ matchId, referee, options, onRefereeChange, refereeName, refereeTeam, isLocked }: RefereeQuickEditProps) {
  const { t } = useTranslation('tournament');
  const [showSRPopover, setShowSRPopover] = useState(false);
  const srBadgeRef = useRef<HTMLButtonElement>(null);
  const hasReferee = referee !== undefined;

  const handleSRClick = useCallback(() => {
    if (options.length > 0 && onRefereeChange && !isLocked) { // @ZP-093: angepfiffen = Schiri gesperrt
      setShowSRPopover(true);
    }
  }, [options.length, onRefereeChange, isLocked]);

  const handleSRSelect = useCallback(
    (value: number | string | null) => {
      if (onRefereeChange) {
        onRefereeChange(matchId, value);
      }
    },
    [matchId, onRefereeChange]
  );

  const srBadgeStyle: CSSProperties = {
    position: 'absolute',
    top: cssVars.spacing.sm,
    right: cssVars.spacing.sm,
    display: 'flex',
    alignItems: 'center',
    gap: cssVars.spacing.xs,
    padding: `2px ${cssVars.spacing.sm}`,
    backgroundColor: hasReferee ? cssVars.colors.surfaceSolid : cssVars.colors.surfaceDark,
    border: `1px solid ${cssVars.colors.border}`,
    borderRadius: cssVars.borderRadius.sm,
    fontSize: cssVars.fontSizes.xs,
    fontWeight: cssVars.fontWeights.medium,
    color: hasReferee ? cssVars.colors.textPrimary : cssVars.colors.textMuted,
    cursor: isLocked ? 'not-allowed' : options.length > 0 ? 'pointer' : 'default',
    transition: 'background-color 0.15s ease',
    zIndex: 5,
  };

  return (
    <>
      {options.length > 0 && (
          <button
            ref={srBadgeRef}
            style={srBadgeStyle}
            onClick={handleSRClick}
            disabled={isLocked}
            onMouseEnter={(e) => {
              if (options.length > 0 && !isLocked) {
                (e.currentTarget as HTMLElement).style.backgroundColor = cssVars.colors.surfaceHover;
              }
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLElement).style.backgroundColor = hasReferee
                ? cssVars.colors.surfaceSolid
                : cssVars.colors.surfaceDark;
            }}
            aria-label={refereeTeam ? `${t('matchCard.refereeTeam', { team: refereeTeam })}. ${t('matchCard.changeReferee')}` : t('matchCard.changeReferee')}
            aria-haspopup="listbox"
            aria-expanded={showSRPopover}
          >
            <span>🎯</span>
            <span>{refereeTeam === undefined
              ? formatReferee(typeof referee === 'number' ? referee : undefined, refereeName) ?? t('matchCard.noReferee')
              : refereeTeam || t('matchCard.noReferee')}</span>
          </button>
        )}
      {showSRPopover && (
        <SRQuickEditPopover
          currentReferee={referee}
          options={options}
          onSelect={handleSRSelect}
          onClose={() => setShowSRPopover(false)}
          anchorRef={srBadgeRef}
        />
      )}
    </>
  );
}
