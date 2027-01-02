/**
 * Eine sortierbare Zeile der Reihenfolge bei Punktgleichheit: Griff, Pfeile, Nummer, Bezeichnung und Schalter
 * bzw. „immer an“ (@W2A-084).
 */
import { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Icons } from '../../../components/ui';
import { cssVars } from '../../../design-tokens'
import { PlacementCriterion } from '../../../types/tournament';
import { resolvePlacementCriterionLabel } from './placementLogicLabels';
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
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    padding: '12px 16px',
    background: isDragging
      ? cssVars.colors.secondaryLight
      : criterion.enabled
        ? cssVars.colors.primaryMedium
        : cssVars.colors.surfaceDarkMedium,
    border: isDragging
      ? `1px solid ${cssVars.colors.secondaryBorderActive}`
      : criterion.enabled
        ? `1px solid ${cssVars.colors.borderActive}`
        : '1px solid transparent',
    borderRadius: '10px',
    opacity: criterion.enabled ? 1 : 0.5,
    cursor: isDragging ? 'grabbing' : 'grab',
    touchAction: 'none',
  };

  const dragHandleStyle: CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: cssVars.spacing.xs,
    padding: cssVars.spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
    // @OB-022: Griff und Pfeile mindestens 44 × 44 Bildpunkte
    minWidth: cssVars.touchTargets.minimum,
    minHeight: cssVars.touchTargets.minimum,
    cursor: 'grab',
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
    padding: `${cssVars.spacing.sm} ${cssVars.spacing.md}`,
    minWidth: cssVars.touchTargets.minimum,
    minHeight: cssVars.touchTargets.minimum,
    background: criterion.enabled ? cssVars.colors.primary : cssVars.colors.border,
    border: 'none',
    borderRadius: '6px',
    color: criterion.enabled ? cssVars.colors.background : cssVars.colors.textSecondary,
    fontSize: cssVars.fontSizes.sm,
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'all 0.2s',
  };

  return (
    <div ref={setNodeRef} style={style}>
      <div style={itemStyle} role="listitem" aria-label={t(alwaysOn ? 'placementLogic.itemAriaLabelAlwaysOn' : 'placementLogic.itemAriaLabel', { label, position: index + 1, total: totalItems })}>
        {/* Drag Handle */}
        <div
          {...attributes}
          {...listeners}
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
        <div style={{ display: 'flex', flexDirection: 'column', gap: cssVars.spacing.xs }}>
          <button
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
        </div>

        {/* Position Number */}
        <span
          style={{
            fontFamily: cssVars.fontFamilies.heading,
            fontSize: cssVars.fontSizes.xl,
            color: cssVars.colors.primary,
            minWidth: '24px',
            textAlign: 'center',
          }}
          aria-hidden="true"
        >
          {index + 1}
        </span>

        {/* Label */}
        <span style={{ flex: 1, color: cssVars.colors.textPrimary, fontSize: cssVars.fontSizes.md }}>
          {label}
          {criterion.id === 'directComparison' && <DirectComparisonHint />}
          {alwaysOn && <AlwaysOnHint />}
        </span>

        {!alwaysOn && (
          <button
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
