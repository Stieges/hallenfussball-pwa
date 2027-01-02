/**
 * Eine sortierbare Zeile der Reihenfolge bei Punktgleichheit: Griff, Pfeile, Nummer, Bezeichnung und Schalter
 * bzw. „immer an“ (@W2A-084). Aufteilung je nach Listenbreite im CSS-Modul (@W2A-085). Ausgeschaltet heißt: Schalter
 * nur umrandet mit „Inaktiv“, Zeile ohne Tönung, Schrift gedämpft, aber voll deckend.
 */
import { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Icons } from '../../../components/ui';
import { cssVars } from '../../../design-tokens'
import { PlacementCriterion } from '../../../types/tournament';
import { resolvePlacementCriterionLabel } from './placementLogicLabels';
import styles from './PlacementLogicItem.module.css';
import { AlwaysOnHint, DirectComparisonHint } from './PlacementAfterRow';

interface SortableItemProps {
  criterion: PlacementCriterion;
  index: number;
  totalItems: number;
  onMove: (index: number, direction: number) => void;
  onToggle: (index: number) => void;
}

export const PlacementLogicItem: React.FC<SortableItemProps> = ({
  criterion,
  index,
  totalItems,
  onMove,
  onToggle,
}) => {
  const { t } = useTranslation('wizard');
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: criterion.id });
  const label = resolvePlacementCriterionLabel(t, criterion);
  // @W2A-084: „Punkte“ hat keinen Schalter. Steht es in einem festgelegten Turnier aus, bleibt er zum Einschalten.
  const alwaysOn = criterion.id === 'points' && criterion.enabled;

  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 10 : 1,
  };

  const itemStyle: CSSProperties = {
    background: isDragging
      ? cssVars.colors.secondaryLight
      : criterion.enabled
        ? cssVars.colors.primaryMedium
        : 'transparent',
    border: `${cssVars.borderWidth.thin} solid ${isDragging
      ? cssVars.colors.secondaryBorderActive
      : criterion.enabled ? cssVars.colors.borderActive : cssVars.colors.borderControl}`,
    borderRadius: cssVars.borderRadius.md,
  };

  const dragHandleStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    // @OB-022: Griff und Pfeile mindestens 44 × 44 Bildpunkte
    minWidth: cssVars.touchTargets.minimum,
    minHeight: cssVars.touchTargets.minimum,
    // Nur der Griff zieht (@W2A-085): nur hier Greifhand und kein Rollen, die übrige Zeile lässt sich wischen
    cursor: isDragging ? 'grabbing' : 'grab',
    touchAction: 'none',
    color: cssVars.colors.textSecondary,
  };

  const arrowButtonStyle = (disabled: boolean): CSSProperties => ({
    background: 'none',
    border: 'none',
    color: cssVars.colors.textSecondary,
    cursor: disabled ? 'not-allowed' : 'pointer',
    padding: cssVars.spacing.xs,
    minWidth: cssVars.touchTargets.minimum,
    minHeight: cssVars.touchTargets.minimum,
    opacity: disabled ? 0.3 : 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  });

  const toggleButtonStyle: CSSProperties = {
    padding: cssVars.spacing.sm,
    minWidth: cssVars.touchTargets.minimum,
    minHeight: cssVars.touchTargets.minimum,
    background: criterion.enabled ? cssVars.colors.primary : 'transparent',
    border: `${cssVars.borderWidth.thin} solid ${criterion.enabled ? cssVars.colors.primary : cssVars.colors.borderControl}`,
    borderRadius: cssVars.borderRadius.md,
    color: criterion.enabled ? cssVars.colors.background : cssVars.colors.textSecondary,
    fontSize: cssVars.fontSizes.sm,
    fontWeight: cssVars.fontWeights.semibold,
    cursor: 'pointer',
  };

  return (
    <div ref={setNodeRef} style={style}>
      <div className={styles.row} style={itemStyle} role="listitem" aria-label={t(alwaysOn ? 'placementLogic.itemAriaLabelAlwaysOn' : 'placementLogic.itemAriaLabel', { label, position: index + 1, total: totalItems })}>
        {/* Drag Handle */}
        <div
          {...attributes}
          {...listeners}
          className={styles.grip}
          style={dragHandleStyle}
          aria-label={t('placementLogic.dragHandle')}
          role="button"
          tabIndex={0}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
            <circle cx="5" cy="4" r="1.5" />
            <circle cx="11" cy="4" r="1.5" />
            <circle cx="5" cy="8" r="1.5" />
            <circle cx="11" cy="8" r="1.5" />
            <circle cx="5" cy="12" r="1.5" />
            <circle cx="11" cy="12" r="1.5" />
          </svg>
        </div>

        {/* Arrow Buttons (fallback for non-touch) */}
          <button
            className={styles.up}
            onClick={(e) => {
              e.stopPropagation();
              onMove(index, -1);
            }}
            disabled={index === 0}
            style={arrowButtonStyle(index === 0)}
            aria-label={t('placementLogic.moveUp')}
            tabIndex={0}
          >
            <Icons.ArrowUp />
          </button>
          <button
            className={styles.down}
            onClick={(e) => {
              e.stopPropagation();
              onMove(index, 1);
            }}
            disabled={index === totalItems - 1}
            style={arrowButtonStyle(index === totalItems - 1)}
            aria-label={t('placementLogic.moveDown')}
            tabIndex={0}
          >
            <Icons.ArrowDown />
          </button>

        {/* Position Number */}
        <span
          className={styles.number}
          style={{
            fontFamily: cssVars.fontFamilies.heading,
            fontSize: cssVars.fontSizes.xl,
            color: criterion.enabled ? cssVars.colors.primary : cssVars.colors.textSecondary,
          }}
          aria-hidden="true"
        >
          {index + 1}
        </span>

        {/* Label */}
        <span className={styles.text} style={{ color: criterion.enabled ? cssVars.colors.textPrimary : cssVars.colors.textSecondary, fontSize: cssVars.fontSizes.md }}>
          {label}
          {criterion.id === 'directComparison' && <DirectComparisonHint />}
          {alwaysOn && <AlwaysOnHint />}
        </span>

        {!alwaysOn && (
          <button
            className={styles.toggle}
            onClick={(e) => {
              e.stopPropagation();
              onToggle(index);
            }}
            style={toggleButtonStyle}
            aria-label={criterion.enabled ? t('placementLogic.deactivate') : t('placementLogic.activate')}
            aria-pressed={criterion.enabled}
          >
            {criterion.enabled ? t('placementLogic.active') : t('placementLogic.inactive')}
          </button>
        )}
      </div>
    </div>
  );
};
